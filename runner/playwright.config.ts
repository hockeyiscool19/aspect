import { defineConfig } from "@playwright/test";
import { browserById, comboKey, engineFor, matrix, userAgent, type Filter, type Geometry } from "../src/matrix";
import { VARIANTS, stressScreens } from "./stress";

// Built by the CLI. One Playwright project per screen (device × browser × orientation), each sized to the
// page area that browser leaves on that screen; `stress` adds a project per variant. Options arrive as JSON
// in ASPECT_OPTIONS. Modes: test (first-screen.spec.ts: pass or fail), audit and stress (audit.spec.ts:
// find and record what breaks).

export type Mode = "test" | "audit" | "stress";
export type Options = Filter & { url: string; mode?: Mode; visible?: string[]; inside?: string[]; out?: string; auth?: string };
const FIXTURE = "http://localhost:5190/fixture/vault/";
const opts: Options = JSON.parse(process.env.ASPECT_OPTIONS ?? JSON.stringify({ url: FIXTURE }));
const mode: Mode = opts.mode ?? "test";
// A page on Aspect's own server (the fixture) starts that server if it isn't running yet.
const ownServer = /^http:\/\/(localhost|127\.0\.0\.1):5190\//.test(opts.url);

function project(g: Geometry, variant = "normal") {
  const engine = engineFor(g.browser, g.device.platform);
  const mobile = g.device.kind !== "computer";
  const touch = mobile && engine !== "firefox";
  const est = g.source.startsWith("estimate") ? " (est.)" : "";
  const variantLabel = variant === "normal" ? "" : VARIANTS.find((v) => v.id === variant)?.label ?? variant;
  return {
    // Computers aren't rotated, so their names carry no orientation.
    name: [g.device.name, browserById(g.browser).name, mobile ? g.orientation : "", `page ${g.page.width}×${g.page.height}${est}`, variantLabel].filter(Boolean).join(" · "),
    metadata: {
      key: comboKey(g),
      label: [g.device.name, browserById(g.browser).name, mobile ? g.orientation : ""].filter(Boolean).join(" · "),
      device: g.device.id, browser: g.browser, orientation: mobile ? g.orientation : "", kind: g.device.kind,
      variant, touch, source: g.source, page: g.page,
    },
    use: {
      browserName: engine,
      viewport: g.page,
      screen: g.screen,
      userAgent: userAgent(g.browser, g.device.platform),
      // A sign-in saved by `aspect login`: every screen starts signed in.
      ...(opts.auth ? { storageState: opts.auth } : {}),
      // Firefox in Playwright has no mobile mode: it gets the size and user agent only.
      ...(touch ? { isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : { deviceScaleFactor: 1 }),
    },
  };
}

const projects = mode === "stress"
  ? stressScreens().flatMap((g) => VARIANTS.map((v) => project(g, v.id)))
  : matrix(opts).map((g) => project(g));

export default defineConfig({
  testDir: ".",
  testMatch: mode === "test" ? "first-screen.spec.ts" : "audit.spec.ts",
  outputDir: `${opts.out ?? "aspect-results"}/.playwright`,
  fullyParallel: true,
  workers: "50%",
  timeout: 60_000,
  reporter: [[mode === "test" ? "line" : "dot"]],
  metadata: { options: opts },
  webServer: ownServer
    ? { command: `"${process.execPath}" node_modules/vite/bin/vite.js --port 5190 --strictPort`, cwd: "..", url: "http://localhost:5190/fixture/vault/", reuseExistingServer: true, timeout: 60_000 }
    : undefined,
  projects,
});
