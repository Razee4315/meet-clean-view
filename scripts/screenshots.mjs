// Takes the pictures used in the README and saves them, framed, in docs/readme.
// Each one is a real screenshot of the extension running in Chromium against the
// stand-in Meet page from tests/, given rounded corners and a soft shadow.
// Run with: npm run shots
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launch, pressShortcut, meetTabId, otherTabId, openPopup, MEET_URL, OTHER_URL } from "../tests/helpers.mjs";

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "docs", "readme");
await mkdir(out, { recursive: true });

const kit = await launch({ viewport: { width: 1280, height: 720 }, scale: 2 });
const page = kit.page;
const darkroom = await kit.context.newPage(); // a blank page whose canvas does the framing

// Rounded corners, a hairline edge and a soft shadow on a transparent
// background, so one file sits well on GitHub's light and dark pages.
// width: the finished file's width in pixels (twice the size it is shown at).
async function save(shotPage, name, width) {
  const png = (await shotPage.screenshot()).toString("base64");
  const webp = await darkroom.evaluate(
    async ([data, fullWidth]) => {
      const image = new Image();
      image.src = "data:image/png;base64," + data;
      await image.decode();
      const side = Math.round(fullWidth * 0.022);
      const top = Math.round(fullWidth * 0.012);
      const bottom = Math.round(fullWidth * 0.036);
      const w = fullWidth - 2 * side;
      const h = Math.round((image.height / image.width) * w);
      const radius = Math.round(Math.max(14, w * 0.014));
      const canvas = Object.assign(document.createElement("canvas"), { width: fullWidth, height: h + top + bottom });
      const g = canvas.getContext("2d");
      g.imageSmoothingQuality = "high";
      const shape = () => {
        g.beginPath();
        g.roundRect(side, top, w, h, radius);
      };
      g.save();
      g.shadowColor = "rgba(0, 0, 0, 0.3)";
      g.shadowBlur = bottom * 0.9;
      g.shadowOffsetY = bottom * 0.3;
      shape();
      g.fill();
      g.restore();
      g.save();
      shape();
      g.clip();
      g.drawImage(image, side, top, w, h);
      g.restore();
      g.lineWidth = 2;
      g.strokeStyle = "rgba(140, 140, 150, 0.45)";
      g.beginPath();
      g.roundRect(side + 1, top + 1, w - 2, h - 2, radius - 1);
      g.stroke();
      return canvas.toDataURL("image/webp", 0.9).split(",")[1];
    },
    [png, width]
  );
  await writeFile(path.join(out, name + ".webp"), Buffer.from(webp, "base64"));
}

const fit = async (popup) =>
  popup.setViewportSize({ width: 328, height: await popup.evaluate(() => Math.ceil(document.querySelector("main:not([hidden])").getBoundingClientRect().height)) });

// 1. Meet as it normally looks, chat open.
await page.goto(MEET_URL + "?share=film&cam&chat");
await page.locator("#chat").click();
await page.keyboard.type("Can you see my screen?");
await page.keyboard.press("Enter");
await page.evaluate(() => window.fake.say("Zoe", "Yes, all good"));
await page.keyboard.type("Starting it now");
await page.keyboard.press("Enter");
await page.locator("#top").click();
await page.waitForTimeout(800);
await save(page, "before", 1760);

// 2. The menu on a Meet tab, clean view on.
const menu = await openPopup(kit.context, kit.extensionId, await meetTabId(kit.worker));
await menu.getByRole("switch", { name: "Clean view", exact: true }).click();
await menu.waitForTimeout(1300);
await fit(menu);
await save(menu, "menu", 720);
await menu.close();

// 3. Clean view with chat beside the screen, controls visible, one tooltip open.
await page.bringToFront();
await page.waitForTimeout(3600); // let the first-time tip at the top fade
await page.mouse.move(450, 300);
await page.getByRole("button", { name: "Hide chat" }).hover();
await page.waitForTimeout(500);
await save(page, "clean-view-chat", 1760);

// 4. Only the screen, controls faded.
await page.keyboard.press("c");
await page.mouse.move(640, 200);
await page.waitForTimeout(4200);
await save(page, "clean-view", 1760);

// 5. Screen, chat, people and call buttons.
await page.keyboard.press("c");
await page.keyboard.press("v");
await page.keyboard.press("b");
await page.waitForTimeout(4200);
await save(page, "clean-view-all", 1760);
await page.keyboard.press("b");
await page.keyboard.press("v");

// 6. Waiting for a share.
await page.evaluate(() => {
  window.fake.closeChat();
  window.fake.stopShare();
  window.fake.stopCam();
});
await page.waitForTimeout(2800);
await save(page, "waiting", 1760);

// 7. The menu on another tab while the call is open: share this tab.
const movie = await kit.context.newPage();
await movie.goto(OTHER_URL);
const share = await openPopup(kit.context, kit.extensionId, await otherTabId(kit.worker));
await share.waitForTimeout(600);
await fit(share);
await save(share, "menu-share", 720);
await share.close();

await kit.context.close();
// The website's guides use two of them.
for (const name of ["clean-view", "menu-share"]) await copyFile(path.join(out, name + ".webp"), path.resolve(out, "..", "..", "site", "assets", name + ".webp"));

console.log("Pictures written to", out);
