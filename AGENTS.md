# Agent guide: Aspect

Instructions for coding agents (Codex, Claude Code and others) working in this repository. People should
start with `README.md` and `SETUP.md`.

Aspect shows one web page on every screen, in every browser, and checks it there. Each browser takes part of
the screen for its own bars (status bar, address bar, tabs, toolbar, home indicator, taskbar), and the page
gets what's left. Aspect works out that page area for each device × browser × orientation. The viewer then
draws the page in frames, and the runner loads it in a real engine at that size.

## Layout

| Path | What |
|---|---|
| `src/matrix/` | Devices, browsers and the geometry of their bars: the one source both the viewer and the runner read |
| `src/viewer/` | The React and antd viewer (frames, controls, the full-screen expanded view) |
| `runner/` | The Playwright config (one project per combination) and the first-screen spec |
| `bin/aspect.mjs` | The CLI: `view`, `test`, `list` |
| `fixture/` | Static pages to test against, served at `/fixture/` by the viewer's dev server (`vite.config.ts`) |
| `scripts/snapshot.mjs` | Freezes a live page into a static fixture |
| `.claude/skills/playwright-ui-testing/` | How to test and fix responsive UI with Aspect and Playwright. Read it before any UI testing task |

## Commands

```bash
npm install
npx playwright install webkit chromium firefox
npm run view        # viewer at http://localhost:5190
npm run typecheck
npm run test:self   # the fixture on every phone, both orientations
npm run aspect -- test <url> [--kinds …] [--browsers …] [--orientation both] [--visible <sel>] [--inside <sel>]
```

## Rules

1. **Mac, Windows and Linux alike.** Start tools as `process.execPath` plus a package's JavaScript entry
   (`node_modules/vite/bin/vite.js`, `node_modules/@playwright/test/cli.js`), never through
   `node_modules/.bin` or a shell script. Build paths with `path.join`. npm scripts use only `node`, `vite`
   and other npm-provided commands, never `rm`, `cp`, `&&` chains that assume a POSIX shell, or env-var
   prefixes like `FOO=1 cmd`.
2. **One matrix.** Devices, browsers and bar heights live in `src/matrix/` only. The viewer and the runner
   both read it, so a change shows up in both.
3. **Say where every number came from.** Each page size has a source: measured on a device, a Playwright
   device profile, or an estimate from typical bar heights. Estimates stay marked "est." in the viewer and
   "(est.)" in test names. Never present an estimate as measured.
4. **Fixtures are static and fake.** HTML and CSS only: no `<script>`, no requests except web fonts, and
   sample data only, with no real names, emails, IDs, tokens or URLs. See `fixture/README.md`.
5. **Browser chrome is drawn generically.** Bars are grey shapes. No browser or OS logos or brand marks.
6. **Check before you say it works.** Run `npm run typecheck` and `npm run test:self`, and look at the
   viewer for anything visual. Report the pass and fail counts as printed.

## Style

Plain, short UI text. Commit subjects are imperative sentences stating the outcome ("Add an expand button to
every frame").
