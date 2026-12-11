---
name: playwright-ui-testing
description: Use when checking how a web page or component looks and behaves on phones, tablets, laptops or desktops, in Safari, Chrome, Firefox, Edge or Samsung Internet; when a layout breaks on a phone (buttons misplaced or squeezed, controls running off the edge, sideways scrolling, content hidden under the browser's toolbar, a layout that breaks in landscape); or when writing Playwright checks for responsive UI.
---

# Playwright UI testing

## The core idea

A phone's browser never gives the page the whole screen. The status bar, the address bar and the toolbar
take 100–200px, and each browser takes a different amount. Test the **page area** each browser leaves,
across many sizes and both orientations, not one 375 × 812 viewport.

Aspect (this repository) knows those page areas for 32 devices × 5 browsers × 2 orientations. Use it to
look and to check. Use plain Playwright for checks it doesn't have.

## Workflow

1. **Look first.** Start the viewer with `npm run view` (http://localhost:5190), paste the page's URL and
   pick screens and browsers. Expand a frame from its corner button to see it full size. Scroll inside a
   frame to see below the first screen.
2. **Measure, don't eyeball.** To find what breaks without knowing where to look, run
   `npm run aspect -- audit <url> --open` (see the `aspect-ui-audit` skill), and `aspect stress` for
   narrow screens, zoom, long text and right to left (the `ui-stress-test` skill). To check fixed rules,
   run the matrix:
   ```bash
   npm run aspect -- test <url> --kinds phone,tablet --orientation both --visible "<key element>" --inside "button" --inside "a"
   ```
   It checks for sideways scrolling everywhere. `--visible` checks the element sits on the first screen
   above the bottom toolbar, and `--inside` checks every match on the whole page fits the screen's width.
   Screenshots go to `aspect-results/`.
3. **Find the cause in the CSS** (table below) before you change anything. One rule usually breaks many
   places, so fix the rule, not each place.
4. **Fix, then re-run the same matrix**, both orientations, and open a few screenshots: the smallest phone
   (iPhone SE, 375 × 548 in Safari), a big phone, a phone sideways (about 320px tall) and a tablet.
5. **Report what ran**: the command, the pass and fail counts as printed, and what you didn't check (real
   devices, estimated sizes).

## Common causes

| Symptom | Usual cause | Fix |
|---|---|---|
| A field or button group squeezed into a sliver, with buttons floating beside it | `flex: 1` (basis 0) on an item in a wrapping row: the row never wraps, it squeezes | `flex: 1 1 auto` on the growing item, so the row wraps when it runs out of room |
| A button lines up with a field's label, not its input | `align-items: center` on a row of labelled fields and buttons | `align-items: flex-end` for that row |
| A row of icon buttons runs off a card | `flex-wrap: nowrap` on an action row | Let it wrap on narrow widths, or move the extra actions into a menu |
| Tabs wrap onto two lines under their own underline | `flex-wrap: wrap` on a tab list | On phones: `flex-wrap: nowrap; overflow-x: auto` and `flex: none` on each tab |
| The bottom of the first screen hides under Safari's or Chrome's toolbar | `100vh` (the tallest viewport, toolbars hidden) | `100svh` (toolbars showing), with a `min-height` floor |
| Fine upright, broken sideways | Breakpoints that look at width only: a sideways phone is 667–932 wide but only about 320 tall | Add `@media (orientation: landscape) and (max-height: 500px)` |
| Sideways scrolling from one long word | A long name, URL or token with no break points | `overflow-wrap: anywhere` (or `<wbr>` after underscores) |
| A component breaks in a sidebar but not full width | Media queries measure the viewport, not the component's space | Container queries (`container-type: inline-size`, then `@container`) |
| An element cut off at the edge, with no sideways scrolling | `overflow-x: hidden` on the page hides the overflow | `--inside` catches it; fix the element, don't rely on the clip |

## Writing your own Playwright checks

To size a test to a browser's page area, take the page size from `npm run aspect -- list` and set
`viewport` to it (not `screen`). Set `isMobile: true` and `hasTouch: true` for phones and tablets in WebKit
and Chromium. Firefox has no mobile mode.

To find every element that sticks out past the screen edge, skipping strips that scroll on purpose:

```ts
const offenders = await page.evaluate((sel) => {
  const vw = document.documentElement.clientWidth;
  const inScroller = (el: Element) => {
    for (let p = el.parentElement; p; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX;
      if ((o === "auto" || o === "scroll") && p.scrollWidth > p.clientWidth) return true;
    }
    return false;
  };
  return [...document.querySelectorAll(sel)]
    .map((el) => ({ el, r: el.getBoundingClientRect() }))
    .filter(({ el, r }) => r.width && (r.left < -0.5 || r.right > vw + 0.5) && !inScroller(el))
    .map(({ el, r }) => `${(el as HTMLElement).innerText.trim().slice(0, 30)}: ${Math.round(r.left)}–${Math.round(r.right)}`);
}, "button, a, input, select");
expect(offenders).toEqual([]);
```

Other checks worth having:

- **On the first screen:** `boundingBox()`, then `y + height <= viewport.height - 8`.
- **Touch targets:** every button and link is at least 24 × 24px (WCAG 2.2 AA), and 44 is comfortable.
- **Pixel diffs** for a page that shouldn't move: `await expect(page).toHaveScreenshot()`. Commit the
  baselines, and keep fonts and data steady first.

Wait for fonts before measuring (`await page.evaluate(() => document.fonts.ready)`), because text changes
size when they load.

## What it can't tell you

- **Playwright's engines are close to the real browsers, not the same.** WebKit is not Safari, and nothing
  here is Samsung Internet's own build.
- **Sizes marked est. are estimates.** Every landscape size is one.
- **For the last word, use a real device or simulator.** On a Mac that's Xcode's iOS Simulator, or Safari's
  Web Inspector on a real iPhone over USB. On Windows, a real iPhone needs a Mac or a cloud device service.
  Android works on both through Android Studio's emulator, or `chrome://inspect` with a phone over USB.

## Red flags

- **"Fixed" after one screenshot at one size.** Run the matrix.
- **Only 375px wide, or only portrait.** Most phone bugs live at 320px, at 430px and sideways.
- **A passing sideways-scroll check taken to mean nothing overflows.** `overflow-x: hidden` hides it; use
  `--inside`.
- **A fix aimed at one element when a shared rule caused it.** Look for the rule first.
- **Calling an estimated size measured, or WebKit "Safari" without saying so.**
