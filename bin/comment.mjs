// The pull request comment the GitHub Action posts (action.yml): what the change newly breaks first, with
// selectors and suggested fixes, then what it fixed, then what was already there. Starts with a marker so the
// Action updates its own comment instead of adding one per push.
//
//   node bin/comment.mjs <report.json> [run url]

import { readFileSync } from "node:fs";

const [file, runUrl] = process.argv.slice(2);
const r = JSON.parse(readFileSync(file, "utf8"));
const icon = { high: "🔴", medium: "🟠", low: "⚪" };
const out = ["<!-- aspect -->", "### Aspect"];

const row = (f) => `| ${icon[f.severity]} ${f.severity} | ${f.title} | \`${f.component}\` | ${f.screens.length} of ${r.screens.length}: ${f.where} |`;
const table = (list) => ["| Severity | Problem | Component | Screens |", "|---|---|---|---|", ...list.map(row)];

const fresh = r.baseline ? r.findings.filter((f) => f.status === "new") : r.findings;
const old = r.baseline ? r.findings.filter((f) => f.status === "unchanged") : [];

if (r.baseline) out.push(`${r.screens.length} screens · **${fresh.length} new** · ${r.baseline.fixed.length} fixed · ${old.length} already there`, "");
else out.push(`${r.screens.length} screens · ${r.findings.length} problem${r.findings.length === 1 ? "" : "s"} (no baseline from the base branch yet, so nothing is compared)`, "");

if (fresh.length) {
  out.push(r.baseline ? "#### New in this pull request" : "#### Problems", "", ...table(fresh), "");
  for (const f of fresh.slice(0, 10)) {
    if (!f.fix?.css) continue;
    out.push(`<details><summary>${f.title}: <code>${f.component}</code></summary>`, "", f.screens[0].detail, "", f.selector ? `Selector: \`${f.selector}\`` : "", "", "```css", f.fix.css, "```", f.fix.why, "", "</details>");
  }
  out.push("");
} else if (r.baseline) {
  out.push("Nothing new. 🎉", "");
}
if (r.baseline?.fixed.length) out.push("#### Fixed", "", ...r.baseline.fixed.map((f) => `- ${icon[f.severity]} ${f.title}: \`${f.component}\``), "");
if (old.length) out.push("<details><summary>Already there before this change</summary>", "", ...table(old), "", "</details>", "");
if (runUrl) out.push(`Screenshots with the problems marked: the \`aspect-report\` artifact of [this run](${runUrl}).`);
console.log(out.join("\n"));
