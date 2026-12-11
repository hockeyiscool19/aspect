---
name: aspect-ui-audit
description: Use when asked to audit, scan or check a web page for layout problems across screen sizes, to find which components break on phones, tablets or particular aspect ratios, to "run the UI tester" or Aspect on a URL, or to report responsive problems to someone with evidence (screenshots, which screens, which component).
---

# Aspect UI audit

`aspect audit` loads a page on every chosen screen (device × browser × orientation, sized to the page area
that browser leaves) and records what breaks: it doesn't pass or fail. It writes a report the viewer shows
beside the live frames. This skill turns that into a short, checked report for the user.

## Steps

1. **Start the viewer** if it isn't running: `npm run view` (port 5190). In the Claude desktop app, open it
   with the preview tools rather than Bash.
2. **Run the audit.** Start broad; narrow only if the user asked:
   ```bash
   npm run aspect -- audit <url> --kinds phone,tablet,computer --browsers safari,chrome --orientation both --open
   ```
   With no URL it audits the bundled fixture. `--open` opens the viewer on the results. A page on
   localhost must already be running.
3. **Read `aspect-results/audit/report.md`.** Each row is one problem in one component, with the screens it
   happens on and a "where" summary (for example "phones upright (360–402 wide)").
4. **Check the top findings yourself before you report them.** Open the marked screenshot (the viewer:
   click a screen chip or a frame's problem count; or the file in `aspect-results/audit/shots/`). Drop
   anything that is the design's intent (see "Judging findings"). Never report a finding you haven't looked
   at.
5. **Report to the user** in this shape:
   - Title line: `Aspect audit of <url>: <n> problems on <m> of <k> screens`.
   - A table, most severe first: Severity · Component · Problem · Where. Use the report's own component and
     "where" text.
   - One or two sentences on the likely cause in the CSS for the top items (one rule usually breaks many
     places).
   - Anything you dropped as intended, in one line.
   - The viewer link the CLI printed.
6. **Show it.** Point the user's view at the viewer: the findings panel sits above the frames; **Enlarge
   these** draws the affected screens at 2×; **Only screens with problems** hides the rest; a frame's
   **Expand** button has a **Live | Audit** switch. In the Claude desktop app, show it in the browser pane.
7. **Offer to fix.** Fix the rule, then re-run the same `aspect audit` command and give the before and after
   counts. A fix is done when its findings are gone and nothing new appeared.

## Judging findings

| Problem | Real when | Usually intended when |
|---|---|---|
| Page scrolls sideways | always (find the "Sticks out" row that causes it) | never |
| Sticks out past the screen edge | a control or text can't be reached or read | a carousel or drawer parked off-screen (the audit skips most of these) |
| Overlaps another control | two tappable things share space | a badge on an icon button |
| Cut off / spills | text or a control loses part of itself | decorative overflow |
| Button label wraps | a short action label breaks mid-phrase | multi-line buttons by design (speech bubbles, cards) |
| Touch target too small | a control under 24 × 24 on a touch screen | an inline link in a paragraph (already exempt) |
| Sticky bar covers too much | over a third of a short screen stays covered | a full-screen modal that is meant to cover |

## What the audit can't see

Only the page as first loaded and scrolled to the top: closed menus, dialogs, hover states and later steps
of a flow aren't checked. It sees boxes, not pixels: colour contrast, canvas and image content, and
animation aren't checked. For those, drive the page with Playwright (see the `playwright-ui-testing`
skill) and audit the state you reach.

## For CI

`--fail-on high|medium|low` exits 1 when any finding is at least that severe. `--out <dir>` changes where
results go; the viewer only shows reports inside `aspect-results/`.
