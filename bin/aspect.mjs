#!/usr/bin/env node
// aspect: see and test a page on every screen, in every browser.
//
//   aspect view                      open the viewer (http://localhost:5190)
//   aspect test [url] [options]      check the first screen on every device × browser (default: the fixture)
//   aspect list [options]            print the matrix: each device, browser and the page area left
//   aspect audit [url] [options]     find components that break on each screen; writes a report
//   aspect stress [url] [options]    the hardest screens × longer text, bigger text, right to left
//   aspect login <url> [--auth file] sign in once in a real browser; audits reuse that session with --auth
//   aspect mcp                       an MCP server (stdio) for agents: list, audit, stress
//
// Options (comma-separated lists):
//   --kinds phone,tablet,computer            default: all
//   --browsers safari,chrome,samsung,firefox,edge   default: all
//   --orientation portrait|landscape|both    default: portrait
//   --devices iphone-14,pixel-10             only these device ids (see `aspect list`)
//   --visible <selector>                     must sit fully on the first screen; repeat for more
//   --inside <selector>                      every match, anywhere on the page, fits the screen's width
//   --out <dir>                              screenshots go here (default ./aspect-results)
//   --config <file>                          read these options from JSON (aspect.config.json is read if present)
//   --auth <file>                            a saved sign-in (aspect login) every screen starts with
//
// audit and stress also take:
//   --open                                   show the results in the viewer when done
//   --fail-on high|medium|low                exit 1 if any problem is at least this severe (for CI)
//   --baseline <dir or report.json>          compare with an earlier run: each problem new or still there, and what got fixed
//   --new-only                               with --fail-on, count only problems the baseline didn't have
//   --remote <url>                           run on a hosted Aspect (Linux: real WebKit too), e.g. https://eisensoftware.web.app/aspect
//   (their default --out is ./aspect-results/audit or ./aspect-results/stress)

import { spawn } from "node:child_process";
import { existsSync, readFileSync, mkdirSync, rmSync } from "node:fs";
import { buildReport, readBaseline, summary } from "./report.mjs";
import { remoteAudit } from "./remote.mjs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [cmd, ...rest] = process.argv.slice(2);

function parse(args) {
  const o = {};
  const list = (v) => v.split(",").map((x) => x.trim()).filter(Boolean);
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const next = () => args[++i];
    if (a === "--kinds") o.kinds = list(next());
    else if (a === "--browsers") o.browsers = list(next());
    else if (a === "--devices") o.devices = list(next());
    else if (a === "--orientation") { const v = next(); o.orientations = v === "both" ? ["portrait", "landscape"] : [v]; }
    else if (a === "--visible") (o.visible ??= []).push(next());
    else if (a === "--inside") (o.inside ??= []).push(next());
    else if (a === "--out") o.out = path.resolve(next());
    else if (a === "--config") o.config = next();
    else if (a === "--open") o.open = true;
    else if (a === "--fail-on") o.failOn = next();
    else if (a === "--baseline") o.baseline = path.resolve(next());
    else if (a === "--new-only") o.newOnly = true;
    else if (a === "--auth") o.auth = path.resolve(next());
    else if (a === "--remote") o.remote = next().replace(/\/+$/, "");
    else if (!a.startsWith("--") && !o.url) o.url = a;
    else { console.error(`Unknown option: ${a}`); process.exit(2); }
  }
  const cfgFile = o.config ?? (existsSync("aspect.config.json") ? "aspect.config.json" : null);
  const cfg = cfgFile ? JSON.parse(readFileSync(cfgFile, "utf8")) : {};
  if (cfg.orientation && !cfg.orientations) cfg.orientations = cfg.orientation === "both" ? ["portrait", "landscape"] : [cfg.orientation];
  delete o.config;
  return { ...cfg, ...o, out: o.out ?? (cfg.out ? path.resolve(cfg.out) : null) };
}

// Run a package's JavaScript entry with this same Node, not node_modules/.bin (a shell script on macOS and
// Linux, a .cmd file on Windows), so every command works the same in Terminal, PowerShell and cmd.
function run(script, args, env = {}, then = (code) => process.exit(code ?? 1)) {
  const p = spawn(process.execPath, [script, ...args], { cwd: root, stdio: "inherit", env: { ...process.env, ...env } });
  p.on("exit", then);
  return p;
}

const VIEWER = "http://localhost:5190";
const up = () => fetch(VIEWER + "/").then((r) => r.ok, () => false);

/** Start the viewer in the background if it isn't running, then open the default browser at `url`. */
async function openViewer(url) {
  if (!(await up())) {
    const p = spawn(process.execPath, [vite, "--port", "5190", "--strictPort"], { cwd: root, stdio: "ignore", detached: true });
    p.unref();
    for (let i = 0; i < 60 && !(await up()); i++) await new Promise((r) => setTimeout(r, 500));
  }
  const [bin, args] = process.platform === "darwin" ? ["open", [url]] : process.platform === "win32" ? ["cmd", ["/c", "start", '""', url]] : ["xdg-open", [url]];
  spawn(bin, args, { stdio: "ignore", detached: true }).unref();
  console.log(`Viewer: ${url}`);
}

