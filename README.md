# Aspect

See and test one web page on every screen, in every browser.

Each browser takes part of the screen for its own bars: the status bar, address bar, tabs, toolbar, home
indicator and taskbar. The page gets what's left. Aspect works out that page area for each device × browser
× orientation, then:

- **draws the page in frames** (the viewer), so you can look at all of them side by side,
- **loads it in a real engine at that size** (the runner), checks the first screen and saves a screenshot,
- **audits it**: finds the components that break on each screen (sticking out, overlapping, cut off,
  squeezed) and shows them, marked, beside the live frames, and
- **stress tests it**: the narrowest screens, 400% zoom, longer text, bigger text and right to left.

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
- **Hover a frame for its corner buttons.** The magnifier enlarges that frame to 2× in place (it stays
  enlarged in the link). The arrows expand it: full screen on a dark canvas at real size, or as large as
  fits. ← and → step through the other frames, and Esc closes.
- **Hover a page size** to see where it came from.

## Host it

```bash
npm run build -- --base /aspect/
```

This writes the viewer and the sample pages to `dist/`, ready for any static host at that path (leave `--base`
out for the root of a site).

The full hosted Aspect is a container (`Dockerfile`, `server/`): the viewer plus a runner with real WebKit,
Chromium and Firefox on Linux. It is live at https://eisensoftware.web.app/aspect/ (Cloud Run service `aspect`,
deployed by `.github/workflows/deploy.yml`). There the viewer also:

- runs an audit on the server (**Audit these screens**), so no install is needed;
- draws pages that refuse to be framed (`X-Frame-Options`, `frame-ancestors`) as screenshots of their first
  screen, taken in the real engines;
