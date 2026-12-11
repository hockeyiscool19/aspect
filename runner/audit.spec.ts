import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "@playwright/test";
import { annotateInPage, applyVariantInPage, detectInPage } from "./detect";

// `aspect audit` and `aspect stress`: on one screen (and, for stress, one variant), find the components that
// break, mark them on a full-page screenshot and write what was found. It records; it doesn't fail. The CLI
// gathers every screen's findings into one report.

type Opts = { url: string; visible?: string[]; out: string };
type Meta = { key: string; label: string; variant: string; kind: string; orientation: string; touch: boolean; page: { width: number; height: number }; source: string };

test("audit", async ({ page }, info) => {
  const opts = (info.config.metadata as { options: Opts }).options;
  const meta = info.project.metadata as Meta;
  const name = `${meta.key}${meta.variant === "normal" ? "" : `~${meta.variant}`}`.replace(/[^\w~-]+/g, "_");

  await page.goto(opts.url, { waitUntil: "load" });
  await page.evaluate(() => document.fonts?.ready);
  await page.waitForTimeout(600); // entrance animations
  if (meta.variant !== "normal") {
    await page.evaluate(applyVariantInPage, meta.variant);
    await page.waitForTimeout(250);
  }
  await page.evaluate(() => scrollTo(0, 0));
  const findings = await page.evaluate(detectInPage, { visible: opts.visible ?? [], touch: meta.touch });
  await page.evaluate(annotateInPage, findings);

  for (const dir of ["shots", "raw"]) mkdirSync(path.join(opts.out, dir), { recursive: true });
  await page.screenshot({ path: path.join(opts.out, "shots", `${name}.jpg`), fullPage: true, type: "jpeg", quality: 70, scale: "css" });
  const docHeight = await page.evaluate(() => document.documentElement.scrollHeight);
  writeFileSync(path.join(opts.out, "raw", `${name}.json`), JSON.stringify({ ...meta, shot: `shots/${name}.jpg`, docHeight, findings }));
});
