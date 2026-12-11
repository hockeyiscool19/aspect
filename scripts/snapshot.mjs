#!/usr/bin/env node
// Freeze a live page into a static fixture: its rendered markup and every stylesheet rule the browser
// loaded, with scripts, dialogs, iframes and comments removed.
//
//   node scripts/snapshot.mjs <url> <out-dir> [--root <selector>] [--width 1440] [--height 1000]
//
// Writes <out-dir>/index.html and <out-dir>/styles.css. Before you commit a snapshot, replace real names,
// emails, IDs and links with sample data (see fixture/README.md): the snapshot copies whatever the page showed.

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args.splice(i, 2)[1] : fallback;
};
const root = flag("root", "body");
const width = Number(flag("width", 1440));
const height = Number(flag("height", 1000));
const [url, out] = args;
if (!url || !out) {
  console.error("Usage: node scripts/snapshot.mjs <url> <out-dir> [--root <selector>] [--width 1440] [--height 1000]");
  process.exit(2);
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width, height } });
await page.goto(url, { waitUntil: "networkidle" });
await page.waitForTimeout(1000);

const snap = await page.evaluate((sel) => {
  const node = document.querySelector(sel);
  if (!node) throw new Error(`No element matches ${sel}`);
  const copy = node.cloneNode(true);
  copy.querySelectorAll("script, noscript, dialog, [role=dialog], iframe").forEach((n) => n.remove());
  const walk = document.createTreeWalker(copy, NodeFilter.SHOW_COMMENT);
  const dead = [];
  while (walk.nextNode()) dead.push(walk.currentNode);
  dead.forEach((n) => n.remove());
  const css = [];
  for (const sheet of document.styleSheets) {
    try {
      for (const r of sheet.cssRules) if (!(r instanceof CSSFontFaceRule)) css.push(r.cssText);
    } catch {
      // A cross-origin stylesheet (a font service, say) can't be read; link it again in index.html if needed.
    }
  }
  return { html: sel === "body" ? copy.innerHTML : copy.outerHTML, css: css.join("\n"), title: document.title, lang: document.documentElement.lang || "en" };
}, root);
await browser.close();

mkdirSync(out, { recursive: true });
writeFileSync(path.join(out, "styles.css"), `/* Frozen from ${new URL(url).pathname} by scripts/snapshot.mjs. */\n${snap.css}\n`);
writeFileSync(
  path.join(out, "index.html"),
  `<!DOCTYPE html>
<html lang="${snap.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${snap.title.replace(/</g, "&lt;")} · fixture</title>
<link rel="stylesheet" href="styles.css">
</head>
<body>
${snap.html}
</body>
</html>
`,
);
console.log(`Wrote ${out}/index.html (${snap.html.length} chars) and styles.css (${snap.css.length} chars). Web fonts were left out: link them in index.html.`);
