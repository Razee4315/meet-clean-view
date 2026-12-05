// End-to-end tests: the real extension, loaded in Chromium, against a fake Meet page.
import { test as base, expect } from "@playwright/test";
import { launch, clickToolbarButton, toolbarTitle, view, MEET_URL, OTHER_URL } from "./helpers.mjs";

const TITLE_ON = "Clean View is on. Click to bring Meet back.";
const TITLE_OFF = "Clean View: show only the shared screen (Alt+Shift+H)";

const test = base.extend({
  browserKit: async ({}, use) => {
    const kit = await launch();
    await use(kit);
    await kit.context.close();
  },
  worker: async ({ browserKit }, use) => use(browserKit.worker),
  extensionId: async ({ browserKit }, use) => use(browserKit.extensionId),
  // A Meet tab with a shared screen and one camera tile.
  meet: async ({ browserKit }, use) => {
    const page = browserKit.page;
    await page.goto(MEET_URL + "?share&cam");
    await use(page);
  },
});

const fake = (page, method, ...args) => page.evaluate(([m, a]) => window.fake[m](...a), [method, args]);
const streamId = (page) => view(page).then((v) => v.streamId);
const isOn = (page) => view(page).then((v) => v.on);

test.describe("turning clean view on and off", () => {
  test("the toolbar button covers Meet with the shared screen", async ({ meet, worker }) => {
    const result = await clickToolbarButton(worker);
    expect(result).toEqual({ meet: true, on: true });

    const shareId = await fake(meet, "id", "share");
    await expect.poll(() => streamId(meet)).toBe(shareId);
    await expect.poll(() => view(meet).then((v) => v.playing)).toBe(true);

    const v = await view(meet);
    expect(v.hosts).toBe(1);
    expect(v.waiting).toBe(false);
    expect(v.display).toBe("block"); // despite the page's own "html > div { display: none }"
    expect(v.opacity).toBe("1");
    expect(v.width).toBe(1280);
    expect(v.height).toBe(720);
    expect(v.objectFit).toBe("contain");
    expect(await toolbarTitle(worker)).toBe(TITLE_ON);
  });

  test("Meet itself is left untouched underneath", async ({ meet, worker }) => {
    const before = await meet.evaluate(() => ({
      share: window.fake.id("share"),
      cam: window.fake.id("cam"),
      html: document.body.innerHTML.length,
    }));
    await clickToolbarButton(worker);
    await expect.poll(() => streamId(meet)).toBe(before.share);
    const after = await meet.evaluate(() => ({
      share: window.fake.id("share"),
      cam: window.fake.id("cam"),
      html: document.body.innerHTML.length,
    }));
    expect(after).toEqual(before);
    await expect(meet.locator("#top")).toBeAttached();
    await expect(meet.locator("#leave")).toBeAttached();
  });

  test("pressing the button again brings Meet back", async ({ meet, worker }) => {
    await clickToolbarButton(worker);
    await expect.poll(() => isOn(meet)).toBe(true);
    const result = await clickToolbarButton(worker);
    expect(result).toEqual({ meet: true, on: false });
    await expect.poll(() => view(meet).then((v) => v.hosts)).toBe(0);
    expect(await toolbarTitle(worker)).toBe(TITLE_OFF);
    // The Meet controls are clickable again.
    await meet.locator("#mic").click();
  });

  test("Esc leaves clean view and resets the toolbar button", async ({ meet, worker }) => {
    await clickToolbarButton(worker);
    await expect.poll(() => isOn(meet)).toBe(true);
    await meet.keyboard.press("Escape");
    await expect.poll(() => view(meet).then((v) => v.hosts)).toBe(0);
    await expect.poll(() => toolbarTitle(worker)).toBe(TITLE_OFF);
  });

  test("the Back to Meet button leaves clean view", async ({ meet, worker }) => {
    await clickToolbarButton(worker);
    await expect.poll(() => isOn(meet)).toBe(true);
    await meet.mouse.move(300, 300);
    await meet.getByRole("button", { name: "Leave clean view" }).click();
    await expect.poll(() => view(meet).then((v) => v.hosts)).toBe(0);
    await expect.poll(() => toolbarTitle(worker)).toBe(TITLE_OFF);
  });

  test("it can be turned on, off and on again many times", async ({ meet, worker }) => {
    for (let i = 0; i < 4; i++) {
      expect((await clickToolbarButton(worker)).on).toBe(true);
      expect((await clickToolbarButton(worker)).on).toBe(false);
    }
    expect((await clickToolbarButton(worker)).on).toBe(true);
    await expect.poll(() => view(meet).then((v) => v.hosts)).toBe(1);
    await expect.poll(() => streamId(meet)).toBe(await fake(meet, "id", "share"));
  });

  test("reloading the page starts fresh", async ({ meet, worker }) => {
    await clickToolbarButton(worker);
    await expect.poll(() => isOn(meet)).toBe(true);
    await meet.reload();
    expect((await view(meet)).hosts).toBe(0);
    await expect.poll(() => toolbarTitle(worker)).toBe(TITLE_OFF);
    expect((await clickToolbarButton(worker)).on).toBe(true);
    await expect.poll(() => streamId(meet)).toBe(await fake(meet, "id", "share"));
  });

  test("loading the page script twice still gives one clean view", async ({ meet, worker }) => {
    await worker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ url: "https://meet.google.com/*" });
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
    });
    expect((await clickToolbarButton(worker)).on).toBe(true);
    await meet.waitForTimeout(400);
    expect((await view(meet)).hosts).toBe(1);
    expect((await clickToolbarButton(worker)).on).toBe(false);
    await expect.poll(() => view(meet).then((v) => v.hosts)).toBe(0);
  });
});

