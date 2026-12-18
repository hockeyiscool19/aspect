import { DEVICES, type Device, type Kind } from "./devices";
import { BROWSERS, browserById, type BrowserId } from "./browsers";
import MEASURED from "./measured.json" with { type: "json" };

// What a browser leaves of a screen. Bars are listed top to bottom; the page is what's between.
// Heights come from, in order of trust: a real measurement, a Playwright device profile, or the
// typical bar heights below (marked "estimate"). Landscape is always an estimate.

export type Orientation = "portrait" | "landscape";
export type BarKind = "status" | "menubar" | "tabs" | "url" | "toolbar" | "home" | "taskbar";
export type Bar = { kind: BarKind; height: number };

export type Geometry = {
  device: Device;
  browser: BrowserId;
  orientation: Orientation;
  screen: { width: number; height: number };
  page: { width: number; height: number };
  top: Bar[];
  bottom: Bar[];
  source: string;
};

const EST = "estimate from typical bar heights";

/** Bars for one device + browser + orientation, before any known page height is applied. */
function bars(d: Device, b: BrowserId, o: Orientation): { top: Bar[]; bottom: Bar[] } {
  const s = d.statusBar ?? 24;
  const home: Bar[] = d.homeIndicator ? [{ kind: "home", height: o === "landscape" ? 21 : d.kind === "tablet" ? 20 : 34 }] : [];
  switch (d.platform) {
    case "ios":
      if (o === "landscape") {
        // The status bar hides; every browser keeps one compact bar at the top.
        return { top: [{ kind: "url", height: b === "safari" ? 44 : 50 }], bottom: home };
      }
      if (b === "safari") return { top: [{ kind: "status", height: s }], bottom: [{ kind: "toolbar", height: d.height - s - 664 * (d.height / 844) }] };
      // Chrome, Firefox and Edge on iPhone: address bar on top, toolbar at the bottom (calibrated on a real iPhone 14).
      return { top: [{ kind: "status", height: s }, { kind: "url", height: 56 }], bottom: [{ kind: "toolbar", height: 55 }, ...home] };
    case "ipados":
      if (b === "safari") return { top: [{ kind: "status", height: s }, { kind: "url", height: 50 }], bottom: [] };
      return { top: [{ kind: "status", height: s }, { kind: "tabs", height: 40 }, { kind: "url", height: 56 }], bottom: [] };
    case "android": {
      const status: Bar = { kind: "status", height: s };
      const tablet = d.kind === "tablet";
      // Sideways, Samsung Internet and Edge fold their bottom toolbar into the top bar, like tablets.
      const noBottom = tablet || o === "landscape";
      const tabs: Bar[] = tablet && b !== "firefox" ? [{ kind: "tabs", height: 40 }] : [];
      const taskbar: Bar[] = tablet ? [{ kind: "taskbar", height: 48 }] : [];
      if (b === "samsung") return { top: [status, ...tabs, { kind: "url", height: 56 }], bottom: [...(noBottom ? [] : [{ kind: "toolbar" as const, height: 48 }]), ...taskbar] };
      if (b === "edge") return { top: [status, ...tabs, { kind: "url", height: 56 }], bottom: [...(noBottom ? [] : [{ kind: "toolbar" as const, height: 56 }]), ...taskbar] };
      return { top: [status, ...tabs, { kind: "url", height: b === "chrome" ? 52 : 56 }], bottom: taskbar };
    }
    case "macos": {
      const menubar: Bar = { kind: "menubar", height: s };
      if (b === "safari") return { top: [menubar, { kind: "url", height: 52 }], bottom: [] };
      return { top: [menubar, { kind: "tabs", height: b === "firefox" ? 44 : 41 }, { kind: "url", height: b === "firefox" ? 40 : 46 }], bottom: [] };
    }
    case "windows":
      return { top: [{ kind: "tabs", height: b === "firefox" ? 44 : 41 }, { kind: "url", height: b === "firefox" ? 40 : 47 }], bottom: [{ kind: "taskbar", height: 48 }] };
  }
}

const sum = (bs: Bar[]) => bs.reduce((n, x) => n + x.height, 0);

export function available(d: Device, b: BrowserId) {
  return browserById(b).platforms.includes(d.platform);
}

export function geometry(d: Device, b: BrowserId, o: Orientation = "portrait"): Geometry {
  const rotate = o === "landscape" && d.kind !== "computer";
  const screen = rotate ? { width: d.height, height: d.width } : { width: d.width, height: d.height };
  const { top, bottom } = bars(d, b, rotate ? "landscape" : "portrait");
  let source = rotate ? `${EST} (landscape)` : EST;

  // A measured page height (measured.json, from /aspect/?measure on real devices; scripts/apply-measurements.mjs)
  // wins in either orientation; then, in portrait, a known one from devices.ts. Stretch the bottom bar to match.
  const m = (MEASURED as Record<string, { height: number; n: number }>)[`${d.id}/${b}/${rotate ? "landscape" : "portrait"}`];
  const known = m ? { height: m.height, source: `measured on real devices (median of ${m.n})` } : !rotate ? d.pages?.[b as "safari" | "chrome"] : undefined;
  if (known) {
    const rest = screen.height - sum(top) - known.height;
    const toolbar = bottom.find((x) => x.kind !== "home" && x.kind !== "taskbar");
    const fixed = sum(bottom.filter((x) => x !== toolbar));
    if (toolbar) toolbar.height = Math.max(0, rest - fixed);
    else if (rest > 0) bottom.unshift({ kind: "toolbar", height: rest });
    // Bars taller than the measurement allows: the top bar next to the page gives way.
    let over = sum(top) + sum(bottom) + known.height - screen.height;
    for (let i = top.length - 1; over > 0 && i >= 0; i--) {
      const cut = Math.min(over, top[i].height);
      top[i].height -= cut;
      over -= cut;
    }
    source = known.source;
  }
  for (const x of bottom) x.height = Math.max(0, Math.round(x.height));
  const pageH = screen.height - sum(top) - sum(bottom);
  return { device: d, browser: b, orientation: rotate ? "landscape" : "portrait", screen, page: { width: screen.width, height: pageH }, top, bottom, source };
}

export type Filter = { kinds?: Kind[]; browsers?: BrowserId[]; orientations?: Orientation[]; devices?: string[] };

/** Every device × browser × orientation the filter allows (computers are portrait only). */
export function matrix(f: Filter = {}): Geometry[] {
  const out: Geometry[] = [];
  for (const d of DEVICES) {
    if (f.kinds && !f.kinds.includes(d.kind)) continue;
    if (f.devices && !f.devices.includes(d.id)) continue;
    for (const b of BROWSERS) {
      if (f.browsers && !f.browsers.includes(b.id)) continue;
      if (!available(d, b.id)) continue;
      const os: Orientation[] = d.kind === "computer" ? ["portrait"] : f.orientations ?? ["portrait"];
      for (const o of os) out.push(geometry(d, b.id, o));
    }
  }
  return out;
}

/** One frame's id, the same in the viewer, the runner and the audit report: device/browser/orientation. */
export const comboKey = (g: Pick<Geometry, "device" | "browser" | "orientation">) => `${g.device.id}/${g.browser}/${g.orientation}`;
