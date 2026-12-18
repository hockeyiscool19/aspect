import { chromium, firefox, webkit, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { browserById, comboKey, engineFor, userAgent, type Geometry } from "../src/matrix";
import { annotateInPage, applyVariantInPage, detectInPage, type Finding } from "../runner/detect";
import { publicHost } from "./guard";

// The hosted runner's browsers: one of each engine, started on first use and kept warm. Each screen gets its
// own context (sized, user agent, touch), the same way runner/playwright.config.ts sets up a project, and
// every request the page makes is checked by the guard first.

type Engine = "webkit" | "chromium" | "firefox";
const launchers = { webkit, chromium, firefox };
const running = new Map<Engine, Promise<Browser>>();

function browser(engine: Engine) {
  let b = running.get(engine);
  if (!b) {
    b = launchers[engine].launch({ args: engine === "chromium" ? ["--disable-dev-shm-usage"] : [] });
    b.then((x) => x.on("disconnected", () => running.delete(engine)), () => running.delete(engine));
    running.set(engine, b);
  }
  return b;
}

async function contextFor(g: Geometry): Promise<BrowserContext> {
  const engine = engineFor(g.browser, g.device.platform);
  const mobile = g.device.kind !== "computer";
  const touch = mobile && engine !== "firefox";
  const ctx = await (await browser(engine)).newContext({
    viewport: g.page,
    screen: g.screen,
    userAgent: userAgent(g.browser, g.device.platform),
    ...(touch ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { deviceScaleFactor: 1 }),
    serviceWorkers: "block",
    acceptDownloads: false,
  });
  // Every request, not just the page: an image or script on a private address is refused too.
  await ctx.route("**/*", async (route) => {
    const u = new URL(route.request().url());
    if (u.protocol === "data:" || u.protocol === "blob:") return route.continue();
    if ((u.protocol === "http:" || u.protocol === "https:") && (await publicHost(u.hostname))) return route.continue();
    return route.abort("blockedbyclient");
  });
  return ctx;
}

/** Reject after `ms`, so one hung engine can't hold a run (and its slot) forever. */
function limit<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let t: NodeJS.Timeout;
  return Promise.race([p, new Promise<T>((_, no) => { t = setTimeout(() => no(new Error(`${what} took longer than ${ms / 1000}s`)), ms); })]).finally(() => clearTimeout(t));
}

async function load(page: Page, url: string) {
  await page.goto(url, { waitUntil: "load", timeout: 30_000 });
  // The page may have redirected somewhere private before any subresource was checked.
  if (!(await publicHost(new URL(page.url()).hostname))) throw new Error("The page redirected to an address that isn't public.");
  await page.evaluate(() => document.fonts?.ready).catch(() => {});
  await page.waitForTimeout(600);
}

export type ScreenResult = {
  key: string; label: string; variant: string; kind: string; orientation: string; touch: boolean;
  page: { width: number; height: number }; source: string; name: string; shot: Buffer; docHeight: number; findings: Finding[]; error?: string;
};

/** Audit one screen (and variant): the same steps as runner/audit.spec.ts. */
export async function auditScreen(g: Geometry, variant: string, url: string, visible: string[]): Promise<ScreenResult> {
  const mobile = g.device.kind !== "computer";
  const touch = mobile && engineFor(g.browser, g.device.platform) !== "firefox";
  const key = comboKey(g);
  const label = [g.device.name, browserById(g.browser).name, mobile ? g.orientation : ""].filter(Boolean).join(" · ");
  const name = `${key}${variant === "normal" ? "" : `~${variant}`}`.replace(/[^\w~-]+/g, "_");
  const base = { key, label, variant, kind: g.device.kind, orientation: mobile ? g.orientation : "", touch, page: g.page, source: g.source, name };
  let ctx: BrowserContext | undefined;
  const run = async () => {
    ctx = await contextFor(g);
    const page = await ctx.newPage();
    await load(page, url);
    if (variant !== "normal") {
      await page.evaluate(applyVariantInPage, variant);
      await page.waitForTimeout(250);
    }
    await page.evaluate(() => scrollTo(0, 0));
    const findings = await page.evaluate(detectInPage, { visible, touch });
    await page.evaluate(annotateInPage, findings);
    const docHeight = await page.evaluate(() => document.documentElement.scrollHeight);
    // Full page, capped so a very long page can't take all the memory.
    const shot = await page.screenshot({ fullPage: docHeight <= 12_000, type: "jpeg", quality: 65, scale: "css", timeout: 30_000 });
    return { ...base, shot, docHeight, findings };
  };
  try {
    return await limit(run(), 90_000, "This screen");
  } catch (e) {
    return { ...base, shot: Buffer.alloc(0), docHeight: 0, findings: [], error: (e as Error).message.split("\n")[0] };
  } finally {
    await ctx?.close().catch(() => {});
  }
}

/** The first screen of one frame, for pages that refuse to be framed. */
export async function firstScreen(g: Geometry, url: string): Promise<Buffer> {
  let ctx: BrowserContext | undefined;
  try {
    return await limit((async () => {
      ctx = await contextFor(g);
      const page = await ctx.newPage();
      await load(page, url);
      await page.evaluate(() => scrollTo(0, 0));
      return await page.screenshot({ type: "jpeg", quality: 70, scale: "css", timeout: 20_000 });
    })(), 45_000, "The screenshot");
  } finally {
    await ctx?.close().catch(() => {});
  }
}

/** Run tasks with at most `n` at a time, in order of results. */
export async function pool<T, R>(items: T[], n: number, fn: (x: T, i: number) => Promise<R>, each?: (r: R, done: number) => void): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0, done = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
      each?.(out[i], ++done);
    }
  }));
  return out;
}
