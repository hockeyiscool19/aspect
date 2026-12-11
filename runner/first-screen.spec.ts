import { expect, test } from "@playwright/test";

// The first screen on one device × browser × orientation: no sideways scroll, and every --visible
// selector fully inside the page area the browser leaves (above its toolbars), with a little margin,
// and every --inside selector, anywhere on the page, within the screen's width (unless it sits in a
// strip that scrolls sideways on purpose). Saves a screenshot of the first screen either way.

type Opts = { url: string; visible?: string[]; inside?: string[]; out?: string };
const MARGIN = 8;

test("first screen", async ({ page }, info) => {
  const opts = (info.config.metadata as { options: Opts }).options;
  const meta = info.project.metadata as { device: string; browser: string; orientation: string };
  const vp = page.viewportSize()!;

  await page.goto(opts.url, { waitUntil: "load" });
  await page.waitForTimeout(800); // entrance animations, web fonts

  const file = `${opts.out ?? "aspect-results"}/${[meta.device, meta.browser, meta.orientation].filter(Boolean).join("-")}.png`;
  await page.screenshot({ path: file });
  await info.attach("first screen", { path: file, contentType: "image/png" });

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect.soft(overflow, "the page scrolls sideways").toBeLessThanOrEqual(0);

  for (const sel of opts.inside ?? []) {
    const out = await page.evaluate((sel) => {
      const vw = document.documentElement.clientWidth;
      const scrolls = (el: Element) => {
        for (let p = el.parentElement; p; p = p.parentElement) {
          const o = getComputedStyle(p).overflowX;
          if ((o === "auto" || o === "scroll") && p.scrollWidth > p.clientWidth) return true;
        }
        return false;
      };
      return [...document.querySelectorAll(sel)].flatMap((el) => {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || (r.left >= -0.5 && r.right <= vw + 0.5) || scrolls(el)) return [];
        const name = (el.getAttribute("aria-label") || (el as HTMLElement).innerText || el.tagName).trim().replace(/\s+/g, " ").slice(0, 40);
        return [`"${name}" spans ${Math.round(r.left)}–${Math.round(r.right)} on a ${vw}px screen`];
      });
    }, sel);
    expect.soft(out, `every ${sel} fits across the screen`).toEqual([]);
  }

  for (const sel of opts.visible ?? []) {
    const el = page.locator(sel).first();
    await expect.soft(el, `${sel} is on the page`).toBeVisible();
    const b = await el.boundingBox();
    if (!b) continue;
    expect.soft(b.y, `${sel} starts on the first screen`).toBeGreaterThanOrEqual(0);
    expect.soft(b.y + b.height, `${sel} ends above the browser's toolbar (page area ${vp.height} tall)`).toBeLessThanOrEqual(vp.height - MARGIN);
    expect.soft(b.x >= 0 && b.x + b.width <= vp.width, `${sel} fits across the screen`).toBe(true);
  }
});
