import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { mkdtemp, readFile, stat, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { DEVICES, matrix, type Filter, type Geometry, type Orientation } from "../src/matrix";
import { VARIANTS, stressScreens } from "../runner/stress";
// @ts-expect-error: plain JavaScript, shared with the CLI
import { buildReport } from "../bin/report.mjs";
import { checkUrl } from "./guard";
import { auditScreen, firstScreen, pool } from "./engine";
import { bucketStore, localStore, type Store } from "./store";
import { parseMeasurement, saveMeasurement, summary } from "./measure";

// The hosted Aspect (Cloud Run service `aspect`, served at <site>/aspect through a Hosting rewrite):
//   GET  /aspect/health                 platform contract v1
//   GET  /aspect/...                    the viewer (dist/)
//   POST /aspect/api/audit              run an audit or stress test; streams NDJSON progress, then {type:"done", id, report}
//   GET  /aspect/results/<id>/...       a run's report.json and marked screenshots
//   GET  /aspect/api/shot?url&device&browser&orientation   one frame's first screen (for pages that refuse framing)
//   GET  /aspect/api/frameable?url      whether the page lets the viewer frame it
//   POST /aspect/api/measure · GET /aspect/api/measurements   page areas measured on real devices
// Every URL is checked by guard.ts; limits keep one person from taking the service.

const BASE = (process.env.ASPECT_BASE ?? "/aspect").replace(/\/+$/, "");
const PORT = Number(process.env.PORT ?? 8080);
const DIST = path.resolve(process.env.ASPECT_DIST ?? path.join(import.meta.dirname, "..", "..", "dist"));
const store: Store = process.env.ASPECT_BUCKET ? bucketStore(process.env.ASPECT_BUCKET) : localStore(path.resolve("aspect-results", "hosted"));
const VERSION = process.env.APP_VERSION ?? "dev";
const MAX_SCREENS = 48;
const PARALLEL = Number(process.env.ASPECT_PARALLEL ?? 4);

const SECURITY: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "SAMEORIGIN",
  // The viewer frames any public page and localhost, and runs only its own scripts: it shares an origin with
  // the platform's /vault and /sso.
  "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-src 'self' https: http://localhost:* http://127.0.0.1:*; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'",
};
const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".json": "application/json", ".woff2": "font/woff2" };

function send(res: ServerResponse, status: number, body: string | Buffer, type = "application/json", extra: Record<string, string> = {}) {
  res.writeHead(status, { ...SECURITY, "Content-Type": type, ...extra });
  res.end(body);
}
const json = (res: ServerResponse, status: number, v: unknown, extra: Record<string, string> = {}) => send(res, status, JSON.stringify(v), "application/json", { "Cache-Control": "no-store", ...extra });

async function body(req: IncomingMessage, limit = 16_384): Promise<Record<string, unknown>> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > limit) throw new Error("Request too large.");
    chunks.push(c as Buffer);
  }
  const v = JSON.parse(Buffer.concat(chunks).toString() || "{}");
  if (typeof v !== "object" || v === null || Array.isArray(v)) throw new Error("Send a JSON object.");
  return v as Record<string, unknown>;
}

// Per-client limits (the address Hosting forwards). In memory, per instance: a soft brake, not an account system.
const hits = new Map<string, number[]>();
function allowed(req: IncomingMessage, bucket: string, perHour: number) {
  const ip = String(req.headers["x-forwarded-for"] ?? req.socket.remoteAddress ?? "").split(",")[0].trim();
  const k = `${bucket}:${ip}`;
  const now = Date.now();
  const list = (hits.get(k) ?? []).filter((t) => now - t < 3_600_000);
  if (list.length >= perHour) return false;
  list.push(now);
  hits.set(k, list);
  if (hits.size > 10_000) hits.clear();
  return true;
}
let auditsRunning = 0;

const strings = (v: unknown, max = 40) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length < 200).slice(0, max) : undefined);

