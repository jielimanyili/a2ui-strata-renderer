// Visual audit of the rendered app — my "vision" substitute (this model has no
// image input). Loads the page, renders a sample surface, then reports computed
// styles, geometry, overflow and WCAG contrast ratios as text.
//
//   node scripts/audit.mjs [url]
// Default: http://localhost:3001

import { chromium } from "playwright-core";

const url = process.argv[2] ?? "http://localhost:3001";

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await page.goto(url, { waitUntil: "networkidle" });

// Render the sample surface so we can audit the card too.
await page.getByRole("button", { name: /load a sample/i }).click();
await page.waitForTimeout(500);

const report = await page.evaluate(() => {
  const q = (s) => document.querySelector(s);
  const css = (s, p) => {
    const el = q(s);
    return el ? getComputedStyle(el)[p] : null;
  };
  const rect = (s) => {
    const el = q(s);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
  };
  const text = (s) => q(s)?.textContent?.replace(/\s+/g, " ").trim() ?? null;

  // rgb(r, g, b) / rgba() → relative luminance, then WCAG contrast ratio.
  const parseRgb = (c) => {
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    return m[1].split(",").slice(0, 3).map((n) => Number(n.trim()) / 255);
  };
  const lum = (rgb) => {
    if (!rgb) return 0;
    const f = (v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
  };
  const contrast = (fg, bg) => {
    const a = lum(parseRgb(fg));
    const b = lum(parseRgb(bg));
    const [hi, lo] = a > b ? [a, b] : [b, a];
    return ((hi + 0.05) / (lo + 0.05)).toFixed(2);
  };

  const doc = document.documentElement;
  return {
    viewport: { w: innerWidth, h: innerHeight, pageHeight: doc.scrollHeight },
    horizontalOverflow: doc.scrollWidth - doc.clientWidth,
    body: { background: css("body", "backgroundColor"), font: css("body", "fontFamily") },
    headline: { text: text(".headline"), size: css(".headline", "fontSize"), color: css(".headline", "color"), contrastVsBody: contrast(css(".headline", "color"), css("body", "backgroundColor")) },
    eyebrow: { text: text(".eyebrow"), size: css(".eyebrow", "fontSize"), color: css(".eyebrow", "color") },
    lede: { size: css(".lede", "fontSize"), color: css(".lede", "color"), contrastVsBody: contrast(css(".lede", "color"), css("body", "backgroundColor")) },
    composer: rect(".composer"),
    artboard: rect(".artboard"),
    card: { rect: rect(".strata-card"), padding: css(".strata-card", "padding"), radius: css(".strata-card", "borderRadius"), shadow: css(".strata-card", "boxShadow") },
    cardTitle: { text: text(".strata-card--title"), size: css(".strata-card--title", "fontSize"), weight: css(".strata-card--title", "fontWeight") },
    badges: Array.from(document.querySelectorAll(".strata-badge")).map((b) => ({ text: b.textContent?.trim(), bg: getComputedStyle(b).backgroundColor, fg: getComputedStyle(b).color })),
    buttons: Array.from(document.querySelectorAll(".strata-button")).map((b) => ({ text: b.textContent?.trim(), bg: getComputedStyle(b).backgroundColor, fg: getComputedStyle(b).color, h: Math.round(b.getBoundingClientRect().height) })),
    codePanel: { bg: css(".code", "backgroundColor"), textColor: css(".code pre", "color"), titleColor: css(".code-title", "color") },
    activityTimeline: rect(".timeline"),
    footer: text(".footer"),
  };
});

console.log(JSON.stringify(report, null, 2));
await browser.close();
