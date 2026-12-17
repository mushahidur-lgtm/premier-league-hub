// @ts-check
// Draws the app icons (public/icons/*.png) from one SVG of our own: a pitch's centre circle and halfway line on the
// site's green. No league or club mark. Run `node scripts/make-icons.mjs` (needs Playwright's Chromium); the PNGs are
// committed, so the build never needs this.
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const GREEN = "#1f5135";
const LINE = "#f3f0e6";

/** @param {{ rounded: boolean }} o `rounded` for the plain icons; the maskable one is full-bleed (the OS crops it). */
const svg = ({ rounded }) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <rect width="512" height="512" ${rounded ? 'rx="112"' : ""} fill="${GREEN}"/>
  <g fill="none" stroke="${LINE}" stroke-width="16" stroke-linecap="round">
    <circle cx="256" cy="256" r="104"/>
    <line x1="256" y1="96" x2="256" y2="416"/>
  </g>
  <circle cx="256" cy="256" r="22" fill="${LINE}"/>
</svg>`;

const jobs = [
  { file: "icon-192.png", size: 192, rounded: true },
  { file: "icon-512.png", size: 512, rounded: true },
  { file: "icon-maskable-512.png", size: 512, rounded: false },
  { file: "apple-touch-icon.png", size: 180, rounded: false }, // iOS rounds the corners itself
];

mkdirSync("public/icons", { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage();
for (const { file, size, rounded } of jobs) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg({ rounded })}`,
  );
  writeFileSync(`public/icons/${file}`, await page.screenshot({ omitBackground: true }));
  console.log("wrote", file);
}
writeFileSync("public/icons/icon.svg", svg({ rounded: true }));
await browser.close();
