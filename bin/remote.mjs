// `aspect audit --remote <url>`: run the audit on a hosted Aspect (Linux, so iPhone and iPad screens run in real
// WebKit even where this machine can't), then save the result here the way a local run would: raw/*.json per
// screen and shots/*.jpg, so the CLI builds the same report (and baseline comparison) from them.

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

export async function remoteAudit(base, opts, out) {
  const body = {
    url: opts.url,
    mode: opts.mode,
    kinds: opts.kinds,
    browsers: opts.browsers,
    devices: opts.devices,
    orientations: opts.orientations,
    visible: opts.visible,
  };
  const res = await fetch(`${base}/api/audit`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    throw new Error(j.error ?? `${res.status} ${res.statusText}`);
  }
  let buf = "";
  let done = null;
  const decoder = new TextDecoder();
  for await (const chunk of res.body) {
    buf += decoder.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      const m = JSON.parse(line);
      if (m.type === "progress") process.stdout.write(`\r  ${m.done}/${m.total} ${m.label}${m.error ? ` (failed: ${m.error})` : ""}`.padEnd(90));
      else if (m.type === "error") throw new Error(m.error);
      else if (m.type === "done") done = m;
    }
  }
  process.stdout.write("\n");
  if (!done) throw new Error("the hosted runner stopped before finishing");
  for (const d of ["raw", "shots"]) mkdirSync(path.join(out, d), { recursive: true });
  for (const s of done.report.screens) {
    const name = path.basename(s.shot, ".jpg");
    writeFileSync(path.join(out, "raw", `${name}.json`), JSON.stringify(s));
    const img = await fetch(`${base}/results/${done.id}/${s.shot}`);
    if (img.ok) writeFileSync(path.join(out, "shots", `${name}.jpg`), Buffer.from(await img.arrayBuffer()));
  }
  if (done.failed) console.log(`  ${done.failed} screen${done.failed === 1 ? "" : "s"} failed to load on the runner`);
  console.log(`  hosted report: ${base}/#report=${done.id}`);
  return done;
}
