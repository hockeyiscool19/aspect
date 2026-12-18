// Gathers every screen's findings (raw/*.json, written by runner/audit.spec.ts) into one report: the same
// problem in the same component is one finding, with the screens it happens on. Writes report.json for the
// viewer and report.md for people, and returns the report for the CLI to print.

import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { suggestFix } from "./fixes.mjs";

const RANK = { high: 0, medium: 1, low: 2 };
const ISSUE = {
  "sideways-scroll": "Page scrolls sideways",
  "off-screen": "Sticks out past the screen edge",
  "cut-off": "Cut off",
  overlap: "Overlaps another control",
  spills: "Content spills out of its box",
  wraps: "Button label wraps",
  "narrow-input": "Field too narrow",
  "small-target": "Touch target too small",
  "sticky-cover": "Sticky bar covers too much of the screen",
  "first-screen": "Not fully on the first screen",
};
const VARIANT = { normal: "as is", "long-text": "longer text", "big-text": "bigger text", rtl: "right to left" };
const KIND = { phone: "phones", tablet: "tablets", computer: "laptops and desktops" };

/** "phones upright 360–440 wide, phones sideways" from the screens a finding happens on. */
function where(screens, stress) {
  if (stress) {
    const byVariant = new Map();
    for (const s of screens) byVariant.set(s.variant, [...(byVariant.get(s.variant) ?? []), s]);
    return [...byVariant].map(([v, list]) => `${VARIANT[v] ?? v}: ${[...new Set(list.map((s) => `${s.page.width}×${s.page.height}`))].join(", ")}`).join("; ");
  }
  const groups = new Map();
  for (const s of screens) {
    const k = s.kind === "computer" ? KIND.computer : `${KIND[s.kind]} ${s.orientation === "landscape" ? "sideways" : "upright"}`;
    groups.set(k, [...(groups.get(k) ?? []), s.page.width]);
  }
  return [...groups].map(([k, widths]) => {
    const lo = Math.min(...widths), hi = Math.max(...widths);
    return `${k} (${lo === hi ? lo : `${lo}–${hi}`} wide)`;
  }).join(", ");
}

/** Read a baseline: a report.json, or a folder holding one. Null when there is none. */
export function readBaseline(p) {
  if (!p) return null;
  const file = existsSync(path.join(p, "report.json")) ? path.join(p, "report.json") : p;
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
}

export function buildReport(dir, { url, kind, baseline = null }) {
  const rawDir = path.join(dir, "raw");
  const screens = existsSync(rawDir)
    ? readdirSync(rawDir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(path.join(rawDir, f), "utf8")))
    : [];
  screens.sort((a, b) => a.key.localeCompare(b.key) || a.variant.localeCompare(b.variant));

  const groups = new Map();
  for (const s of screens) {
    s.findings.forEach((f, i) => {
      const id = `${f.issue}|${f.component}`;
      const g = groups.get(id) ?? { id, issue: f.issue, title: ISSUE[f.issue] ?? f.issue, severity: f.severity, component: f.component, selector: f.selector ?? "", styles: f.styles ?? {}, fix: suggestFix(f), labels: new Set(), screens: new Map() };
      if (RANK[f.severity] < RANK[g.severity]) g.severity = f.severity;
      if (f.label) g.labels.add(f.label);
      const sk = `${s.key}~${s.variant}`;
      const on = g.screens.get(sk) ?? { key: s.key, variant: s.variant, label: s.label, kind: s.kind, orientation: s.orientation, page: s.page, shot: s.shot, marks: [], detail: f.detail };
      on.marks.push(i + 1);
      g.screens.set(sk, on);
      groups.set(id, g);
    });
  }
  const findings = [...groups.values()]
    .map((g) => ({ ...g, labels: [...g.labels].slice(0, 6), screens: [...g.screens.values()] }))
    .map((g) => ({ ...g, where: where(g.screens, kind === "stress"), count: g.screens.reduce((n, s) => n + s.marks.length, 0) }))
    .sort((a, b) => RANK[a.severity] - RANK[b.severity] || b.screens.length - a.screens.length || a.component.localeCompare(b.component));

  // Against a baseline (the same audit of main, or of the page before a fix): each finding is new or still
  // there, and what the baseline had that is gone now is fixed.
  let compared = null;
  if (baseline) {
    const before = new Set(baseline.findings.map((f) => f.id));
    const now = new Set(findings.map((f) => f.id));
    for (const f of findings) f.status = before.has(f.id) ? "unchanged" : "new";
    compared = {
      at: baseline.at,
      url: baseline.url,
      fixed: baseline.findings.filter((f) => !now.has(f.id)).map((f) => ({ id: f.id, title: f.title, severity: f.severity, component: f.component, where: f.where })),
      new: findings.filter((f) => f.status === "new").length,
      unchanged: findings.filter((f) => f.status === "unchanged").length,
    };
  }

  const report = {
    kind,
    url,
    at: new Date().toISOString(),
    screens: screens.map((s) => ({ key: s.key, variant: s.variant, label: s.label, kind: s.kind, orientation: s.orientation, page: s.page, source: s.source, shot: s.shot, docHeight: s.docHeight, findings: s.findings })),
    findings,
    baseline: compared,
  };
  writeFileSync(path.join(dir, "report.json"), JSON.stringify(report, null, 1));
  writeFileSync(path.join(dir, "report.md"), markdown(report));
  return report;
}

