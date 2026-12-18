import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Input, Segmented } from "antd";
import { BROWSERS, DEVICES, KINDS, available, browserById, geometry, type BrowserId, type Geometry, type Kind, type Orientation } from "../matrix";
import { Frame, frameBox } from "./Frame";
import { AuditButton, shotSrc, useFrameable, useHosted } from "./Hosted";
import { FindingsPanel, ShotBody, ShotViewer, countsByKey, sameUrl, useReport, type Report, type Screen } from "./Findings";

// The viewer: one URL, every screen. Pick any browsers (each draws its own bars and leaves its own
// page area), which kinds of screens, and the orientation. The settings live in the URL hash, so a
// view can be shared. With `report=<dir>` it also shows what `aspect audit` or `aspect stress` found.

// big: frames drawn at twice the size. only: hide frames with no problems in the report.
type State = { url: string; browsers: BrowserId[]; kinds: Kind[]; orientation: Orientation | "both"; zoom: number; report: string | null; big: string[]; only: boolean };

// Opens on the bundled fixture (fixture/vault), served beside the viewer, so there is always a page to look at.
// BASE_URL is / in development and the --base a build was given (such as /aspect/) when hosted under a path.
const DEFAULT: State = { url: `${location.origin}${import.meta.env.BASE_URL}fixture/vault/`, browsers: ["safari"], kinds: ["phone"], orientation: "both", zoom: 1, report: null, big: [], only: false };
const BASE_SCALE: Record<Kind, number> = { phone: 0.5, tablet: 0.3, computer: 0.2 };

/** Only web pages go in the frames: a link must not be able to load a javascript: or data: URL. */
const isWebUrl = (u: string | null): u is string => !!u && /^https?:\/\//i.test(u);

function readHash(): State {
  try {
    const p = new URLSearchParams(location.hash.slice(1));
    return {
      url: isWebUrl(p.get("url")) ? p.get("url")! : DEFAULT.url,
      browsers: (p.get("browsers")?.split(",").filter(Boolean) as BrowserId[]) ?? DEFAULT.browsers,
      kinds: (p.get("kinds")?.split(",").filter(Boolean) as Kind[]) ?? DEFAULT.kinds,
      orientation: (p.get("orientation") as State["orientation"]) ?? DEFAULT.orientation,
      zoom: Number(p.get("zoom")) || DEFAULT.zoom,
      report: p.get("report") || null,
      big: p.get("big")?.split(",").filter(Boolean) ?? [],
      only: p.get("only") === "1",
    };
  } catch {
    return DEFAULT;
  }
}

const Svg = ({ d }: { d: string }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
);
const ICON = {
  expand: "M9.5 2.5h4v4M13.5 2.5 9 7M6.5 13.5h-4v-4M2.5 13.5 7 9",
  enlarge: "M7 2.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9ZM13.5 13.5l-3.3-3.3M7 5v4M5 7h4",
  shrink: "M7 2.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9ZM13.5 13.5l-3.3-3.3M5 7h4",
  close: "M3.5 3.5l9 9M12.5 3.5l-9 9",
  open: "M9 2.5h4.5V7M13.5 2.5 7.5 8.5M11.5 9.5v3a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3",
  prev: "M10 3.5 5.5 8l4.5 4.5",
  next: "M6 3.5 10.5 8 6 12.5",
};

const keyOf = (g: Geometry) => `${g.device.id}/${g.browser}/${g.orientation}`;
const label = (g: Geometry) => [g.device.name, browserById(g.browser).name, g.device.kind === "computer" ? "" : g.orientation].filter(Boolean).join(" · ");

function useWindowSize() {
  const [size, setSize] = useState({ w: innerWidth, h: innerHeight });
  useEffect(() => {
    const on = () => setSize({ w: innerWidth, h: innerHeight });
    addEventListener("resize", on);
    return () => removeEventListener("resize", on);
  }, []);
  return size;
}