async function audit(req: IncomingMessage, res: ServerResponse) {
  if (!allowed(req, "audit", 30)) return json(res, 429, { error: "Too many audits from here this hour; try again later." });
  if (auditsRunning >= 2) return json(res, 503, { error: "The runner is busy; try again in a minute." }, { "Retry-After": "30" });
  let b: Record<string, unknown>, url: URL;
  try {
    b = await body(req);
    url = await checkUrl(b.url);
  } catch (e) {
    return json(res, 400, { error: (e as Error).message });
  }
  const mode = b.mode === "stress" ? "stress" : "audit";
  const f: Filter = { kinds: strings(b.kinds) as Filter["kinds"], browsers: strings(b.browsers) as Filter["browsers"], devices: strings(b.devices), orientations: strings(b.orientations) as Orientation[] };
  const visible = strings(b.visible, 10) ?? [];
  const jobs: { g: Geometry; variant: string }[] = mode === "stress"
    ? stressScreens().flatMap((g) => VARIANTS.map((v) => ({ g, variant: v.id as string })))
    : matrix(f).map((g) => ({ g, variant: "normal" }));
  if (!jobs.length) return json(res, 400, { error: "No screens match those filters." });
  if (jobs.length > MAX_SCREENS) return json(res, 400, { error: `${jobs.length} screens is more than the hosted runner takes at once (${MAX_SCREENS}); pick fewer browsers or kinds.` });

  auditsRunning++;
  res.writeHead(200, { ...SECURITY, "Content-Type": "application/x-ndjson", "Cache-Control": "no-store", "X-Accel-Buffering": "no" });
  const line = (v: unknown) => res.write(`${JSON.stringify(v)}\n`);
  const id = `${new Date().toISOString().slice(0, 10)}-${randomUUID().slice(0, 8)}`;
  line({ type: "start", id, total: jobs.length });
  try {
    const dir = await mkdtemp(path.join(tmpdir(), "aspect-"));
    await mkdir(path.join(dir, "raw"), { recursive: true });
    const results = await pool(jobs, PARALLEL, ({ g, variant }) => auditScreen(g, variant, url.href, visible), (r, done) => line({ type: "progress", done, total: jobs.length, label: r.label, problems: r.findings.length, error: r.error }));
    const ok = results.filter((r) => !r.error);
    if (!ok.length) throw new Error(results[0]?.error ?? "No screen loaded.");
    await Promise.all(ok.map(async (r) => {
      const shot = `shots/${r.name}.jpg`;
      await store.put(`results/${id}/${shot}`, r.shot, "image/jpeg");
      const { shot: _bytes, name: _n, error: _e, ...meta } = r;
      await writeFile(path.join(dir, "raw", `${r.name}.json`), JSON.stringify({ ...meta, shot }));
    }));
    const report = buildReport(dir, { url: url.href, kind: mode });
    report.dir = id;
    await store.put(`results/${id}/report.json`, JSON.stringify(report), "application/json");
    line({ type: "done", id, failed: results.length - ok.length, report });
  } catch (e) {
    line({ type: "error", error: (e as Error).message });
  } finally {
    auditsRunning--;
    res.end();
  }
}

function geometryFrom(q: URLSearchParams): Geometry | null {
  const d = DEVICES.find((x) => x.id === q.get("device"));
  const o = q.get("orientation") === "landscape" ? "landscape" : "portrait";
  const b = q.get("browser");
  if (!d || !b) return null;
  return matrix({ devices: [d.id], browsers: [b as Geometry["browser"]], orientations: [o] })[0] ?? null;
}

const shotCache = new Map<string, { at: number; img: Buffer }>();
async function shot(req: IncomingMessage, res: ServerResponse, q: URLSearchParams) {
  const g = geometryFrom(q);
  if (!g) return json(res, 400, { error: "Unknown device or browser." });
  let url: URL;
  try {
    url = await checkUrl(q.get("url"));
  } catch (e) {
    return json(res, 400, { error: (e as Error).message });
  }
  const k = `${url.href}|${g.device.id}|${g.browser}|${g.orientation}`;
  const hit = shotCache.get(k);
  if (hit && Date.now() - hit.at < 300_000) return send(res, 200, hit.img, "image/jpeg", { "Cache-Control": "public, max-age=300" });
  if (!allowed(req, "shot", 600)) return json(res, 429, { error: "Too many screenshots from here this hour." });
  try {
    const img = await firstScreen(g, url.href);
    if (shotCache.size > 300) shotCache.clear();
    shotCache.set(k, { at: Date.now(), img });
    send(res, 200, img, "image/jpeg", { "Cache-Control": "public, max-age=300" });
  } catch (e) {
    json(res, 502, { error: (e as Error).message.split("\n")[0] });
  }
}

