// Draws the toolbar icons and saves them as PNG files in extension/icons.
//   off-*.png  outlined screen on plum  (clean view is off)
//   on-*.png   dark screen on amber     (clean view is on, also the store icon)
// Run with: npm run icons
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "extension", "icons");

const PLUM = "#1f0a17";
const AMBER = "#ffbe3d";

const art = {
  off: `
    <rect width="128" height="128" rx="30" fill="${PLUM}"/>
    <rect x="25" y="38" width="78" height="52" rx="11" fill="none" stroke="${AMBER}" stroke-width="10"/>`,
  on: `
    <rect width="128" height="128" rx="30" fill="${AMBER}"/>
    <rect x="20" y="33" width="88" height="62" rx="13" fill="${PLUM}"/>`,
};

await mkdir(outDir, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });

for (const [state, shapes] of Object.entries(art)) {
  for (const size of [16, 32, 48, 128]) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(
      `<body style="margin:0;background:transparent"><svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 128 128" style="display:block">${shapes}</svg></body>`
    );
    await page.screenshot({ path: path.join(outDir, `${state}-${size}.png`), omitBackground: true });
  }
}

await browser.close();
console.log("Icons written to", outDir);
