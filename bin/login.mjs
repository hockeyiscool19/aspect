// aspect login: open a real browser on <url>, let the person sign in, then save the session (cookies and
// local storage) to <file> for `aspect audit --auth <file>`. The file holds live session tokens: it stays on
// this machine (.aspect/ is gitignored) and is never sent anywhere by Aspect.

import { chromium } from "@playwright/test";
import { createInterface } from "node:readline/promises";

const [url, file] = process.argv.slice(2);
const browser = await chromium.launch({ headless: false });
const context = await browser.newContext();
const page = await context.newPage();
await page.goto(url);
const rl = createInterface({ input: process.stdin, output: process.stdout });
await rl.question("Sign in in the browser window, then press Enter here to save the session… ");
rl.close();
await context.storageState({ path: file });
await browser.close();
console.log(`Saved to ${file}. Use it with: aspect audit <url> --auth ${file}`);
console.log("It holds live session cookies: keep it out of git and delete it when you're done.");