const RANK = { high: 0, medium: 1, low: 2 };

const pw = path.join(root, "node_modules", "@playwright", "test", "cli.js");
const vite = path.join(root, "node_modules", "vite", "bin", "vite.js");
const FIXTURE = "http://localhost:5190/fixture/vault/";

if (cmd === "audit" || cmd === "stress") {
  const opts = parse(rest);
  opts.url ??= FIXTURE;
  opts.out ??= path.resolve("aspect-results", cmd);
  opts.mode = cmd;
  if (opts.failOn && !(opts.failOn in RANK)) { console.error("--fail-on takes high, medium or low"); process.exit(2); }
  for (const d of ["raw", "shots", "report.json", "report.md"]) rmSync(path.join(opts.out, d), { recursive: true, force: true });
  mkdirSync(opts.out, { recursive: true });
  const { open, failOn, baseline: baselinePath, newOnly, remote, ...pwOpts } = opts;
  const baseline = readBaseline(baselinePath);
  if (baselinePath && !baseline) { console.error(`No report at ${baselinePath}`); process.exit(2); }
  if (opts.auth && !existsSync(opts.auth)) { console.error(`No saved sign-in at ${opts.auth} (run aspect login first)`); process.exit(2); }
  console.log(`aspect ${cmd}: ${opts.url} → ${opts.out}${remote ? ` (on ${remote})` : ""}`);
  const finish = async (code) => {
    const report = buildReport(opts.out, { url: opts.url, kind: cmd, baseline });
    if (!report.screens.length) { console.error(`No screens were checked (Playwright exited ${code}).`); process.exit(code || 1); }
    console.log(summary(report, opts.out));
    if (open) {
      const kinds = [...new Set(report.screens.map((s) => s.kind))];
      const orient = new Set(report.screens.map((s) => s.orientation).filter(Boolean));
      // The viewer serves <aspect>/aspect-results as /results/; the report must be inside it.
      const rel = path.relative(path.join(root, "aspect-results"), opts.out);
      const q = new URLSearchParams({ url: opts.url, kinds: kinds.join(","), report: rel.split(path.sep).join("/") });
      q.set("browsers", [...new Set(report.screens.map((s) => s.key.split("/")[1]))].join(","));
      q.set("orientation", orient.size === 2 ? "both" : [...orient][0] ?? "portrait");
      if (rel.startsWith("..") || path.isAbsolute(rel)) console.log(`(--out is outside ${path.join(root, "aspect-results")}, so the viewer can't show this report)`);
      await openViewer(`${VIEWER}/#${q}`);
    }
    const counted = newOnly && baseline ? report.findings.filter((f) => f.status === "new") : report.findings;
    const worst = Math.min(...counted.map((f) => RANK[f.severity]));
    process.exit(failOn && worst <= RANK[failOn] ? 1 : 0);
  };
  if (remote) {
    if (opts.auth) { console.error("--auth works only on this machine, not with --remote"); process.exit(2); }
    remoteAudit(remote, { ...pwOpts, mode: cmd }, opts.out).then(() => finish(0), (e) => { console.error(`aspect ${cmd} --remote: ${e.message}`); process.exit(1); });
  } else {
    run(pw, ["test", "-c", "runner/playwright.config.ts"], { ASPECT_OPTIONS: JSON.stringify(pwOpts) }, finish);
  }
} else if (cmd === "login") {
  const opts = parse(rest);
  if (!opts.url) { console.error("aspect login <url> [--auth file]"); process.exit(2); }
  const file = opts.auth ?? path.resolve(".aspect", "auth.json");
  mkdirSync(path.dirname(file), { recursive: true });
  run(path.join(root, "bin", "login.mjs"), [opts.url, file]);
} else if (cmd === "mcp") {
  run(path.join(root, "bin", "mcp.mjs"), []);
} else if (cmd === "view") {
  run(vite, ["--port", "5190", ...rest]);
} else if (cmd === "test" || cmd === "list") {
  const opts = parse(rest);
  opts.url ??= FIXTURE;
  opts.out ??= path.resolve("aspect-results");
  if (cmd === "test") {
    mkdirSync(opts.out, { recursive: true });
    console.log(`aspect: ${opts.url} → screenshots in ${opts.out}`);
    run(pw, ["test", "-c", "runner/playwright.config.ts"], { ASPECT_OPTIONS: JSON.stringify(opts) });
  } else {
    run(pw, ["test", "-c", "runner/playwright.config.ts", "--list"], { ASPECT_OPTIONS: JSON.stringify(opts) });
  }
} else {
  console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1).filter((l, i, a) => a.slice(0, i + 1).every((x) => x.startsWith("//"))).map((l) => l.replace(/^\/\/ ?/, "")).join("\n"));
  process.exit(cmd ? 2 : 0);
}
