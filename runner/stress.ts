import { DEVICES, geometry, type Geometry } from "../src/matrix";

// `aspect stress`: a few hard screens, each under every variant. The screens are the extremes the main
// matrix doesn't reach (a 280px phone, WCAG's 320 × 256 reflow size) plus one of each kind.

export const VARIANTS = [
  { id: "normal", label: "as is" },
  { id: "long-text", label: "text 40% longer (translations)" },
  { id: "big-text", label: "text 150% (larger text setting)" },
  { id: "rtl", label: "right to left" },
] as const;

const byId = (id: string) => DEVICES.find((d) => d.id === id)!;

/** A screen that isn't a real device: just a page size, marked as such. */
function bare(id: string, name: string, width: number, height: number, kind: "phone" | "computer", source: string): Geometry {
  const device = { id, name, kind, platform: kind === "phone" ? "android" : "windows", width, height } as Geometry["device"];
  return { device, browser: "chrome", orientation: "portrait", screen: { width, height }, page: { width, height }, top: [], bottom: [], source };
}

export function stressScreens(): Geometry[] {
  return [
    bare("narrow-280", "280px-wide phone (folded Galaxy Fold cover)", 280, 653, "phone", "estimate: the first Galaxy Fold's cover screen"),
    geometry(byId("iphone-se"), "safari", "portrait"),
    geometry(byId("iphone-se"), "safari", "landscape"),
    bare("reflow-320", "Reflow 320 × 256 (1280 × 1024 zoomed 400%)", 320, 256, "computer", "WCAG 2.2 success criterion 1.4.10, Reflow"),
    geometry(byId("ipad-mini"), "safari", "portrait"),
    geometry(byId("windows-1366"), "chrome", "portrait"),
  ];
}
