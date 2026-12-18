import { useEffect, useRef, useState } from "react";

// What `aspect audit` and `aspect stress` found, read from the report they write (aspect-results/<dir>/
// report.json, served at /results/). The panel lists each problem once, with the screens it happens on;
// a screen opens its marked screenshot.

export type Severity = "high" | "medium" | "low";
type Box = { x: number; y: number; w: number; h: number };
export type ScreenFinding = { issue: string; severity: Severity; component: string; element: string; label: string; box: Box; detail: string };
export type Screen = { key: string; variant: string; label: string; kind: string; orientation: string; page: { width: number; height: number }; source: string; shot: string; docHeight: number; findings: ScreenFinding[] };
type On = { key: string; variant: string; label: string; page: { width: number; height: number }; shot: string; marks: number[]; detail: string };
export type Finding = { id: string; issue: string; title: string; severity: Severity; component: string; labels: string[]; where: string; count: number; screens: On[]; selector?: string; fix?: { css: string; why: string }; status?: "new" | "unchanged" };
type Fixed = { id: string; title: string; severity: Severity; component: string; where: string };
export type Report = { kind: "audit" | "stress"; url: string; at: string; screens: Screen[]; findings: Finding[]; dir: string; baseline?: { at: string; url: string; fixed: Fixed[]; new: number; unchanged: number } | null };

