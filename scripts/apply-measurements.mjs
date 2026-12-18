// Fold page areas measured on real devices (people opening <hosted aspect>/?measure on their phones) into
// src/matrix/measured.json, which geometry.ts trusts above every other source. A device × browser ×
// orientation goes in only once enough measurements agree, so one odd reading can't change the matrix.
//
//   node scripts/apply-measurements.mjs [https://eisensoftware.web.app/aspect] [--min 3] [--spread 4] [--dry-run]

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };
const base = (args.find((a) => /^https?:/.test(a)) ?? "https://eisensoftware.web.app/aspect").replace(/\/+$/, "");
const min = Number(opt("--min", 3)), spread = Number(opt("--spread", 4)), dry = args.includes("--dry-run");
const file = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "matrix", "measured.json");

const res = await fetch(`${base}/api/measurements`);
if (!res.ok) throw new Error(`${base}/api/measurements: ${res.status}`);
const { measurements } = await res.json();
const current = JSON.parse(readFileSync(file, "utf8"));
const next = { ...current };
for (const m of measurements) {
  const key = `${m.device}/${m.browser}/${m.orientation}`;
  const ok = m.n >= min && m.max - m.min <= spread;
  console.log(`${ok ? "use " : "skip"}  ${key.padEnd(40)} ${m.height}px  n=${m.n}  range ${m.min}–${m.max}${ok ? "" : m.n < min ? `  (needs ${min})` : "  (disagree)"}`);
  if (ok) next[key] = { height: m.height, n: m.n, last: m.last.slice(0, 10) };
}
const sorted = Object.fromEntries(Object.entries(next).sort(([a], [b]) => a.localeCompare(b)));
if (dry) console.log("\n--dry-run: measured.json unchanged");
else { writeFileSync(file, `${JSON.stringify(sorted, null, 2)}\n`); console.log(`\n${Object.keys(sorted).length} measured screens in ${path.relative(process.cwd(), file)}`); }