/** Full-screen view of one frame on a dark canvas, like a design tool's presentation view: the device
 * centred at the largest size that fits (never above its real size), ←/→ for the other frames, Esc to close. */
function Expanded({ list, index, src, onIndex, onClose, report, screens, shots }: { list: Geometry[]; index: number; src: string; onIndex: (i: number) => void; onClose: () => void; report: Report | null; screens: Map<string, Screen>; shots: boolean }) {
  const g = list[index];
  const audit = screens.get(keyOf(g));
  const [tab, setTab] = useState<"live" | "audit">("live");
  const showAudit = tab === "audit" && audit && report;
  const { w, h } = useWindowSize();
  const close = useRef<HTMLButtonElement>(null);
  const box = frameBox(g);
  const scale = Math.min(1, (w - 160) / box.width, (h - 56 - 64) / box.height);
  const step = (d: number) => onIndex((index + d + list.length) % list.length);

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

  return (
    <div className="ex" role="dialog" aria-modal="true" aria-label={label(g)}>
      <header className="ex-bar">
        <div className="ex-name">
          <b>{label(g)}</b>
          <span>Page {g.page.width} × {g.page.height}{g.source.startsWith("estimate") ? " · est." : ""}{showAudit ? "" : ` · ${Math.round(scale * 100)}%`}</span>
        </div>
        {audit ? (
          <div className="ex-tabs" role="tablist" aria-label="View">
            <button type="button" role="tab" aria-selected={tab === "live"} onClick={() => setTab("live")}>Live</button>
            <button type="button" role="tab" aria-selected={tab === "audit"} onClick={() => setTab("audit")}>Audit · {audit.findings.length}</button>
          </div>
        ) : null}
        <div className="ex-tools">
          {list.length > 1 ? (
            <>
              <button type="button" className="ex-btn" onClick={() => step(-1)} aria-label="Previous frame" title="Previous (←)"><Svg d={ICON.prev} /></button>
              <span className="ex-count">{index + 1} / {list.length}</span>
              <button type="button" className="ex-btn" onClick={() => step(1)} aria-label="Next frame" title="Next (→)"><Svg d={ICON.next} /></button>
              <span className="ex-sep" aria-hidden />
            </>
          ) : null}
          <a className="ex-btn" href={src} target="_blank" rel="noreferrer" aria-label="Open the page in a new tab" title="Open in a new tab"><Svg d={ICON.open} /></a>
          <button type="button" className="ex-btn" ref={close} onClick={onClose} aria-label="Close" title="Close (Esc)"><Svg d={ICON.close} /></button>
        </div>
      </header>
      {showAudit ? <ShotBody report={report} s={audit} /> : (
        <div className="ex-stage" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
          <Frame key={keyOf(g)} g={g} src={src} scale={scale} shot={shots ? shotSrc(src, g.device.id, g.browser, g.orientation) : undefined} />
        </div>
      )}
    </div>
  );
}

