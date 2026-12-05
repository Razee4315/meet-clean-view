// Takes the pictures used in the README (saved to docs/).
// Run with: npm run shots
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launch, pressShortcut, meetTabId, otherTabId, openPopup, MEET_URL, OTHER_URL } from "../tests/helpers.mjs";

const docs = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "docs");
await mkdir(docs, { recursive: true });
const shot = (page, name) => page.screenshot({ path: path.join(docs, name) });
const fit = async (popup) => popup.setViewportSize({ width: 328, height: await popup.evaluate(() => Math.ceil(document.querySelector("main:not([hidden])").getBoundingClientRect().height)) });

const kit = await launch({ viewport: { width: 1280, height: 720 } });
const page = kit.page;

// 1. Meet as it normally looks, chat open.
await page.goto(MEET_URL + "?share=slide&cam&chat");
await page.locator("#chat").click();
for (const line of ["Can you see my screen?", "Yes, all good", "Day one looks great"]) {
  await page.keyboard.type(line);
  await page.keyboard.press("Enter");
}
await page.locator("#top").click();
await page.waitForTimeout(500);
await shot(page, "before.png");

// 2. The menu on a Meet tab, clean view on.
const menu = await openPopup(kit.context, kit.extensionId, await meetTabId(kit.worker));
await menu.getByRole("switch", { name: "Clean view", exact: true }).click();
await menu.waitForTimeout(1300);
await fit(menu);
await shot(menu, "menu.png");
await menu.close();

// 3. Clean view with chat beside the screen, controls visible, one tooltip open.
await page.bringToFront();
await page.waitForTimeout(700);
await page.mouse.move(450, 300);
await page.getByRole("button", { name: "Hide chat" }).hover();
await page.waitForTimeout(500);
await shot(page, "clean-view-chat.png");

// 4. Only the screen, controls faded.
await page.keyboard.press("c");
await page.mouse.move(640, 200);
await page.waitForTimeout(4200);
await shot(page, "clean-view.png");

// 5. Screen, chat and call buttons.
await page.keyboard.press("c");
await page.keyboard.press("b");
await page.waitForTimeout(4200);
await shot(page, "clean-view-all.png");
await page.keyboard.press("b");

// 6. Waiting for a share.
await page.evaluate(() => {
  window.fake.closeChat();
  window.fake.stopShare();
  window.fake.stopCam();
});
await page.waitForTimeout(2800);
await shot(page, "waiting.png");

// 7. The menu on another tab while the call is open: share this tab.
const movie = await kit.context.newPage();
await movie.goto(OTHER_URL);
const share = await openPopup(kit.context, kit.extensionId, await otherTabId(kit.worker));
await share.waitForTimeout(600);
await fit(share);
await shot(share, "menu-share.png");
await share.close();

// 8. The menu with no call open.
await page.goto(OTHER_URL);
const help = await openPopup(kit.context, kit.extensionId, await otherTabId(kit.worker));
await help.waitForTimeout(600);
await fit(help);
await shot(help, "menu-help.png");

await kit.context.close();
console.log("Screenshots written to", docs);
