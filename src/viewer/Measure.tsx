import { useEffect, useMemo, useState } from "react";
import { BROWSERS, DEVICES, type BrowserId } from "../matrix";
import { BASE } from "./Hosted";

// /aspect/?measure: open this on a real phone or tablet, in the browser you want measured, and send what that
// browser leaves for the page. Enough agreeing measurements replace an estimate in the matrix
// (scripts/apply-measurements.mjs). Only the numbers below are sent: no cookie, no address kept.

function guessBrowser(ua: string): BrowserId {
  if (/SamsungBrowser/.test(ua)) return "samsung";
  if (/EdgA|EdgiOS|Edg\//.test(ua)) return "edge";
  if (/FxiOS|Firefox/.test(ua)) return "firefox";
  if (/CriOS|Chrome/.test(ua)) return "chrome";
  return "safari";
}

const read = () => ({
  innerWidth: innerWidth,
  innerHeight: innerHeight,
  screenWidth: screen.width,
  screenHeight: screen.height,
  dpr: devicePixelRatio,
  orientation: (innerWidth > innerHeight ? "landscape" : "portrait") as "portrait" | "landscape",
  standalone: matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true,
});

export function Measure() {
  const [m, setM] = useState(read);
  useEffect(() => {
    scrollTo(0, 0);
    const on = () => setTimeout(() => setM(read()), 300);
    addEventListener("resize", on);
    addEventListener("orientationchange", on);
    return () => { removeEventListener("resize", on); removeEventListener("orientationchange", on); };
  }, []);
  const matches = useMemo(() => DEVICES.filter((d) => d.kind !== "computer" && ((Math.abs(d.width - m.screenWidth) <= 4 && Math.abs(d.height - m.screenHeight) <= 4) || (Math.abs(d.height - m.screenWidth) <= 4 && Math.abs(d.width - m.screenHeight) <= 4))), [m]);
  const [device, setDevice] = useState("");
  const [browser, setBrowser] = useState<BrowserId>(() => guessBrowser(navigator.userAgent));
  const [sent, setSent] = useState<"" | "sending" | "sent" | string>("");
  useEffect(() => { if (!device && matches.length) setDevice(matches[0].id); }, [matches, device]);

  const family = /iPhone|iPad/.test(navigator.userAgent) ? "iOS" : /Android/.test(navigator.userAgent) ? "Android" : "other";
  const send = async () => {
    setSent("sending");
    const r = await fetch(`${BASE}api/measure`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...m, device, browser, family }) }).catch(() => null);
    setSent(r?.ok ? "sent" : ((await r?.json().catch(() => null))?.error ?? "Couldn't send. Try again."));
  };

  return (
    <main className="ms">
      <h1>Measure this browser</h1>
      <p>Aspect guesses most page sizes from typical bar heights. A measurement from your device makes them exact for everyone.</p>
      <ol className="ms-steps">
        <li>Open this page in the browser you want to measure, not in an app's built-in browser or from the home screen.</li>
        <li>Keep it at the top, with the address bar fully shown, at 100% zoom.</li>
        <li>Check the device and browser, then send. Turn the device sideways and send again for landscape.</li>
      </ol>
      <dl className="ms-nums">
        <div><dt>Page area</dt><dd>{m.innerWidth} × {m.innerHeight}</dd></div>
        <div><dt>Screen</dt><dd>{m.screenWidth} × {m.screenHeight}</dd></div>
        <div><dt>Orientation</dt><dd>{m.orientation}</dd></div>
      </dl>
      {m.standalone ? <p className="ms-warn">This page is open from the home screen, so it has no browser bars. Open it in the browser instead.</p> : null}
      {matches.length ? (
        <form className="ms-form" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <label>Device
            <select value={device} onChange={(e) => setDevice(e.target.value)}>
              {matches.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </label>
          <label>Browser
            <select value={browser} onChange={(e) => setBrowser(e.target.value as BrowserId)}>
              {BROWSERS.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
          <button type="submit" className="run-btn" disabled={sent === "sending" || m.standalone}>{sent === "sending" ? "Sending…" : "Send this measurement"}</button>
        </form>
      ) : (
        <p className="ms-warn">No device in Aspect's list has a {m.screenWidth} × {m.screenHeight} screen. Computers aren't measured here.</p>
      )}
      {sent === "sent" ? <p className="ms-ok">Thank you. Sent {m.innerWidth} × {m.innerHeight} for {DEVICES.find((d) => d.id === device)?.name}, {BROWSERS.find((b) => b.id === browser)?.name}, {m.orientation}.</p> : null}
      {sent && sent !== "sent" && sent !== "sending" ? <p className="ms-warn">{sent}</p> : null}
      <p className="ms-foot">Sent: the numbers above, the device and browser you picked, and iOS or Android. Nothing else. <a href={`${BASE}`}>Back to Aspect</a></p>
    </main>
  );
}