function markdown(r) {
  const n = { high: 0, medium: 0, low: 0 };
  for (const f of r.findings) n[f.severity]++;
  const lines = [
    `# Aspect ${r.kind}: ${r.url}`,
    "",
    `${r.at.slice(0, 16).replace("T", " ")} UTC · ${r.screens.length} screens · ${r.findings.length} problems (${n.high} high, ${n.medium} medium, ${n.low} low)`,
    "",
  ];
  if (r.baseline) {
    lines.push(`Against ${r.baseline.url} at ${r.baseline.at.slice(0, 16).replace("T", " ")} UTC: ${r.baseline.new} new, ${r.baseline.unchanged} still there, ${r.baseline.fixed.length} fixed.`, "");
    if (r.baseline.fixed.length) {
      lines.push("Fixed:", "");
      for (const f of r.baseline.fixed) lines.push(`- ${f.severity} · ${f.title}: \`${f.component}\``);
      lines.push("");
    }
  }
  if (!r.findings.length) return [...lines, "No problems found.", ""].join("\n");
  const st = (f) => (f.status === "new" ? "**new**" : f.status === "unchanged" ? "still there" : "");
  lines.push(`| # | Severity | Problem | Component | Screens | Where |${r.baseline ? " Status |" : ""}`, `|---|---|---|---|---|---|${r.baseline ? "---|" : ""}`);
  r.findings.forEach((f, i) => lines.push(`| ${i + 1} | ${f.severity} | ${f.title} | \`${f.component}\` | ${f.screens.length} of ${r.screens.length} | ${f.where} |${r.baseline ? ` ${st(f)} |` : ""}`));
  lines.push("");
  r.findings.forEach((f, i) => {
    lines.push(`## ${i + 1}. ${f.title}: \`${f.component}\``, "");
    if (f.labels.length) lines.push(`Elements: ${f.labels.map((l) => `“${l}”`).join(", ")}`, "");
    lines.push(`${f.screens[0].detail}`, "", `On ${f.screens.length} of ${r.screens.length} screens: ${f.where}.`, "");
    if (f.selector) lines.push(`Selector: \`${f.selector}\``, "");
    if (f.fix?.css) lines.push("Suggested fix:", "", "```css", f.fix.css, "```", "", f.fix.why, "");
    for (const s of f.screens.slice(0, 8)) lines.push(`- ${s.label}${s.variant === "normal" ? "" : ` (${VARIANT[s.variant] ?? s.variant})`}, page ${s.page.width}×${s.page.height}: [screenshot](${s.shot}), marked ${s.marks.join(", ")}`);
    if (f.screens.length > 8) lines.push(`- and ${f.screens.length - 8} more`);
    lines.push("");
  });
  return lines.join("\n");
}

/** A short summary for the terminal. */
export function summary(r, dir) {
  const out = [];
  const sev = { high: "HIGH  ", medium: "MEDIUM", low: "LOW   " };
  const comps = new Set(r.findings.map((f) => f.component)).size;
  out.push(`\naspect ${r.kind}: ${r.url}`);
  out.push(`${r.screens.length} screens · ${r.findings.length} problem${r.findings.length === 1 ? "" : "s"}${r.findings.length ? ` in ${comps} component${comps === 1 ? "" : "s"}` : ""}\n`);
  if (r.baseline) out.push(`against the baseline: ${r.baseline.new} new, ${r.baseline.unchanged} still there, ${r.baseline.fixed.length} fixed\n`);
  for (const f of r.findings.slice(0, 20)) out.push(`  ${sev[f.severity]}  ${f.title}: ${f.component}${f.status === "new" ? "  [new]" : ""}\n          ${f.screens.length}/${r.screens.length} screens · ${f.where}`);
  if (r.findings.length > 20) out.push(`  … and ${r.findings.length - 20} more`);
  out.push(`\nReport: ${path.join(dir, "report.md")}`);
  return out.join("\n");
}
