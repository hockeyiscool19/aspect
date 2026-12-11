import { defineConfig } from "@playwright/test";
import { browserById, engineFor, matrix, userAgent, type Filter } from "../src/matrix";

// Built by `aspect test`: one Playwright project per device × browser × orientation, each sized to
// the page area that browser leaves on that screen. Options arrive as JSON in ASPECT_OPTIONS.

export type Options = Filter & { url: string; visible?: string[]; inside?: string[]; out?: string };
const FIXTURE = "http://localhost:5190/fixture/vault/";
const opts: Options = JSON.parse(process.env.ASPECT_OPTIONS ?? JSON.stringify({ url: FIXTURE }));
// A page on Aspect's own server (the fixture) starts that server if it isn't running yet.
const ownServer = /^http:\/\/(localhost|127\.0\.0\.1):5190\//.test(opts.url);

export default defineConfig({
  testDir: ".",
  testMatch: "first-screen.spec.ts",
  outputDir: `${opts.out ?? "aspect-results"}/.playwright`,
  fullyParallel: true,
  workers: "50%",
  reporter: [["line"]],
  metadata: { options: opts },
  webServer: ownServer
    ? { command: `"${process.execPath}" node_modules/vite/bin/vite.js --port 5190 --strictPort`, cwd: "..", url: "http://localhost:5190/fixture/vault/", reuseExistingServer: true, timeout: 60_000 }
    : undefined,
  projects: matrix(opts).map((g) => {
    const engine = engineFor(g.browser, g.device.platform);
    const mobile = g.device.kind !== "computer";
    return {
      // Computers aren't rotated, so their names carry no orientation.
      name: [g.device.name, browserById(g.browser).name, mobile ? g.orientation : "", `page ${g.page.width}×${g.page.height}${g.source.startsWith("estimate") ? " (est.)" : ""}`].filter(Boolean).join(" · "),
      metadata: { device: g.device.id, browser: g.browser, orientation: mobile ? g.orientation : "", source: g.source, page: g.page },
      use: {
        browserName: engine,
        viewport: g.page,
        screen: g.screen,
        userAgent: userAgent(g.browser, g.device.platform),
        // Firefox in Playwright has no mobile mode: it gets the size and user agent only.
        ...(mobile && engine !== "firefox" ? { isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : { deviceScaleFactor: mobile ? 1 : 1 }),
      },
    };
  }),
});
