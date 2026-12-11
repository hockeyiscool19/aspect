@AGENTS.md

## Claude Code notes

- For any task that checks or fixes how a page looks on phones, tablets or desktops, use the project skill
  `.claude/skills/playwright-ui-testing`. To have it in every project, copy that folder to
  `~/.claude/skills/`.
- To show the user the viewer, start it with `npm run view` (port 5190) and open it in the browser pane.
  For pages you change, re-run `npm run aspect -- test <url> …` rather than judging from one screenshot.
- When you report a test run, quote the pass and fail counts as Playwright printed them.
