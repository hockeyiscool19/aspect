---
name: ui-stress-test
description: Use when asked to stress test a web UI, to check a layout holds up beyond the usual screens (very narrow phones, 400% zoom, larger text settings, translations, right-to-left languages), before shipping a layout change, or when a page passes the normal audit but you want to know where it breaks.
---

# UI stress test

A layout that fits today's content on today's phones can still break on a 280px folded phone, at 400% zoom,
with the larger-text setting on, or in German. `aspect stress` finds where.

## Run it

```bash
npm run aspect -- stress <url> --open
```

It loads the page on six hard screens under four variants (24 runs) and records what breaks, the same way
`aspect audit` does. Results go to `aspect-results/stress/` (report.md, report.json, marked screenshots).

| Screens | Why |
|---|---|
| 280 × 653 | the narrowest phones in use (a folded phone's cover screen) |
| iPhone SE, Safari, upright and sideways | the smallest current iPhone, and the shortest page area sideways |
| 320 × 256 | WCAG 1.4.10 Reflow: a 1280px window zoomed to 400% must still work without sideways scrolling |
| iPad mini, Safari | the narrowest tablet layout |
| 1366 × 632 laptop, Chrome | the most common small laptop |

| Variant | What it does | Stands in for |
|---|---|---|
| as is | nothing | the baseline |
| longer text | every short text 40% longer | translations (German, Finnish, French run 30–40% longer) |
| bigger text | every font size × 1.5 | the larger-text setting, browser text zoom |
| right to left | `dir="rtl"` on the page | Arabic, Hebrew, Persian |

## Read the results

1. Read `aspect-results/stress/report.md`. Its "where" column groups screens by variant, for example
   `bigger text: 280×653, 1366×632`.
2. Compare against the **as is** rows: a problem that appears only under a variant is caused by the
   variant. A problem in **as is** belongs in the normal audit too (run the `aspect-ui-audit` skill).
3. Look at the marked screenshot for each top finding before reporting it, as in the audit skill.
4. Report in the audit skill's shape, with the variant named in "Where".

## Typical causes

| Breaks under | Usually because |
|---|---|
| longer text | fixed widths on buttons or columns; `white-space: nowrap` on labels; rows that never wrap |
| bigger text | heights set in px around text; icons sized in px beside text sized in rem; table columns that can't shrink |
| right to left | `left`/`right`, `margin-left`, `padding-right` instead of `inset-inline-start`, `margin-inline-start`, `padding-inline-end`; icons that point the wrong way |
| 320 × 256 | sticky headers taller than the screen; content that needs a minimum height |
| 280px | `min-width` on cards or inputs; grids with fixed column counts |

## Not covered by the variants

Check these by hand, or by driving the page with Playwright, when they matter:

- **Content extremes:** an empty list, one item, hundreds of items, a very long single word or URL, a
  missing image.
- **Settings:** dark mode (`colorScheme: "dark"` in Playwright), reduced motion, forced colours (Windows
  high contrast).
- **States:** open menus and dialogs, error messages under fields, loading skeletons.
