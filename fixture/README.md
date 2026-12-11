# Fixtures

Static pages to test Aspect against, and to practise on. The viewer serves this folder at
`http://localhost:5190/fixture/`, and opens on `fixture/vault/` by default.

## vault/

A secrets-vault web app's main screen: a project tree, a folder of secrets and variables grouped by
service, tabs, toolbars, and a ledger table that folds into cards on narrow screens. Its layout is busy, with
many buttons in wrapping rows, which is exactly where phone layouts break. That makes it a good page for
learning and checking responsive fixes.

- **Frozen, not live.** It's the page's rendered markup and every stylesheet rule the browser had, captured
  with `scripts/snapshot.mjs`. There are no scripts, no API calls and no sign-in, and buttons do nothing.
- **Sample data only.** Project names, secret names, people and links are made up. No values exist anywhere
  (the page only ever shows `••••••`).
- **Fonts:** Cinzel and Jost from Google Fonts. Without a network connection the page falls back to system
  fonts, so the layout still holds but looks plainer.

Check it:

```bash
npm run test:self
```

or with more checks:

```bash
node bin/aspect.mjs test --kinds phone,tablet --orientation both --visible h1 --inside button
```

## vault-before/

The same page without the five CSS rules that fixed it for phones. On upright phones its action buttons run
off the left edge, two toolbar buttons sit on top of each other and the page scrolls sideways. Use it to see
the audit find real problems, and to check a detector change still finds them:

```bash
node bin/aspect.mjs audit http://localhost:5190/fixture/vault-before/ --kinds phone --orientation both --out aspect-results/before --open
```

## Adding a fixture

1. Freeze the page: `node scripts/snapshot.mjs <url> fixture/<name> --root main`. `--root` picks the part
   of the page to keep; the default is `body`.
2. Replace every real name, email, ID, token and link with sample data. Set links to `#`.
3. If the page uses web fonts, link them in `index.html`. The snapshot leaves `@font-face` rules out, because
   their files live on the original server.
4. Open `http://localhost:5190/fixture/<name>/` and compare it with the original at phone and desktop sizes.

Keep fixtures static: no `<script>`, no requests except fonts, nothing private.