test.describe("finding and following the shared screen", () => {
  test("it waits when nothing is shared, then lights up when sharing starts", async ({ browserKit, worker }) => {
    const page = browserKit.page;
    await page.goto(MEET_URL);
    await clickToolbarButton(worker);
    await expect.poll(() => view(page).then((v) => v.waiting)).toBe(true);
    await expect(page.getByText("Waiting for a screen share")).toBeVisible();

    const id = await fake(page, "startShare");
    await expect.poll(() => streamId(page)).toBe(id);
    expect((await view(page)).waiting).toBe(false);
    await expect(page.getByText("Waiting for a screen share")).toBeHidden();
  });

  test("it picks the big shared screen, not the camera or a hidden video", async ({ browserKit, worker }) => {
    const page = browserKit.page;
    await page.goto(MEET_URL + "?cam&ghost&share");
    await clickToolbarButton(worker);
    await expect.poll(() => streamId(page)).toBe(await fake(page, "id", "share"));
  });

  test("it moves to the shared screen when sharing starts after the camera", async ({ browserKit, worker }) => {
    const page = browserKit.page;
    await page.goto(MEET_URL + "?cam");
    await clickToolbarButton(worker);
    await expect.poll(() => streamId(page)).toBe(await fake(page, "id", "cam"));
    const shareId = await fake(page, "startShare");
    await expect.poll(() => streamId(page)).toBe(shareId);
  });

  test("it follows a restarted share and falls back when sharing ends", async ({ meet, worker }) => {
    await clickToolbarButton(worker);
    const first = await fake(meet, "id", "share");
    await expect.poll(() => streamId(meet)).toBe(first);

    const second = await fake(meet, "startShare");
    expect(second).not.toBe(first);
    await expect.poll(() => streamId(meet)).toBe(second);

    await fake(meet, "stopShare");
    await expect.poll(() => streamId(meet)).toBe(await fake(meet, "id", "cam"));

    await fake(meet, "stopCam");
    await expect.poll(() => view(meet).then((v) => v.waiting)).toBe(true);
    expect(await streamId(meet)).toBe(null);
  });

  test("N switches video and the choice sticks", async ({ meet, worker }) => {
    await clickToolbarButton(worker);
    const shareId = await fake(meet, "id", "share");
    const camId = await fake(meet, "id", "cam");
    await expect.poll(() => streamId(meet)).toBe(shareId);
    expect((await view(meet)).nextHidden).toBe(false);

    await meet.keyboard.press("n");
    await expect.poll(() => streamId(meet)).toBe(camId);
    expect((await view(meet)).toast).toBe("Video 2 of 2");

    await meet.waitForTimeout(1500); // several follow-up checks later it is still the camera
    expect(await streamId(meet)).toBe(camId);

    await meet.keyboard.press("n");
    await expect.poll(() => streamId(meet)).toBe(shareId);
    expect((await view(meet)).toast).toBe("Video 1 of 2");
  });

  test("with one video the Next button is hidden and N explains why", async ({ browserKit, worker }) => {
    const page = browserKit.page;
    await page.goto(MEET_URL + "?share");
    await clickToolbarButton(worker);
    await expect.poll(() => streamId(page)).not.toBe(null);
    expect((await view(page)).nextHidden).toBe(true);
    await page.keyboard.press("n");
    expect((await view(page)).toast).toBe("This is the only video right now");
  });
});

