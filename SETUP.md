# Setup

Aspect runs on macOS, Windows and Linux. The same commands work in Terminal, PowerShell and cmd.

## What you need

- **Node.js 20.19 or newer**, or 22.12 or newer (Vite 7 needs one of these). Check with `node -v`.
- **Git.**
- About 1 GB of disk space for the three browser engines Playwright downloads.

## macOS

Install Node and Git, either from nodejs.org and git-scm.com or with Homebrew:

```bash
brew install node git
```

Then, in Terminal:

```bash
git clone https://github.com/hockeyiscool19/aspect.git
```

```bash
cd aspect
```

```bash
npm install
```

```bash
npx playwright install webkit chromium firefox
```

```bash
npm run view
```

Open http://localhost:5190. It starts on the bundled fixture page, in Safari, on phones, in both
orientations.

## Windows

Install Node.js LTS and Git, either from nodejs.org and git-scm.com or in PowerShell:

```powershell
winget install OpenJS.NodeJS.LTS
```

```powershell
winget install Git.Git
```

Close and reopen PowerShell so it finds `node` and `git`, then run:

```powershell
git clone https://github.com/hockeyiscool19/aspect.git
cd aspect
npm install
npx playwright install webkit chromium firefox
npm run view
```

Open http://localhost:5190.

Windows notes:

- **"npm.ps1 cannot be loaded because running scripts is disabled":** PowerShell's execution policy is
  blocking npm. Either use `npm.cmd` in place of `npm`, or allow local scripts for your account once:
  `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.
- **Quote selectors with double quotes**, which work in PowerShell and cmd alike:
  `--visible ".hero h1"`. Single quotes don't work in cmd.
- **The firewall may ask about Node** when the viewer starts. Aspect only listens on localhost, so you can
  decline.
- **Safari:** there is no Safari for Windows. Aspect's "Safari" checks use Playwright's WebKit, the engine
  Safari is built on, which runs on Windows. See "What Aspect can't show you" below.

## npm says an install script was skipped

Newer npm versions skip packages' install scripts until you approve them, and may say so about `esbuild`
(Vite's bundler). Aspect works without it. `npm install-scripts approve esbuild` quiets the warning.

## Linux

Same as macOS, but install the browsers with their system libraries:

```bash
npx playwright install --with-deps webkit chromium firefox
```

## Test your own page

Start your site's dev server as usual. Then, from the `aspect` folder, look at it:

```bash
npm run view
```

Paste your page's URL (for example `http://localhost:3000/`) in the box and press Load. Hover a frame for
its corner buttons: the magnifier enlarges it to 2× in place, and the arrows show that device full size
(← and → step through the others).

Or check it from the command line:

```bash
npm run aspect -- test http://localhost:3000/ --kinds phone --orientation both --visible "h1" --inside "button"
```

The `--` hands the rest of the line to Aspect. Screenshots land in `aspect-results/`, one per device,
browser and orientation. `node bin/aspect.mjs test …` does the same without npm.

| Option | What it checks |
|---|---|
| (always) | The page doesn't scroll sideways. |
| `--visible <selector>` | The element sits fully on the first screen, above the browser's bottom bar. |
| `--inside <selector>` | Every matching element, anywhere on the page, fits the screen's width. Strips that scroll sideways on purpose are allowed. |

`npm run aspect -- list` prints every combination with the page size it gets.

To find what breaks rather than check fixed rules, audit it, and open the results in the viewer:

```bash
npm run aspect -- audit http://localhost:3000/ --kinds phone,tablet --orientation both --open
```

`stress` does the same on the hardest screens with longer text, bigger text and right to left. Both write a
report to `aspect-results/` (`report.md` to read, marked screenshots in `shots/`). `--open` uses `open` on
macOS, `start` on Windows and `xdg-open` on Linux.

If your page sends `X-Frame-Options: DENY` or a `frame-ancestors` rule, the viewer can't show it in frames
(the browser refuses). `aspect test` still works, because it opens the page directly.

## What Aspect can't show you

Playwright's WebKit, Chromium and Firefox are close to the real browsers, but not the same. Page sizes marked
"est." come from typical toolbar heights, not a measurement. For the last word, check on the real thing:

| | macOS | Windows |
|---|---|---|
| Safari on iPhone and iPad | Xcode's Simulator (free, from the App Store), or a real iPhone with Safari's Web Inspector over USB | Needs a Mac, a real device, or a cloud device service |
| Chrome on Android | Android Studio's emulator, or a phone over USB at `chrome://inspect` | Same |
| Desktop browsers | Safari, Chrome, Firefox, Edge | Chrome, Firefox, Edge |
| Quick one-size look | Responsive Design Mode in Safari, Chrome or Firefox DevTools | Chrome, Edge or Firefox DevTools |

## Check that it all works

```bash
npm run typecheck
```

```bash
npm run test:self
```

```bash
npm run test:audit
```

`test:self` checks the fixture on every phone, upright and sideways. It starts the viewer's server by itself
if it isn't already running.
