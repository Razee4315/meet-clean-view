// Takes the pictures used in the README (saved to docs/).
// Run with: npm run shots
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launch, clickToolbarButton, MEET_URL } from "../tests/helpers.mjs";

const docs = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "docs");
await mkdir(docs, { recursive: true });
const shot = (page, name) => page.screenshot({ path: path.join(docs, name) });

const kit = await launch({ viewport: { width: 1280, height: 720 } });
const page = kit.page;

// 1. Meet as it normally looks.
await page.goto(MEET_URL + "?share=slide&cam");
await page.waitForTimeout(600);
await shot(page, "before.png");

// 2. Clean view, controls visible, one tooltip open.
await clickToolbarButton(kit.worker);
await page.waitForTimeout(900);
await page.mouse.move(640, 300);
await page.getByRole("button", { name: "Full screen" }).hover();
await page.waitForTimeout(500);
await shot(page, "clean-view.png");

// 3. Clean view once the controls have faded.
await page.mouse.move(640, 200);
await page.waitForTimeout(3600);
await shot(page, "clean-view-idle.png");

// 4. A toast.
await page.keyboard.press("z");
await page.waitForTimeout(400);
await shot(page, "toast.png");
await page.keyboard.press("z");

// 5. Waiting for a share.
await page.evaluate(() => {
  window.fake.stopShare();
  window.fake.stopCam();
});
await page.waitForTimeout(2600);
await page.mouse.move(660, 240);
await page.waitForTimeout(400);
await shot(page, "waiting.png");

// 6. The popup shown on other tabs.
const popup = await kit.context.newPage();
await popup.setViewportSize({ width: 340, height: 640 });
await popup.goto(`chrome-extension://${kit.extensionId}/popup/popup.html`);
await popup.waitForTimeout(700);
const height = await popup.evaluate(() => document.documentElement.scrollHeight);
await popup.setViewportSize({ width: 340, height });
await shot(popup, "popup.png");

await kit.context.close();
console.log("Screenshots written to", docs);