test.describe("controls", () => {
  test("Z switches between fit and fill, and the choice is remembered", async ({ meet, worker }) => {
    await clickToolbarButton(worker);
    await expect.poll(() => isOn(meet)).toBe(true);
    await meet.keyboard.press("z");
    let v = await view(meet);
    expect(v.objectFit).toBe("cover");
    expect(v.toast).toBe("Filling the screen");
    expect(v.fitLabel).toBe("Fit the whole picture");

    // Still "fill" after a page reload.
    await meet.reload();
    await clickToolbarButton(worker);
    await expect.poll(() => view(meet).then((x) => x.objectFit)).toBe("cover");

    await meet.keyboard.press("z");
    v = await view(meet);
    expect(v.objectFit).toBe("contain");
    expect(v.toast).toBe("Showing the whole picture");
    expect(v.fitLabel).toBe("Fill the screen");
  });

  test("F goes full screen and back", async ({ meet, worker }) => {
    await clickToolbarButton(worker);
    await expect.poll(() => isOn(meet)).toBe(true);
    await meet.keyboard.press("f");
    await expect.poll(() => view(meet).then((v) => v.fullscreen)).toBe(true);
    await expect.poll(() => view(meet).then((v) => v.fullscreenLabel)).toBe("Leave full screen");
    await meet.keyboard.press("f");
    await expect.poll(() => view(meet).then((v) => v.fullscreen)).toBe(false);
    await expect.poll(() => view(meet).then((v) => v.fullscreenLabel)).toBe("Full screen");
  });

  test("double-click and the Full screen button also work", async ({ meet, worker }) => {
    await clickToolbarButton(worker);
    await expect.poll(() => isOn(meet)).toBe(true);
    await meet.mouse.dblclick(640, 300);
    await expect.poll(() => view(meet).then((v) => v.fullscreen)).toBe(true);
    await meet.mouse.move(600, 320);
    await meet.getByRole("button", { name: "Leave full screen" }).click();
    await expect.poll(() => view(meet).then((v) => v.fullscreen)).toBe(false);
  });

  test("turning clean view off also leaves full screen", async ({ meet, worker }) => {
    await clickToolbarButton(worker);
    await expect.poll(() => isOn(meet)).toBe(true);
    await meet.keyboard.press("f");
    await expect.poll(() => view(meet).then((v) => v.fullscreen)).toBe(true);
    await clickToolbarButton(worker);
    await expect.poll(() => meet.evaluate(() => document.fullscreenElement === null)).toBe(true);
    await expect.poll(() => view(meet).then((v) => v.hosts)).toBe(0);
  });

  test("the controls fade when the mouse rests and return when it moves", async ({ meet, worker }) => {
    await clickToolbarButton(worker);
    await expect.poll(() => view(meet).then((v) => v.awake)).toBe(true); // shown as an intro
    await expect.poll(() => view(meet).then((v) => v.awake), { timeout: 8000 }).toBe(false);
    await meet.mouse.move(500, 200);
    await meet.mouse.move(520, 220);
    await expect.poll(() => view(meet).then((v) => v.awake)).toBe(true);
    await expect(meet.getByRole("toolbar", { name: "Clean view controls" })).toBeVisible();
  });

  test("the controls stay up while the mouse is on them", async ({ meet, worker }) => {
    await clickToolbarButton(worker);
    await expect.poll(() => isOn(meet)).toBe(true);
    await meet.mouse.move(600, 300);
    await meet.getByRole("button", { name: "Fill the screen" }).hover();
    await meet.waitForTimeout(4000);
    expect((await view(meet)).awake).toBe(true);
    await expect(meet.getByText("Fill the screen")).toBeVisible(); // its tooltip
  });

  test("the fill button does the same as Z", async ({ meet, worker }) => {
    await clickToolbarButton(worker);
    await expect.poll(() => isOn(meet)).toBe(true);
    await meet.mouse.move(600, 300);
    await meet.getByRole("button", { name: "Fill the screen" }).click();
    expect((await view(meet)).objectFit).toBe("cover");
    await meet.getByRole("button", { name: "Fit the whole picture" }).click();
    expect((await view(meet)).objectFit).toBe("contain");
  });

  test("P pops the screen out, or says clearly that it cannot", async ({ meet, worker }) => {
    await clickToolbarButton(worker);
    await expect.poll(() => view(meet).then((v) => v.playing)).toBe(true);
    await meet.keyboard.press("p");
    await expect
      .poll(() => view(meet).then((v) => v.poppedOut || v.toast === "Pop out isn't available here"))
      .toBe(true);
  });

  test("Meet's own shortcuts still reach Meet; clean view keys do not", async ({ meet, worker }) => {
    await clickToolbarButton(worker);
    await expect.poll(() => isOn(meet)).toBe(true);
    await meet.evaluate(() => (window.keys.length = 0));
    await meet.keyboard.press("Control+d"); // Meet: mute microphone
    await meet.keyboard.press("Control+e"); // Meet: camera
    await meet.keyboard.press("z");
    await meet.keyboard.press("n");
    const keys = await meet.evaluate(() => window.keys);
    expect(keys).toContain("ctrl+d");
    expect(keys).toContain("ctrl+e");
    expect(keys).not.toContain("z");
    expect(keys).not.toContain("n");
  });

  test("keys go back to Meet once clean view is off", async ({ meet, worker }) => {
    await clickToolbarButton(worker);
    await clickToolbarButton(worker);
    await expect.poll(() => view(meet).then((v) => v.hosts)).toBe(0);
    await meet.evaluate(() => (window.keys.length = 0));
    await meet.keyboard.press("f");
    expect(await meet.evaluate(() => window.keys)).toContain("f");
    expect(await meet.evaluate(() => document.fullscreenElement)).toBe(null);
  });

  test("clean view text uses its own font and colours, not the page's", async ({ meet, worker }) => {
    await clickToolbarButton(worker);
    await expect.poll(() => isOn(meet)).toBe(true);
    const v = await view(meet);
    expect(v.fontFamily).toMatch(/^"?Clean View Bricolage/);
    expect(v.titleColor).toBe("rgb(255, 241, 214)");
    expect(v.toastColor).toBe("rgb(255, 241, 214)");
  });

  test("the bundled font loads even under a strict page policy", async ({ meet, worker }) => {
    await clickToolbarButton(worker);
    await expect
      .poll(() => meet.evaluate(() => [...document.fonts].some((f) => f.family.includes("Clean View Bricolage") && f.status === "loaded")))
      .toBe(true);
  });
});

test.describe("toolbar button and popup", () => {
  test("Meet tabs toggle directly; other tabs get the help popup", async ({ browserKit, worker, meet }) => {
    const other = await browserKit.context.newPage();
    await other.goto(OTHER_URL);
    await meet.waitForTimeout(300);

    const popups = await worker.evaluate(async () => {
      const tabs = await chrome.tabs.query({});
      const out = {};
      for (const tab of tabs) out[tab.url ? "meet" : "other"] = await chrome.action.getPopup({ tabId: tab.id });
      return out;
    });
    expect(popups.meet).toBe("");
    expect(popups.other).toMatch(/popup\/popup\.html$/);
  });

  test("on a tab that is not Meet the button changes nothing", async ({ browserKit, worker }) => {
    const page = browserKit.page;
    await page.goto(OTHER_URL);
    const result = await clickToolbarButton(worker, { active: true });
    expect(result).toEqual({ meet: false, on: false });
    expect(await page.locator("#meet-clean-view").count()).toBe(0);
  });

  test("the popup explains itself and opens Google Meet", async ({ browserKit, extensionId }) => {
    const popup = await browserKit.context.newPage();
    await popup.setViewportSize({ width: 340, height: 600 });
    await popup.goto(`chrome-extension://${extensionId}/popup/popup.html`);
    await expect(popup.locator("body")).toHaveClass(/ready/);
    await expect(popup.getByRole("heading", { name: "Lights down, screen up." })).toBeVisible();
    await expect(popup.getByText("Back to Meet")).toBeVisible();
    expect(await popup.evaluate(() => document.fonts.check('16px "Clean View Bricolage"'))).toBe(true);

    // Record what the buttons would open instead of really opening it.
    await popup.evaluate(() => {
      window.opened = [];
      chrome.tabs.create = (options) => window.opened.push(options.url);
      window.close = () => {};
    });
    await popup.getByRole("button", { name: "Open Google Meet" }).click();
    await popup.getByRole("button", { name: "Change shortcut" }).click();
    expect(await popup.evaluate(() => window.opened)).toEqual([
      "https://meet.google.com/",
      "chrome://extensions/shortcuts",
    ]);
  });

  test("a popup that opens on a Meet tab can still turn clean view on", async ({ browserKit, extensionId, meet, worker }) => {
    const popup = await browserKit.context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup/popup.html`);
    const tabId = await worker.evaluate(async () => (await chrome.tabs.query({ url: "https://meet.google.com/*" }))[0].id);
    const result = await popup.evaluate((id) => chrome.runtime.sendMessage({ type: "toggleTab", tabId: id }), tabId);
    expect(result).toEqual({ meet: true, on: true });
    await expect.poll(() => view(meet).then((v) => v.hosts)).toBe(1);
    expect(await toolbarTitle(worker)).toBe(TITLE_ON);
  });
});
