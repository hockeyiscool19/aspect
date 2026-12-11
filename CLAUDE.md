@AGENTS.md

## Claude Code notes

- For any task that checks or fixes how a page looks on phones, tablets or desktops, use the project skills:
  `aspect-ui-audit` to find and report what breaks, `ui-stress-test` for the hard cases, and
  `playwright-ui-testing` to write checks and fix the CSS. To have them in every project, copy their folders
  from `.claude/skills/` to `~/.claude/skills/`.
- To show the user the viewer, start it with `npm run view` (port 5190) and open it in the browser pane.
  For pages you change, re-run `npm run aspect -- test <url> …` rather than judging from one screenshot.
- When you report a test run, quote the pass and fail counts as Playwright printed them.