const VARIANT: Record<string, string> = { normal: "", "long-text": "longer text", "big-text": "bigger text", rtl: "right to left" };
export const sameUrl = (a: string, b: string) => a.replace(/\/+$/, "") === b.replace(/\/+$/, "");
const shotUrl = (r: Report, shot: string) => `${import.meta.env.BASE_URL}results/${r.dir}/${shot}?t=${encodeURIComponent(r.at)}`;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** Load /results/<dir>/report.json; null while loading or when there is none. */
export function useReport(dir: string | null): Report | null {
  const [r, setR] = useState<Report | null>(null);
  useEffect(() => {
    setR(null);
    if (!dir) return;
    let live = true;
    fetch(`${import.meta.env.BASE_URL}results/${dir}/report.json`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((j) => { if (live && j) setR({ ...j, dir }); }, () => {});
    return () => { live = false; };
  }, [dir]);
  return r;
}

/** Problems per screen key (the audit's `normal` run), for the badges on the grid's frames. */
export function countsByKey(r: Report | null) {
  const m = new Map<string, { n: number; worst: Severity }>();
  const rank = { high: 0, medium: 1, low: 2 };
  for (const s of r?.screens ?? []) {
    if (s.variant !== "normal" || !s.findings.length) continue;
    const worst = s.findings.reduce<Severity>((w, f) => (rank[f.severity] < rank[w] ? f.severity : w), "low");
    m.set(s.key, { n: s.findings.length, worst });
  }
  return m;
}

export function FindingsPanel({ report, url, onLoad, onEnlarge, onlyIssues, setOnlyIssues, onShot }: {
  report: Report; url: string; onLoad: (url: string) => void; onEnlarge: (keys: string[]) => void;
  onlyIssues: boolean; setOnlyIssues: (v: boolean) => void; onShot: (screenKey: string) => void;
}) {
  const [open, setOpen] = useState(true);
  const [all, setAll] = useState<Set<string>>(new Set());
  const n = { high: 0, medium: 0, low: 0 };
  for (const f of report.findings) n[f.severity]++;
  const matches = sameUrl(report.url, url);
  const withIssues = report.screens.filter((s) => s.findings.length).length;

  return (
    <section className="fx" aria-labelledby="fx-h">
      <header className="fx-head">
        <div>
          <h2 id="fx-h">{report.kind === "stress" ? "Stress test" : "Audit"}: {report.findings.length ? plural(report.findings.length, "problem") : "no problems found"}</h2>
          <p className="fx-sub">
            {report.findings.length ? <>{n.high} high · {n.medium} medium · {n.low} low · </> : null}
            {withIssues} of {plural(report.screens.length, "screen")} affected · {new Date(report.at).toLocaleString()}
          </p>
        </div>
        <div className="fx-tools">
          {report.kind === "audit" && matches ? (
            <label className="fx-check"><input type="checkbox" checked={onlyIssues} onChange={(e) => setOnlyIssues(e.target.checked)} /> Only screens with problems</label>
          ) : null}
          <button type="button" className="fx-btn" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? "Hide" : "Show"} list</button>
        </div>
      </header>
      {!matches ? (
        <p className="fx-note">This report is for <code>{report.url}</code>. <button type="button" className="fx-link" onClick={() => onLoad(report.url)}>Load that page</button></p>
      ) : null}
      {report.baseline ? (
        <div className="fx-base">
          <p className="fx-note">Against the run of {new Date(report.baseline.at).toLocaleString()}: <b>{report.baseline.new} new</b> · {report.baseline.unchanged} still there · {report.baseline.fixed.length} fixed</p>
          {report.baseline.fixed.length ? (
            <ul className="fx-fixed">
              {report.baseline.fixed.map((f) => <li key={f.id}><span className="fx-status is-fixed">fixed</span> {f.title}: <code>{f.component}</code></li>)}
            </ul>
          ) : null}
        </div>
      ) : null}
      {open && report.findings.length ? (
        <ol className="fx-list">
          {report.findings.map((f) => (
            <li key={f.id} className={`fx-item is-${f.severity}`}>
              <div className="fx-row">
                <span className={`fx-sev is-${f.severity}`}>{f.severity}</span>
                <b className="fx-title">{f.title}</b>
                <code className="fx-comp" title={f.component}>{f.component}</code>
                {f.status ? <span className={`fx-status is-${f.status}`}>{f.status === "new" ? "new" : "still there"}</span> : null}
              </div>
              {f.labels.length ? <p className="fx-labels">{f.labels.map((l) => `“${l}”`).join(", ")}</p> : null}
              <p className="fx-detail">{f.screens[0].detail}</p>
              <p className="fx-where">On {f.screens.length} of {report.screens.length}: {f.where}</p>
              {f.fix?.css ? (
                <details className="fx-fix">
                  <summary>Suggested fix</summary>
                  <pre><code>{f.fix.css}</code></pre>
                  <p>{f.fix.why}</p>
                </details>
              ) : null}
              <div className="fx-screens">
                {(all.has(f.id) ? f.screens : f.screens.slice(0, 8)).map((s) => (
                  <button key={`${s.key}~${s.variant}`} type="button" className="fx-screen" onClick={() => onShot(`${s.key}~${s.variant}`)} title="See the marked screenshot">
                    {s.label}{VARIANT[s.variant] ? ` · ${VARIANT[s.variant]}` : ""} <span>{s.page.width}×{s.page.height}</span>
                  </button>
                ))}
                {f.screens.length > 8 && !all.has(f.id) ? (
                  <button type="button" className="fx-screen is-more" onClick={() => setAll(new Set(all).add(f.id))}>+{f.screens.length - 8} more</button>
                ) : null}
                {report.kind === "audit" && matches ? (
                  <button type="button" className="fx-btn is-small" onClick={() => onEnlarge(f.screens.map((s) => s.key))}>Enlarge these</button>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}

/** A screen's full-page screenshot with the problems marked, on the same dark canvas as the expanded view. */
export function ShotViewer({ report, screenKey, onKey, onClose }: { report: Report; screenKey: string; onKey: (k: string) => void; onClose: () => void }) {
  const list = report.screens.filter((s) => s.findings.length);
  const all = list.length ? list : report.screens;
  const i = Math.max(0, all.findIndex((s) => `${s.key}~${s.variant}` === screenKey));
  const s = all[i];
  const close = useRef<HTMLButtonElement>(null);
  const step = (d: number) => { const t = all[(i + d + all.length) % all.length]; onKey(`${t.key}~${t.variant}`); };

  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    close.current?.focus();
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; back?.focus(); };
  }, []);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") step(1);
      else if (e.key === "ArrowLeft") step(-1);
    };
    addEventListener("keydown", on);
    return () => removeEventListener("keydown", on);
  });
  if (!s) return null;

  return (
    <div className="ex" role="dialog" aria-modal="true" aria-label={`Screenshot: ${s.label}`}>
      <header className="ex-bar">
        <div className="ex-name">
          <b>{s.label}{VARIANT[s.variant] ? ` · ${VARIANT[s.variant]}` : ""}</b>
          <span>Page {s.page.width} × {s.page.height} · {plural(s.findings.length, "problem")}</span>
        </div>
        <div className="ex-tools">
          {all.length > 1 ? (
            <>
              <button type="button" className="ex-btn" onClick={() => step(-1)} aria-label="Previous screen" title="Previous (←)">‹</button>
              <span className="ex-count">{i + 1} / {all.length}</span>
              <button type="button" className="ex-btn" onClick={() => step(1)} aria-label="Next screen" title="Next (→)">›</button>
              <span className="ex-sep" aria-hidden />
            </>
          ) : null}
          <a className="ex-btn" href={shotUrl(report, s.shot)} target="_blank" rel="noreferrer" aria-label="Open the screenshot in a new tab" title="Open the image">↗</a>
          <button type="button" className="ex-btn" ref={close} onClick={onClose} aria-label="Close" title="Close (Esc)">✕</button>
        </div>
      </header>
      <ShotBody report={report} s={s} />
    </div>
  );
}

/** The marked screenshot beside its numbered list of problems. Also used by the expanded view's Audit tab. */
export function ShotBody({ report, s }: { report: Report; s: Screen }) {
  const pane = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  // Scroll the screenshot so the problem's mark sits a little below the top.
  const go = (f: ScreenFinding) => {
    const k = (img.current?.clientWidth ?? s.page.width) / s.page.width;
    pane.current?.scrollTo({ top: Math.max(0, f.box.y * k - 80), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  return (
    <div className="shot">
      <div className="shot-img" ref={pane}>
        <img ref={img} src={shotUrl(report, s.shot)} alt={`Full page on ${s.label}, problems outlined and numbered`} width={s.page.width} />
      </div>
      <ol className="shot-list">
        {s.findings.length ? s.findings.map((f, i) => (
          <li key={i} className={`is-${f.severity}`}>
            <button type="button" className="shot-go" onClick={() => go(f)} title="Show it on the screenshot">
              <span className="shot-n">{i + 1}</span>
              <span>
                <b>{f.label ? `“${f.label}”` : f.element}</b>
                <span className="shot-d">{f.detail}</span>
                <code>{f.component}</code>
              </span>
            </button>
          </li>
        )) : <li className="shot-none">No problems on this screen.</li>}
      </ol>
    </div>
  );
}