function Chips<T extends string>({ label, options, value, onChange }: { label: string; options: { value: T; label: string }[]; value: T[]; onChange: (v: T[]) => void }) {
  return (
    <div className="chips" role="group" aria-label={label}>
      <span className="chips-label">{label}</span>
      {options.map((o) => {
        const on = value.includes(o.value);
        return (
          <button key={o.value} type="button" className="chip" aria-pressed={on}
            onClick={() => onChange(on ? value.filter((v) => v !== o.value) : [...value, o.value])}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function App() {
  const [s, setS] = useState<State>(readHash);
  const [draft, setDraft] = useState(s.url);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [shot, setShot] = useState<string | null>(null);
  const report = useReport(s.report);
  const hosted = useHosted();
  const frameable = useFrameable(s.url, !!hosted);
  // The page refuses to be framed: draw each frame as the hosted runner's screenshot of its first screen.
  const shots = frameable?.frameable === false;
  const forThisPage = report && report.kind === "audit" && sameUrl(report.url, s.url) ? report : null;
  const counts = useMemo(() => countsByKey(forThisPage), [forThisPage]);
  const screens = useMemo(() => new Map((forThisPage?.screens ?? []).filter((x) => x.variant === "normal").map((x) => [x.key, x])), [forThisPage]);
  const hidden = (g: Geometry) => s.only && !!forThisPage && !counts.has(keyOf(g));
  const toggleBig = (k: string) => set({ big: s.big.includes(k) ? s.big.filter((x) => x !== k) : [...s.big, k] });
  const set = (patch: Partial<State>) => setS((p) => ({ ...p, ...patch }));

  // A pasted or edited link (hash change) replaces the settings.
  useEffect(() => {
    const on = () => { const next = readHash(); setS(next); setDraft(next.url); };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);

  useEffect(() => {
    const p = new URLSearchParams({ url: s.url, browsers: s.browsers.join(","), kinds: s.kinds.join(","), orientation: s.orientation, zoom: String(s.zoom) });
    if (s.report) p.set("report", s.report);
    if (s.big.length) p.set("big", s.big.join(","));
    if (s.only) p.set("only", "1");
    history.replaceState(null, "", `#${p}`);
  }, [s]);

  const orientations: Orientation[] = s.orientation === "both" ? ["portrait", "landscape"] : [s.orientation];
  const sections = useMemo(() => KINDS.filter((k) => s.kinds.includes(k.kind)).map((k) => ({
    ...k,
    devices: DEVICES.filter((d) => d.kind === k.kind).map((d) => ({ d, browsers: s.browsers.filter((b) => available(d, b)) })).filter((x) => x.browsers.length),
  })), [s.kinds, s.browsers]);

  // Every frame on screen, in order, so the expanded view can step through them.
  const shown = useMemo(() => sections.flatMap((sec) => sec.devices.flatMap(({ d, browsers }) =>
    (sec.kind === "computer" ? ["portrait" as Orientation] : orientations).flatMap((o) => browsers.map((b) => geometry(d, b, o))))).filter((g) => !hidden(g)), [sections, s.orientation, s.only, counts]);
  const exIndex = expanded ? shown.findIndex((g) => keyOf(g) === expanded) : -1;

  const load = () => {
    const v = draft.trim();
    if (!v) return;
    set({ url: isWebUrl(v) ? v : `https://${v}` });
  };

  return (
    <div className="app">
      <header className="top">
        <h1>Aspect<span> Every screen, every browser.</span></h1>
        <form className="url" onSubmit={(e) => { e.preventDefault(); load(); }}>
          <Input value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="Page URL" size="large" placeholder="https://…" />
          <Button htmlType="submit" type="primary" size="large">Load</Button>
        </form>
        <div className="controls">
          <Chips label="Browsers" value={s.browsers} onChange={(v) => set({ browsers: v })} options={BROWSERS.map((b) => ({ value: b.id, label: b.name }))} />
          <Chips label="Screens" value={s.kinds} onChange={(v) => set({ kinds: v })} options={KINDS.map((k) => ({ value: k.kind, label: k.label }))} />
          <div className="chips">
            <span className="chips-label">Orientation</span>
            <Segmented value={s.orientation} onChange={(v) => set({ orientation: v as State["orientation"] })}
              options={[{ label: "Portrait", value: "portrait" }, { label: "Landscape", value: "landscape" }, { label: "Both", value: "both" }]} />
          </div>
          <div className="chips">
            <span className="chips-label">Zoom</span>
            <Segmented value={s.zoom} onChange={(v) => set({ zoom: v as number })}
              options={[{ label: "Small", value: 0.75 }, { label: "Medium", value: 1 }, { label: "Large", value: 1.5 }]} />
          </div>
        </div>
        {hosted ? (
          <AuditButton url={s.url} kinds={s.kinds} browsers={s.browsers} orientation={s.orientation} onDone={(id) => set({ report: id })} />
        ) : null}
        {shots ? <p className="run-note">This page doesn't allow framing ({frameable?.reason}), so the frames show screenshots of its first screen, taken in real browsers.</p> : null}
      </header>

      {report ? (
        <FindingsPanel report={report} url={s.url} onLoad={(u) => { setDraft(u); set({ url: u }); }} onShot={setShot}
          onlyIssues={s.only} setOnlyIssues={(v) => set({ only: v })}
          onEnlarge={(keys) => set({ big: [...new Set([...s.big, ...keys])], only: true })} />
      ) : null}
      {sections.length === 0 ? <p className="empty">Pick at least one browser and one kind of screen.</p> : null}
      {sections.map((sec) => (
        <section key={sec.kind} className="sec" aria-labelledby={`h-${sec.kind}`}>
          <h2 id={`h-${sec.kind}`}>{sec.label}</h2>
          <div className="grid">
            {sec.devices.flatMap(({ d, browsers }) => (sec.kind === "computer" ? ["portrait" as Orientation] : orientations).map((o) => {
              const gs = browsers.map((b) => geometry(d, b, o)).filter((g) => !hidden(g));
              if (!gs.length) return null;
              return (
              <figure className={`dev${gs.some((g) => s.big.includes(keyOf(g))) ? " is-big" : ""}`} key={d.id + o}>
                <div className="dev-frames">
                  {gs.map((g) => {
                    const b = g.browser;
                    const k = keyOf(g);
                    const big = s.big.includes(k);
                    const c = counts.get(k);
                    return (
                      <div className="dev-one" key={b}>
                        <div className={`dev-shot${c ? ` has-issues is-${c.worst}` : ""}`}>
                          <Frame g={g} src={s.url} scale={BASE_SCALE[d.kind] * s.zoom * (big ? 2 : 1)} shot={shots ? shotSrc(s.url, d.id, b, o) : undefined} />
                          <div className="dev-tools">
                            <button type="button" className="dev-tool" onClick={() => toggleBig(k)} aria-pressed={big} aria-label={`${big ? "Shrink" : "Enlarge"} ${label(g)}`} title={big ? "Back to normal size" : "Enlarge (2×)"}>
                              <Svg d={big ? ICON.shrink : ICON.enlarge} />
                            </button>
                            <button type="button" className="dev-tool" onClick={() => setExpanded(k)} aria-label={`Expand ${label(g)}`} title="Expand">
                              <Svg d={ICON.expand} />
                            </button>
                          </div>
                          {c ? (
                            <button type="button" className={`dev-badge is-${c.worst}`} onClick={() => setShot(`${k}~normal`)} title="See what the audit found here">
                              {c.n} {c.n === 1 ? "problem" : "problems"}
                            </button>
                          ) : null}
                        </div>
                        <p className="dev-b">{browserById(b).name}</p>
                        <p className="dev-page" title={g.source}>Page {g.page.width} × {g.page.height}{g.source.startsWith("estimate") ? " · est." : ""}</p>
                      </div>
                    );
                  })}
                </div>
                <figcaption>
                  <b>{d.name}</b>
                  <span>{o === "landscape" ? `${d.height} × ${d.width}, landscape` : `${d.width} × ${d.height}`}</span>
                </figcaption>
              </figure>
              );
            }))}
          </div>
        </section>
      ))}
      {exIndex >= 0 ? <Expanded list={shown} index={exIndex} src={s.url} report={forThisPage} screens={screens} shots={shots} onIndex={(i) => setExpanded(keyOf(shown[i]))} onClose={() => setExpanded(null)} /> : null}
      {shot && report ? <ShotViewer report={report} screenKey={shot} onKey={setShot} onClose={() => setShot(null)} /> : null}
      <footer className="foot">
        Page sizes come from a real measurement, a Playwright device profile, or typical bar heights (marked est.; hover a size for its source).
        Every iPhone and iPad browser runs WebKit, so the page renders the same; only the bars differ. Run the same matrix as checks with <code>aspect test &lt;url&gt;</code>, or find what breaks with <code>aspect audit &lt;url&gt; --open</code>.
      </footer>
    </div>
  );
}
