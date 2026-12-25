// Draws the still pictures the website needs from its own film (site/js/film.js):
//   assets/day.webp, assets/night.webp   shown where the film can't run
//   assets/share.jpg                     the preview when somebody shares a link to the site
// Run with: npm run site:pictures
import { chromium } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const site = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "site");
const TYPES = { ".js": "text/javascript", ".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2" };

const CARD = `<!doctype html><style>
  @font-face { font-family: B; src: url(assets/bricolage.woff2); font-weight: 200 800; }
  body { margin: 0; background: #0a0a0b; }
  canvas { position: absolute; left: 0; top: 0; }
  .card { position: absolute; inset: 0 auto auto 0; width: 1200px; height: 630px; color: #f5f5f6; font-family: B; background: linear-gradient(96deg, rgba(9, 11, 28, 0.85), rgba(9, 11, 28, 0.2) 58%, transparent 72%); visibility: hidden; }
  .card b { position: absolute; left: 64px; bottom: 96px; font-size: 104px; font-weight: 650; letter-spacing: -0.045em; line-height: 0.96; }
  .card p { position: absolute; left: 68px; bottom: 44px; margin: 0; font-size: 29px; font-weight: 540; letter-spacing: -0.015em; }
  .card span { position: absolute; left: 64px; top: 52px; display: flex; align-items: center; gap: 15px; font-size: 32px; font-weight: 640; letter-spacing: -0.025em; }
  .card img { width: 46px; border-radius: 12px; }
</style>
<canvas></canvas>
<div class="card"><span><img src="assets/icon.png">Clean View for Google Meet</span><b>Lights down,<br>screen up.</b><p>One key hides Meet's bars, faces and buttons.</p></div>
<script src="js/film.js"></script>`;

const browser = await chromium.launch({ channel: process.env.CHANNEL });
const page = await browser.newPage({ viewport: { width: 1536, height: 864 } });
await page.route("http://site.test/**", async (route) => {
  const name = new URL(route.request().url()).pathname;
  if (name === "/") return route.fulfill({ contentType: "text/html", body: CARD });
  route.fulfill({ contentType: TYPES[path.extname(name)], body: await readFile(path.join(site, name)) });
});
await page.goto("http://site.test/");
if (!(await page.evaluate(() => Film.ready))) throw new Error("This browser can't draw the film (no WebGL 2).");
await page.evaluate(() => Film.show(document.querySelector("canvas")));

const draw = (night, width, height) =>
  page.evaluate(
    ([n, w, h]) => {
      const canvas = document.querySelector("canvas");
      Object.assign(canvas.style, { width: w + "px", height: h + "px" });
      Film.night = n;
      Film.still();
      return canvas.toDataURL("image/webp", 0.86).split(",")[1];
    },
    [night, width, height]
  );

for (const [name, night] of [["day", 0], ["night", 1]]) {
  await writeFile(path.join(site, "assets", `${name}.webp`), Buffer.from(await draw(night, 1152, 648), "base64"));
}
await page.setViewportSize({ width: 1200, height: 630 });
await draw(1, 1700, 740);
await page.evaluate(() => {
  // Moved over, so the moon has the right side and the words have the left.
  Object.assign(document.querySelector("canvas").style, { left: "-420px", top: "-36px" });
  document.querySelector(".card").style.visibility = "visible";
  return document.fonts.ready;
});
await page.screenshot({ path: path.join(site, "assets", "share.jpg"), type: "jpeg", quality: 86 });
await browser.close();
console.log("site/assets: day.webp, night.webp, share.jpg");
