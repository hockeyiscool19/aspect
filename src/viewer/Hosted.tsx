import { useEffect, useState } from "react";
import type { BrowserId, Kind, Orientation } from "../matrix";

// What only the hosted viewer can do (the `aspect` service answers BASE/api/config; the local dev server
// doesn't): run an audit on the server, draw frames as server screenshots for pages that refuse to be framed,
// and tell which pages those are.

export const BASE = import.meta.env.BASE_URL;

export function useHosted() {
  const [hosted, setHosted] = useState<{ maxScreens: number } | null>(null);
  useEffect(() => {
    fetch(`${BASE}api/config`).then((r) => (r.ok ? r.json() : null)).then((j) => j?.hosted && setHosted(j), () => {});
  }, []);
  return hosted;
}

/** Whether the page lets the viewer frame it; null while unknown or when not hosted. */
export function useFrameable(url: string, hosted: boolean) {
  const [v, setV] = useState<{ frameable: boolean; reason: string } | null>(null);
  useEffect(() => {
    setV(null);
    if (!hosted || url.startsWith(location.origin)) return;
    let live = true;
    fetch(`${BASE}api/frameable?url=${encodeURIComponent(url)}`).then((r) => (r.ok ? r.json() : null)).then((j) => live && j && setV(j), () => {});
    return () => { live = false; };
  }, [url, hosted]);
  return v;
}

export const shotSrc = (url: string, device: string, browser: string, orientation: string) =>
  `${BASE}api/shot?${new URLSearchParams({ url, device, browser, orientation })}`;

type Run = { state: "idle" } | { state: "running"; done: number; total: number; label: string } | { state: "error"; error: string };

/** Run an audit on the hosted runner for what the viewer shows; calls onDone with the result's id. */
export function AuditButton({ url, kinds, browsers, orientation, onDone }: { url: string; kinds: Kind[]; browsers: BrowserId[]; orientation: Orientation | "both"; onDone: (id: string) => void }) {
  const [run, setRun] = useState<Run>({ state: "idle" });
  const go = async () => {
    setRun({ state: "running", done: 0, total: 0, label: "Starting…" });
    try {
      const res = await fetch(`${BASE}api/audit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, kinds, browsers, orientations: orientation === "both" ? ["portrait", "landscape"] : [orientation] }),
      });
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => ({}))).error ?? `${res.status}`);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const m = JSON.parse(buf.slice(0, i));
          buf = buf.slice(i + 1);
          if (m.type === "start") setRun({ state: "running", done: 0, total: m.total, label: "Loading the page…" });
          else if (m.type === "progress") setRun({ state: "running", done: m.done, total: m.total, label: m.label });
          else if (m.type === "error") throw new Error(m.error);
          else if (m.type === "done") { setRun({ state: "idle" }); onDone(m.id); return; }
        }
      }
      throw new Error("The runner stopped before finishing.");
    } catch (e) {
      setRun({ state: "error", error: (e as Error).message });
    }
  };
  return (
    <div className="run" aria-live="polite">
      <button type="button" className="run-btn" onClick={go} disabled={run.state === "running"}>
        {run.state === "running" ? "Auditing…" : "Audit these screens"}
      </button>
      {run.state === "running" ? <span className="run-note">{run.total ? `${run.done} of ${run.total} · ${run.label}` : run.label}</span> : null}
      {run.state === "error" ? <span className="run-note is-error">{run.error}</span> : null}
    </div>
  );
}
