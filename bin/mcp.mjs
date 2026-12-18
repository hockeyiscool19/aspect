// aspect mcp: Aspect as an MCP server over stdio, so an agent can audit a page and get back, per problem, the
// CSS selector, the computed styles that matter and a suggested fix. It runs the same CLI (bin/aspect.mjs), so
// results match `aspect audit` exactly. No SDK: MCP over stdio is newline-delimited JSON-RPC 2.0.
//
//   claude mcp add aspect -- node /path/to/aspect/bin/aspect.mjs mcp

import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));

const filters = {
  kinds: { type: "array", items: { type: "string", enum: ["phone", "tablet", "computer"] }, description: "Kinds of screen (default: phones)" },
  browsers: { type: "array", items: { type: "string" }, description: "Browser ids, e.g. safari, chrome, samsung, firefox, edge (default: every browser each device has)" },
  devices: { type: "array", items: { type: "string" }, description: "Device ids from aspect_list (default: all of the chosen kinds)" },
  orientation: { type: "string", enum: ["portrait", "landscape", "both"], description: "Default: portrait" },
  visible: { type: "array", items: { type: "string" }, description: "Selectors that must be on the first screen" },
  auth: { type: "string", description: "A saved sign-in from `aspect login` (path to its JSON)" },
  baseline: { type: "string", description: "An earlier run's folder or report.json: each problem is marked new or unchanged, and fixed ones listed" },
  remote: { type: "string", description: "A hosted Aspect to run on instead (Linux, real WebKit), e.g. https://eisensoftware.web.app/aspect" },
};

const TOOLS = [
  {
    name: "aspect_audit",
    description: "Load a page on many phone, tablet and computer screens in real browser engines (each sized to what its browser leaves for the page) and report what breaks: content past the edge, sideways scrolling, overlapping controls, cut-off text, small touch targets, bars covering content. Each problem comes with the screens it happens on, a CSS selector, the relevant computed styles and a suggested CSS fix. Use it before and after changing a page's CSS.",
    inputSchema: { type: "object", properties: { url: { type: "string", description: "http(s) URL, including localhost" }, ...filters }, required: ["url"] },
  },
  {
    name: "aspect_stress",
    description: "The hardest screens (narrowest phone, shortest landscape, smallest tablet, narrow desktop) with longer text, bigger text and right-to-left. Finds what will break with translations and text zoom.",
    inputSchema: { type: "object", properties: { url: { type: "string" }, auth: filters.auth, baseline: filters.baseline, remote: filters.remote }, required: ["url"] },
  },
  {
    name: "aspect_list",
    description: "The devices and browsers Aspect knows, with each screen's page size and where the number comes from (measured, a Playwright profile, or an estimate).",
    inputSchema: { type: "object", properties: { kinds: filters.kinds, browsers: filters.browsers } },
  },
];

function cli(args) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [path.join(root, "bin", "aspect.mjs"), ...args], { cwd: root, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (out += d));
    p.on("close", (code) => resolve({ code, out }));
  });
}

function flags(a) {
  const f = [];
  if (a.kinds?.length) f.push("--kinds", a.kinds.join(","));
  if (a.browsers?.length) f.push("--browsers", a.browsers.join(","));
  if (a.devices?.length) f.push("--devices", a.devices.join(","));
  if (a.orientation) f.push("--orientation", a.orientation);
  for (const v of a.visible ?? []) f.push("--visible", v);
  if (a.auth) f.push("--auth", a.auth);
  if (a.baseline) f.push("--baseline", a.baseline);
  if (a.remote) f.push("--remote", a.remote);
  return f;
}

/** The report, trimmed to what an agent acts on. */
function compact(r, dir) {
  return {
    url: r.url,
    screens: r.screens.length,
    folder: dir,
    viewer: `npm run aspect -- view, then #report=${path.basename(dir)}`,
    baseline: r.baseline ? { new: r.baseline.new, unchanged: r.baseline.unchanged, fixed: r.baseline.fixed.map((f) => `${f.severity} ${f.title}: ${f.component}`) } : undefined,
    problems: r.findings.map((f) => ({
      severity: f.severity,
      problem: f.title,
      status: f.status,
      component: f.component,
      selector: f.selector,
      labels: f.labels,
      detail: f.screens[0]?.detail,
      where: f.where,
      screens: f.screens.length,
      styles: f.styles,
      fix: f.fix?.css ? f.fix : undefined,
      screenshot: path.join(dir, f.screens[0]?.shot ?? ""),
    })),
  };
}

async function call(name, a) {
  if (name === "aspect_list") {
    const { out } = await cli(["list", ...flags(a)]);
    return out;
  }
  if (name !== "aspect_audit" && name !== "aspect_stress") throw new Error(`Unknown tool ${name}`);
  if (typeof a.url !== "string" || !/^https?:\/\//i.test(a.url)) throw new Error("url must be an http(s) URL");
  const dir = await mkdtemp(path.join(tmpdir(), "aspect-mcp-"));
  const { code, out } = await cli([name === "aspect_audit" ? "audit" : "stress", a.url, ...flags(a), "--out", dir]);
  try {
    const report = JSON.parse(readFileSync(path.join(dir, "report.json"), "utf8"));
    return JSON.stringify(compact(report, dir), null, 1);
  } catch {
    throw new Error(`The audit didn't produce a report (exit ${code}):\n${out.slice(-2000)}`);
  }
}

const send = (m) => process.stdout.write(`${JSON.stringify(m)}\n`);
const rl = createInterface({ input: process.stdin });
rl.on("line", async (line) => {
  if (!line.trim()) return;
  let m;
  try {
    m = JSON.parse(line);
  } catch {
    return send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
  }
  const reply = (result) => m.id !== undefined && send({ jsonrpc: "2.0", id: m.id, result });
  const fail = (code, message) => m.id !== undefined && send({ jsonrpc: "2.0", id: m.id, error: { code, message } });
  switch (m.method) {
    case "initialize":
      return reply({ protocolVersion: m.params?.protocolVersion ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "aspect", version: pkg.version } });
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools: TOOLS });
    case "tools/call":
      try {
        return reply({ content: [{ type: "text", text: await call(m.params?.name, m.params?.arguments ?? {}) }] });
      } catch (e) {
        return reply({ content: [{ type: "text", text: e.message }], isError: true });
      }
    default:
      if (m.method?.startsWith("notifications/")) return;
      return fail(-32601, `Method not found: ${m.method}`);
  }
});
