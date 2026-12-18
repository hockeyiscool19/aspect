import { randomUUID } from "node:crypto";
import { BROWSERS, DEVICES } from "../src/matrix";
import type { Store } from "./store";

// Page areas measured on real phones and tablets: a person opens /aspect/?measure in a browser on their device,
// confirms which device and browser it is, and the page sends what the browser actually leaves (innerWidth ×
// innerHeight at the top of a fresh page). Each submission is one file; `summary` gives the median per device ×
// browser × orientation, which scripts/apply-measurements.mjs writes into src/matrix/measured.json once enough
// agree. Nothing that identifies the person is kept: no IP, no cookie, and the user agent only as browser/OS family.

export type Measurement = {
  device: string; browser: string; orientation: "portrait" | "landscape";
  innerWidth: number; innerHeight: number; screenWidth: number; screenHeight: number; dpr: number;
  standalone: boolean; family: string; at: string;
};

const num = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? Math.round(v * 100) / 100 : null;

/** A submission checked field by field, or a reason it was refused. */
export function parseMeasurement(b: Record<string, unknown>): Measurement | string {
  const device = DEVICES.find((d) => d.id === b.device);
  if (!device) return "Unknown device.";
  if (!BROWSERS.some((x) => x.id === b.browser)) return "Unknown browser.";
  if (b.orientation !== "portrait" && b.orientation !== "landscape") return "Orientation is portrait or landscape.";
  const iw = num(b.innerWidth, 200, 4000), ih = num(b.innerHeight, 150, 4000), sw = num(b.screenWidth, 200, 4000), sh = num(b.screenHeight, 200, 4000), dpr = num(b.dpr, 0.5, 5);
  if (iw === null || ih === null || sw === null || sh === null || dpr === null) return "The numbers are missing or out of range.";
  // The screen must be this device's (either way round), within a few px: a wrong device pick is refused.
  const fits = (a: number, b2: number) => Math.abs(a - b2) <= 4;
  if (!((fits(sw, device.width) && fits(sh, device.height)) || (fits(sw, device.height) && fits(sh, device.width)))) return `This screen is ${sw} × ${sh}, not the ${device.name}'s ${device.width} × ${device.height}.`;
  const wide = b.orientation === "landscape" ? device.height : device.width;
  if (!fits(iw, wide)) return `The page is ${iw}px wide; in ${b.orientation} on this device it should be ${wide}. Zoom out to 100% and try again.`;
  const family = typeof b.family === "string" ? b.family.replace(/[^\w .-]/g, "").slice(0, 40) : "";
  return { device: device.id, browser: b.browser as string, orientation: b.orientation, innerWidth: iw, innerHeight: ih, screenWidth: sw, screenHeight: sh, dpr, standalone: b.standalone === true, family, at: new Date().toISOString() };
}

export async function saveMeasurement(store: Store, m: Measurement) {
  await store.put(`measurements/${m.at.slice(0, 10)}/${randomUUID()}.json`, JSON.stringify(m), "application/json");
}

export type Summary = { device: string; browser: string; orientation: string; height: number; n: number; min: number; max: number; last: string }[];

let cached: { at: number; value: Summary } | null = null;

/** Median page height per device × browser × orientation, from in-browser (not home-screen) measurements. */
export async function summary(store: Store): Promise<Summary> {
  if (cached && Date.now() - cached.at < 10 * 60_000) return cached.value;
  const keys = (await store.list("measurements/", 3000)).filter((k) => k.endsWith(".json"));
  const groups = new Map<string, Measurement[]>();
  for (let i = 0; i < keys.length; i += 20) {
    const batch = await Promise.all(keys.slice(i, i + 20).map((k) => store.get(k).then((x) => (x ? (JSON.parse(x.body.toString()) as Measurement) : null), () => null)));
    for (const m of batch) {
      if (!m || m.standalone) continue;
      const k = `${m.device}/${m.browser}/${m.orientation}`;
      groups.set(k, [...(groups.get(k) ?? []), m]);
    }
  }
  const value: Summary = [...groups].map(([k, list]) => {
    const hs = list.map((m) => m.innerHeight).sort((a, b) => a - b);
    const [device, browser, orientation] = k.split("/");
    return { device, browser, orientation, height: hs[Math.floor(hs.length / 2)], n: hs.length, min: hs[0], max: hs[hs.length - 1], last: list.map((m) => m.at).sort().at(-1)! };
  });
  cached = { at: Date.now(), value };
  return value;
}
