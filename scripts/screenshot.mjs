// Headless screenshot of the rendered app, using system Chrome (no browser
// download). Usage:
//   node scripts/screenshot.mjs [url] [out] [viewportWidth]
// Defaults: http://localhost:3001 → shots/screenshot.png @ 1280px.

import { chromium } from "playwright-core";

const url = process.argv[2] ?? "http://localhost:3001";
const out = process.argv[3] ?? "shots/screenshot.png";
const width = Number(process.argv[4] ?? 1280);

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width, height: 900 } });
await page.goto(url, { waitUntil: "networkidle" });
await page.waitForTimeout(600); // let entrance animations settle
await page.screenshot({ path: out, fullPage: true });
await browser.close();
console.log(`screenshot → ${out}`);