- takes measurements: open `/aspect/?measure` on a phone or tablet to send what its browser really leaves for
  the page (see [How much to trust a page size](#how-much-to-trust-a-page-size)).

The runner loads only public http(s) addresses: it refuses loopback, private networks and the cloud metadata
server, for the page and for every request the page makes (`server/guard.ts`). For local and private pages,
run Aspect on your own machine.

```bash
npm run build -- --base /aspect/ && npm run build:server && npm run serve   # http://localhost:8080/aspect/
```

The static viewer alone is also live at https://suikasoftware.com/aspect/. `npm run deploy:suika` builds `main`
and publishes it there (it needs ssh access to the `fde-lite.exe.xyz` VM; see
[scripts/deploy-suika.sh](scripts/deploy-suika.sh)). That copy has no runner, so it can only frame pages that allow
it and audits still run on your machine.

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

## Find what breaks

```bash
npm run aspect -- audit http://localhost:3000/ --kinds phone,tablet --orientation both --open
```

`audit` loads the page on every chosen screen and records each component that breaks:

| Problem | Severity |
|---|---|
| Page scrolls sideways | high |
| Sticks out past the screen edge (a control / anything else) | high / medium |
| Overlaps another control | high |
| Cut off, or content spills out of its box | high / medium |
| Field too narrow to type in | medium |
| Button label wraps | low |
| Touch target under 24 × 24 (touch screens) | low |
| Sticky bar covers over a third of the screen | high |

The same problem in the same component counts once, with every screen it happens on. It writes
`aspect-results/audit/report.md` (for people), `report.json` (for the viewer) and a full-page screenshot per
screen with each problem outlined and numbered. Skips what's hidden on purpose: screen-reader-only text,
skip links parked off-screen, contents of sideways scrollers.

`--open` opens the viewer on the results. The findings panel sits above the frames; each affected frame has
a coloured ring and a problem count that opens its marked screenshot. **Enlarge these** draws a problem's
screens at 2×, **Only screens with problems** hides the rest, and an expanded frame switches between
**Live** and **Audit**. `--fail-on high|medium|low` exits 1 for CI.

Every problem comes with its CSS selector, the computed styles behind it and a suggested fix (in
`report.md`, `report.json` and the viewer), so a person or an agent can go straight to the rule to change.

### Before and after

```bash
npm run aspect -- audit http://localhost:3000/ --out aspect-results/main          # before the change
npm run aspect -- audit http://localhost:3000/ --baseline aspect-results/main     # after
```

`--baseline` marks each problem **new** or **still there** and lists what got **fixed**, in the summary,
`report.md` and the viewer. With `--new-only`, `--fail-on` counts only new problems.

### Signed-in pages

```bash
npm run aspect -- login https://app.example.com/        # sign in once in a real browser window
npm run aspect -- audit https://app.example.com/settings --auth .aspect/auth.json
```

`login` saves the session's cookies and storage to `.aspect/auth.json` (gitignored); `--auth` starts every
screen signed in. The file holds live session tokens: keep it out of git and delete it when done.

### Real WebKit from any machine

```bash
npm run aspect -- audit https://example.com/ --remote https://eisensoftware.web.app/aspect
```

`--remote` runs the audit on a hosted Aspect (Linux, where Playwright's WebKit is the real engine for iPhone
and iPad screens) and saves the report and screenshots here as a local run would, so `--baseline` and
`--open` work the same. Public pages only.

### In pull requests

`action.yml` is a GitHub Action. On `main` it saves the audit as the baseline; on a pull request it compares
with that baseline, comments with what the change newly breaks (selectors and fixes included) and what it
fixed, and fails only on new problems:

```yaml
- uses: hockeyiscool19/aspect@main
  with:
    start: npm run preview -- --port 4173
    url: http://localhost:4173/
    kinds: phone,tablet
    fail-on: medium
```

It needs `permissions: { contents: read, pull-requests: write, actions: read }`. See the top of `action.yml`.

```bash
npm run aspect -- stress http://localhost:3000/ --open
```

`stress` runs the same checks on six hard screens (a 280px phone, iPhone SE both ways, 320 × 256 for
WCAG's 400% zoom, iPad mini, a 1366 laptop) under four variants: as is, text 40% longer (translations), text
at 150% (larger text setting) and right to left. Results go to `aspect-results/stress/`.

To see it work, audit the fixture as it was before its phone fix, then after:

```bash
npm run aspect -- audit http://localhost:5190/fixture/vault-before/ --kinds phone --orientation both --out aspect-results/before --open
npm run aspect -- audit --kinds phone --orientation both --open
```

## How much to trust a page size

Every page size says where it came from:

1. **Measured** on real devices: people open `/aspect/?measure` on their phones, and once at least three
   measurements of a device × browser × orientation agree within 4px, `node scripts/apply-measurements.mjs`
   writes their median to `src/matrix/measured.json`, which wins over everything below, landscape included.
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

[AGENTS.md](AGENTS.md) holds the rules for coding agents; Claude Code also reads [CLAUDE.md](CLAUDE.md).

`aspect mcp` is an MCP server (stdio) with three tools: `aspect_audit`, `aspect_stress` and `aspect_list`.
An audit returns each problem with its selector, computed styles, suggested fix and screenshot path:

```bash
claude mcp add aspect -- node /path/to/aspect/bin/aspect.mjs mcp
```

Three skills in `.claude/skills/`:

- [aspect-ui-audit](.claude/skills/aspect-ui-audit/SKILL.md): run the audit, check its findings, report
  them to the user and show them in the viewer.
- [ui-stress-test](.claude/skills/ui-stress-test/SKILL.md): run and read the stress test.
- [playwright-ui-testing](.claude/skills/playwright-ui-testing/SKILL.md): test and fix responsive UI with
  Aspect and Playwright.

## Layout

- `src/matrix/`: devices, browsers and bar geometry, shared by the viewer and the runner.
- `src/viewer/`: the viewer.
- `runner/`: the Playwright config, the first-screen spec, the audit spec and its detector
  (`detect.ts`), and the stress screens and variants.
- `bin/report.mjs`: gathers each screen's findings into the audit or stress report, with the baseline
  comparison; `bin/fixes.mjs` suggests the CSS fix for each.
- `bin/aspect.mjs`: the CLI; `bin/login.mjs` (`aspect login`), `bin/remote.mjs` (`--remote`), `bin/mcp.mjs`
  (`aspect mcp`), `bin/comment.mjs` (the pull request comment).
- `server/`: the hosted runner (viewer, audit API, screenshots, measurements, the address guard); `Dockerfile`.
- `action.yml`: the GitHub Action.
- `fixture/`: static pages to test against.
- `scripts/snapshot.mjs`: freezes a live page into a fixture.

## License

MIT. See [LICENSE](LICENSE).