/** Whether the page lets another site frame it (X-Frame-Options, CSP frame-ancestors). */
async function frameable(res: ServerResponse, q: URLSearchParams) {
  let url: URL;
  try {
    url = await checkUrl(q.get("url"));
  } catch (e) {
    return json(res, 400, { error: (e as Error).message });
  }
  try {
    let r = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(8000), headers: { "User-Agent": "Mozilla/5.0 (compatible; Aspect)" } });
    for (let i = 0; i < 4 && r.status >= 300 && r.status < 400 && r.headers.get("location"); i++) {
      const next = await checkUrl(new URL(r.headers.get("location")!, url).href);
      r = await fetch(next, { redirect: "manual", signal: AbortSignal.timeout(8000) });
    }
    const xfo = (r.headers.get("x-frame-options") ?? "").toLowerCase();
    const fa = (r.headers.get("content-security-policy") ?? "").match(/frame-ancestors([^;]*)/i)?.[1].trim().toLowerCase();
    const blocked = xfo.includes("deny") || xfo.includes("sameorigin") || (fa !== undefined && !fa.split(/\s+/).includes("*") && !fa.includes("https:"));
    json(res, 200, { frameable: !blocked, reason: blocked ? (xfo ? `X-Frame-Options: ${xfo}` : `frame-ancestors ${fa}`) : "" }, { "Cache-Control": "public, max-age=300" });
  } catch (e) {
    json(res, 200, { frameable: true, reason: "", note: `could not check: ${(e as Error).message}` });
  }
}

async function serveFile(res: ServerResponse, rel: string) {
  let file = path.join(DIST, rel);
  if (!file.startsWith(DIST)) return send(res, 404, "Not found", "text/plain");
  try {
    if ((await stat(file)).isDirectory()) file = path.join(file, "index.html");
    const ext = path.extname(file);
    const cache = rel.startsWith("assets/") ? "public, max-age=31536000, immutable" : "no-cache";
    send(res, 200, await readFile(file), TYPES[ext] ?? "application/octet-stream", { "Cache-Control": cache });
  } catch {
    send(res, 404, "Not found", "text/plain", { "Cache-Control": "no-cache" });
  }
}

const server = createServer(async (req, res) => {
  const u = new URL(req.url ?? "/", "http://x");
  const p = u.pathname;
  try {
    if (p === `${BASE}/health` || p === "/health") {
      return json(res, 200, { status: "ok", app: "aspect", version: VERSION, commit: process.env.APP_COMMIT ?? "", deployedAt: process.env.APP_DEPLOYED_AT ?? "" });
    }
    if (p === BASE) return send(res, 301, "", "text/plain", { Location: `${BASE}/` });
    if (!p.startsWith(`${BASE}/`)) return send(res, 404, "Not found", "text/plain");
    const rest = p.slice(BASE.length + 1);
    if (rest === "api/config") return json(res, 200, { hosted: true, maxScreens: MAX_SCREENS, version: VERSION });
    if (rest === "api/audit" && req.method === "POST") return await audit(req, res);
    if (rest === "api/shot" && req.method === "GET") return await shot(req, res, u.searchParams);
    if (rest === "api/frameable" && req.method === "GET") return await frameable(res, u.searchParams);
    if (rest === "api/measure" && req.method === "POST") {
      if (!allowed(req, "measure", 60)) return json(res, 429, { error: "Too many measurements from here this hour." });
      const m = parseMeasurement(await body(req, 4096).catch(() => ({})));
      if (typeof m === "string") return json(res, 400, { error: m });
      await saveMeasurement(store, m);
      return json(res, 201, { saved: true });
    }
    if (rest === "api/measurements" && req.method === "GET") return json(res, 200, { measurements: await summary(store) }, { "Cache-Control": "public, max-age=600" });
    if (rest.startsWith("api/")) return json(res, 404, { error: "not_found" });
    const r = rest.match(/^results\/([\w-]{8,40})\/(report\.json|shots\/[\w~-]+\.jpg)$/);
    if (r) {
      const obj = await store.get(`results/${r[1]}/${r[2]}`);
      return obj ? send(res, 200, obj.body, obj.type, { "Cache-Control": "public, max-age=86400" }) : json(res, 404, { error: "not_found" });
    }
    return await serveFile(res, rest);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) json(res, 500, { error: "internal" });
    else res.end();
  }
});
server.requestTimeout = 300_000;
server.listen(PORT, () => console.log(`aspect ${VERSION} on :${PORT}${BASE}/ (store: ${process.env.ASPECT_BUCKET ? `gs://${process.env.ASPECT_BUCKET}/aspect/` : "local"})`));
