# Aspect

See and test one web page on every screen, in every browser.

Each browser takes part of the screen for its own bars: the status bar, address bar, tabs, toolbar, home
indicator and taskbar. The page gets what's left. Aspect works out that page area for each device × browser
× orientation, then:

- **draws the page in frames** (the viewer), so you can look at all of them side by side, and
- **loads it in a real engine at that size** (the runner), checks the first screen and saves a screenshot.

It covers:

- **Devices (32):** 8 iPhones, 7 Android phones, 7 tablets (iPad, Galaxy Tab, Z Fold open), 4 Macs and
  4 Windows sizes.
- **Browsers:** Safari, Chrome, Samsung Internet, Firefox and Edge. A browser appears only on platforms it
  runs on.
- **Orientations:** portrait, landscape or both. Computers are landscape screens and aren't rotated.

## Start

Setup for macOS, Windows and Linux is in **[SETUP.md](SETUP.md)**. In short:

```bash
npm install
npx playwright install webkit chromium firefox
npm run view
```

Then open http://localhost:5190. It opens on the bundled fixture, a static copy of a busy web app screen
(see [fixture/](fixture/README.md)), in Safari on phones, upright and sideways. Paste any URL to load your
own page.

In the viewer:

- **Browsers, Screens, Orientation and Zoom** pick what to show. The settings live in the URL hash, so you
  can share a view.
- **Hover a frame and click the square in its corner** to expand it: full screen on a dark canvas at real
  size, or as large as fits. ← and → step through the other frames, and Esc closes.
- **Hover a page size** to see where it came from.

## Check from the command line

```bash
npm run aspect -- test http://localhost:3000/ --kinds phone --orientation both --visible "h1" --inside "button"
```

| Option | Meaning |
|---|---|
| `--kinds phone,tablet,computer` | which screens (default: all) |
| `--browsers safari,chrome,samsung,firefox,edge` | which browsers (default: all) |
| `--devices iphone-14,pixel-10` | only these device ids (see `npm run aspect -- list`) |
| `--orientation portrait\|landscape\|both` | default portrait |
| `--visible <selector>` | must sit fully on the first screen, above the browser's bottom bar; repeat for more |
| `--inside <selector>` | every match, anywhere on the page, must fit the screen's width; repeat for more |
| `--out <dir>` | where screenshots go (default `./aspect-results`) |
| `--config <file>` | the same options as JSON; `aspect.config.json` is read if present |

Every run also checks that the page doesn't scroll sideways. With no URL, `test` checks the fixture, and
starts the viewer's server itself if needed.

## How much to trust a page size

Every page size says where it came from:

1. **Measured** on a real device.
2. **Profile:** from a Playwright device profile.
3. **est.:** worked out from typical bar heights in `src/matrix/geometry.ts`. All landscape sizes, Samsung
   Internet, Firefox, Edge and every computer are estimates.

About the engines:

- Every iPhone and iPad browser runs WebKit, so Chrome, Firefox and Edge on iOS render a page the same as
  Safari; only their bars differ.
- Samsung Internet and Edge use Chromium.
- Playwright's Firefox has no mobile mode, so on phones it gets the size and user agent only.

For the last word, check on the real thing; SETUP.md lists how on Mac and Windows.

## For agents

[AGENTS.md](AGENTS.md) holds the rules for coding agents; Claude Code also reads [CLAUDE.md](CLAUDE.md). The
skill in [.claude/skills/playwright-ui-testing](.claude/skills/playwright-ui-testing/SKILL.md) teaches an
agent to test and fix responsive UI with Aspect and Playwright.

## Layout

- `src/matrix/`: devices, browsers and bar geometry, shared by the viewer and the runner.
- `src/viewer/`: the viewer.
- `runner/`: the Playwright config and the first-screen spec.
- `bin/aspect.mjs`: the CLI.
- `fixture/`: static pages to test against.
- `scripts/snapshot.mjs`: freezes a live page into a fixture.
