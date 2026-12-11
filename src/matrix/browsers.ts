import type { Platform } from "./devices";

export type BrowserId = "safari" | "chrome" | "samsung" | "firefox" | "edge";

export type Browser = { id: BrowserId; name: string; platforms: Platform[] };

export const BROWSERS: Browser[] = [
  { id: "safari", name: "Safari", platforms: ["ios", "ipados", "macos"] },
  { id: "chrome", name: "Chrome", platforms: ["ios", "ipados", "android", "macos", "windows"] },
  { id: "samsung", name: "Samsung Internet", platforms: ["android"] },
  { id: "firefox", name: "Firefox", platforms: ["ios", "ipados", "android", "macos", "windows"] },
  { id: "edge", name: "Edge", platforms: ["ios", "ipados", "android", "macos", "windows"] },
];

export const browserById = (id: BrowserId) => BROWSERS.find((b) => b.id === id)!;

/** The engine Playwright runs: every browser on iPhone and iPad is WebKit underneath. */
export function engineFor(browser: BrowserId, platform: Platform): "webkit" | "chromium" | "firefox" {
  if (platform === "ios" || platform === "ipados") return "webkit";
  if (browser === "safari") return "webkit";
  if (browser === "firefox") return "firefox";
  return "chromium";
}

const IOS = "CPU iPhone OS 18_5 like Mac OS X";
const IPAD = "CPU OS 18_5 like Mac OS X";
const ANDROID = "Linux; Android 15; K";
const MAC = "Macintosh; Intel Mac OS X 10_15_7";
const WIN = "Windows NT 10.0; Win64; x64";
const CHROME_V = "140.0.0.0";

export function userAgent(browser: BrowserId, platform: Platform): string {
  const apple = platform === "ios" ? `iPhone; ${IOS}` : `iPad; ${IPAD}`;
  if (platform === "ios" || platform === "ipados") {
    const tail = { safari: "Version/18.5 Mobile/15E148 Safari/604.1", chrome: "CriOS/140.0.7339.122 Mobile/15E148 Safari/604.1", firefox: "FxiOS/143.0 Mobile/15E148 Safari/605.1.15", edge: "EdgiOS/140.0.3485.94 Version/18.0 Mobile/15E148 Safari/604.1", samsung: "" }[browser];
    return `Mozilla/5.0 (${apple}) AppleWebKit/605.1.15 (KHTML, like Gecko) ${tail}`;
  }
  if (platform === "android") {
    if (browser === "firefox") return "Mozilla/5.0 (Android 15; Mobile; rv:143.0) Gecko/143.0 Firefox/143.0";
    const extra = browser === "samsung" ? " SamsungBrowser/28.0" : browser === "edge" ? " EdgA/140.0.3485.94" : "";
    return `Mozilla/5.0 (${ANDROID}) AppleWebKit/537.36 (KHTML, like Gecko)${extra} Chrome/${CHROME_V} Mobile Safari/537.36`;
  }
  const os = platform === "macos" ? MAC : WIN;
  if (browser === "safari") return `Mozilla/5.0 (${os}) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15`;
  if (browser === "firefox") return `Mozilla/5.0 (${os}; rv:143.0) Gecko/20100101 Firefox/143.0`;
  return `Mozilla/5.0 (${os}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROME_V} Safari/537.36${browser === "edge" ? " Edg/140.0.3485.94" : ""}`;
}
