#!/usr/bin/env node
// aspect: see and test a page on every screen, in every browser.
//
//   aspect view                      open the viewer (http://localhost:5190)
//   aspect test [url] [options]      check the first screen on every device × browser (default: the fixture)
//   aspect list [options]            print the matrix: each device, browser and the page area left
//
// Options (comma-separated lists):
//   --kinds phone,tablet,computer            default: all
//   --browsers safari,chrome,samsung,firefox,edge   default: all
//   --orientation portrait|landscape|both    default: portrait
//   --devices iphone-14,pixel-10             only these device ids (see `aspect list`)
//   --visible <selector>                     must sit fully on the first screen; repeat for more
//   --inside <selector>                      every match, anywhere on the page, fits the screen's width
//   --out <dir>                              screenshots go here (default ./aspect-results)
//   --config <file>                          read these options from JSON (aspect.config.json is read if present)

import { spawn } from "node:child_process";
import { existsSync, readFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [cmd, ...rest] = process.argv.slice(2);

function parse(args) {
  const o = {};
  const list = (v) => v.split(",").map((x) => x.trim()).filter(Boolean);
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const next = () => args[++i];
    if (a === "--kinds") o.kinds = list(next());
    else if (a === "--browsers") o.browsers = list(next());
    else if (a === "--devices") o.devices = list(next());
    else if (a === "--orientation") { const v = next(); o.orientations = v === "both" ? ["portrait", "landscape"] : [v]; }
    else if (a === "--visible") (o.visible ??= []).push(next());
    else if (a === "--inside") (o.inside ??= []).push(next());
    else if (a === "--out") o.out = path.resolve(next());
    else if (a === "--config") o.config = next();
    else if (!a.startsWith("--") && !o.url) o.url = a;
    else { console.error(`Unknown option: ${a}`); process.exit(2); }
  }
  const cfgFile = o.config ?? (existsSync("aspect.config.json") ? "aspect.config.json" : null);
  const cfg = cfgFile ? JSON.parse(readFileSync(cfgFile, "utf8")) : {};
  if (cfg.orientation && !cfg.orientations) cfg.orientations = cfg.orientation === "both" ? ["portrait", "landscape"] : [cfg.orientation];
  delete o.config;
  return { ...cfg, ...o, out: o.out ?? (cfg.out ? path.resolve(cfg.out) : path.resolve("aspect-results")) };
}

// Run a package's JavaScript entry with this same Node, not node_modules/.bin (a shell script on macOS and
// Linux, a .cmd file on Windows), so every command works the same in Terminal, PowerShell and cmd.
function run(script, args, env = {}) {
  const p = spawn(process.execPath, [script, ...args], { cwd: root, stdio: "inherit", env: { ...process.env, ...env } });
  p.on("exit", (code) => process.exit(code ?? 1));
}

const pw = path.join(root, "node_modules", "@playwright", "test", "cli.js");
const vite = path.join(root, "node_modules", "vite", "bin", "vite.js");
const FIXTURE = "http://localhost:5190/fixture/vault/";

if (cmd === "view") {
  run(vite, ["--port", "5190", ...rest]);
} else if (cmd === "test" || cmd === "list") {
  const opts = parse(rest);
  opts.url ??= FIXTURE;
  if (cmd === "test") {
    mkdirSync(opts.out, { recursive: true });
    console.log(`aspect: ${opts.url} → screenshots in ${opts.out}`);
    run(pw, ["test", "-c", "runner/playwright.config.ts"], { ASPECT_OPTIONS: JSON.stringify(opts) });
  } else {
    run(pw, ["test", "-c", "runner/playwright.config.ts", "--list"], { ASPECT_OPTIONS: JSON.stringify(opts) });
  }
} else {
  console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1).filter((l, i, a) => a.slice(0, i + 1).every((x) => x.startsWith("//"))).map((l) => l.replace(/^\/\/ ?/, "")).join("\n"));
  process.exit(cmd ? 2 : 0);
}
