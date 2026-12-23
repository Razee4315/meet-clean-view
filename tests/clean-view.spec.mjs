// End-to-end tests: the real extension, loaded in Chromium, against a fake Meet page.
import { test as base, expect } from "@playwright/test";
import {
  launch,
  pressShortcut,
  toolbarTitle,
  windowState,
  meetTabId,
  otherTabId,
  openPopup,
  view,
  topAt,
  noteText,
  pageState,
  twoCopies,
  pressForeignKey,
  focused,
  MEET_URL,
  OTHER_URL,
} from "./helpers.mjs";

const TITLE_ON = "Clean View is on";
const TITLE_OFF = "Clean View";

// The fake Meet page at 1280 x 720: chat panel on the right, button row along the bottom.
const PANEL = { left: 904, top: 16, right: 1264, bottom: 624, centerX: 1084, centerY: 300 };
const BAR_TOP = 640;

const test = base.extend({
  options: [{}, { option: true }],
  browserKit: async ({ options }, use) => {
    const kit = await launch(options);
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
const turnOn = async (page, worker) => {
  await pressShortcut(worker);
  await expect.poll(() => isOn(page)).toBe(true);
};

test.describe("turning clean view on and off", () => {
  test("Alt+Shift+H covers Meet with the shared screen", async ({ meet, worker }) => {
    const result = await pressShortcut(worker);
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
    await expect.poll(() => toolbarTitle(worker)).toBe(TITLE_ON);
    // Chat is switched on to begin with, so Meet's chat opens beside the screen.
    await expect.poll(() => view(meet).then((x) => x.stage)).toEqual({ left: 0, top: 0, right: PANEL.left, bottom: 720 });
  });

  test("the first few times it says how to get the controls and the way back", async ({ meet, worker }) => {
    const TIP = "Move the mouse for controls. Esc goes back to Meet.";
    for (let i = 0; i < 3; i++) {
      await turnOn(meet, worker);
      expect((await view(meet)).toast).toBe(TIP);
      await pressShortcut(worker);
      await expect.poll(() => view(meet).then((v) => v.hosts)).toBe(0);
    }
    await turnOn(meet, worker);
    expect((await view(meet)).toast).toBe("");
  });

  test("Meet itself is left untouched underneath", async ({ browserKit, worker }) => {
    const meet = browserKit.page;
    await meet.goto(MEET_URL + "?share&cam&chat");
    const snapshot = () =>
      meet.evaluate(() => ({ share: window.fake.id("share"), cam: window.fake.id("cam"), html: document.body.innerHTML.length }));
    const before = await snapshot();
    await pressShortcut(worker);
    await expect.poll(() => streamId(meet)).toBe(before.share);
    expect(await snapshot()).toEqual(before);
    await expect(meet.locator("#top")).toBeAttached();
    await expect(meet.locator("#leave")).toBeAttached();
  });

  test("pressing the shortcut again brings Meet back", async ({ meet, worker }) => {
    await turnOn(meet, worker);
    const result = await pressShortcut(worker);
    expect(result).toEqual({ meet: true, on: false });
    await expect.poll(() => view(meet).then((v) => v.hosts)).toBe(0);
    await expect.poll(() => toolbarTitle(worker)).toBe(TITLE_OFF);
    await meet.locator("#mic").click(); // the Meet controls are clickable again
    expect(await meet.evaluate(() => window.micClicks)).toBe(1);
  });

  test("Esc leaves clean view and resets the toolbar icon", async ({ meet, worker }) => {
    await turnOn(meet, worker);
    await meet.keyboard.press("Escape");
    await expect.poll(() => view(meet).then((v) => v.hosts)).toBe(0);
    await expect.poll(() => toolbarTitle(worker)).toBe(TITLE_OFF);
  });

  test("the Back to Meet button leaves clean view", async ({ meet, worker }) => {
    await turnOn(meet, worker);
    await meet.mouse.move(300, 300);
    await meet.getByRole("button", { name: "Leave clean view" }).click();
    await expect.poll(() => view(meet).then((v) => v.hosts)).toBe(0);
    await expect.poll(() => toolbarTitle(worker)).toBe(TITLE_OFF);
  });

  test("it can be turned on, off and on again many times", async ({ meet, worker }) => {
    for (let i = 0; i < 4; i++) {
      expect((await pressShortcut(worker)).on).toBe(true);
      expect((await pressShortcut(worker)).on).toBe(false);
    }
    expect((await pressShortcut(worker)).on).toBe(true);
    await expect.poll(() => view(meet).then((v) => v.hosts)).toBe(1);
    await expect.poll(() => streamId(meet)).toBe(await fake(meet, "id", "share"));
  });

  test("reloading the page starts fresh", async ({ meet, worker }) => {
    await turnOn(meet, worker);
    await meet.reload();
    expect((await view(meet)).hosts).toBe(0);
    await expect.poll(() => toolbarTitle(worker)).toBe(TITLE_OFF);
    expect((await pressShortcut(worker)).on).toBe(true);
    await expect.poll(() => streamId(meet)).toBe(await fake(meet, "id", "share"));
  });

  test("loading the page script twice still gives one clean view", async ({ meet, worker }) => {
    await worker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ url: "https://meet.google.com/*" });
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
    });
    expect((await pressShortcut(worker)).on).toBe(true);
    await meet.waitForTimeout(400);
    expect((await view(meet)).hosts).toBe(1);
    expect((await pressShortcut(worker)).on).toBe(false);
    await expect.poll(() => view(meet).then((v) => v.hosts)).toBe(0);
  });

  for (const deaf of [false, true]) {
    test(`an updated extension takes over from ${deaf ? "a copy that cannot be told (3.3.0)" : "the copy that is already on the page"}`, async () => {
      const kit = await launch(await twoCopies({ deaf }));
      try {
        await expect.poll(() => kit.context.serviceWorkers().length).toBe(2);
        const workers = kit.context.serviceWorkers();
        const names = await Promise.all(workers.map((w) => w.evaluate(() => chrome.runtime.getManifest().name)));
        const older = workers[names.indexOf("older")];
        const newer = workers[1 - names.indexOf("older")];
        const tell = (worker, type) =>
          worker.evaluate(async (t) => ask((await chrome.tabs.query({ url: "https://meet.google.com/*" }))[0].id, { type: t }), type);
        // Chat was switched off by choice: the hand-over must not open it, or forget that.
        for (const worker of workers) await worker.evaluate(() => chrome.storage.local.set({ chat: false }));
        const meet = kit.page;
        await meet.goto(MEET_URL + "?share&cam");
        // Both copies are on the page already; ask() brings the older one back to the front if the newer replaced it.
        expect((await tell(older, "toggle")).on).toBe(true);
        await meet.bringToFront();
        await newer.evaluate(async () => {
          const [tab] = await chrome.tabs.query({ url: "https://meet.google.com/*" });
          await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] }); // what the menu does after an update
        });

        // Clean view stays on, once, and its keys go to the new copy only.
        await expect.poll(() => tell(newer, "get").then((s) => s.on)).toBe(true);
        await expect.poll(() => view(meet).then((v) => v.hosts)).toBe(1);
        await meet.keyboard.press("b");
        await expect.poll(() => tell(newer, "get").then((s) => s.settings.controls)).toBe(true);
        await expect.poll(() => view(meet).then((v) => v.controlsOn)).toBe(true);
        expect(await meet.evaluate(() => window.chatClicks)).toBe(0);
        expect((await tell(newer, "get")).settings.chat).toBe(false);

        // One Esc leaves, and after that the keys are Meet's again.
        await meet.keyboard.press("Escape");
        await expect.poll(() => view(meet).then((v) => v.hosts)).toBe(0);
        await meet.evaluate(() => (window.keys.length = 0));
        await meet.keyboard.press("f");
        expect(await meet.evaluate(() => window.keys)).toContain("f");
      } finally {
        await kit.context.close();
      }
    });
  }

  test("the first turn-on uses the saved choices, even right after the script has loaded", async ({ meet, worker }) => {
    await worker.evaluate(() => chrome.storage.local.set({ chat: false }));
    await worker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ url: "https://meet.google.com/*" });
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] }); // as in a tab opened before installing
      await chrome.tabs.sendMessage(tab.id, { type: "toggle" });
    });
    await expect.poll(() => isOn(meet)).toBe(true);
    await meet.waitForTimeout(500);
    expect(await meet.evaluate(() => window.chatClicks)).toBe(0);
    expect((await pageState(worker)).settings.chat).toBe(false);
  });

  test("when the call ends, clean view steps aside and says so", async ({ meet, worker }) => {
    await turnOn(meet, worker);
    await expect.poll(() => view(meet).then((v) => v.playing)).toBe(true);
    await fake(meet, "endCall");
    await expect.poll(() => view(meet).then((v) => v.hosts), { timeout: 10_000 }).toBe(0);
    expect(await noteText(meet)).toBe("The call is over, so clean view is off.");
    await expect(meet.getByRole("heading", { name: "You left the meeting" })).toBeVisible();
    await expect.poll(() => toolbarTitle(worker)).toBe(TITLE_OFF);
  });

  test("a call that moves into Meet's floating window is not taken for one that ended", async ({ meet, worker }) => {
    await turnOn(meet, worker);
    await expect.poll(() => view(meet).then((v) => v.playing)).toBe(true);
    // Chrome opens such a window only right after a click.
    await meet.evaluate(() => addEventListener("click", () => window.fake.floatCall().then(() => (window.floats = true)), { once: true }));
    await meet.mouse.click(300, 300);
    await expect.poll(() => meet.evaluate(() => window.floats)).toBe(true);
    await expect.poll(() => view(meet).then((v) => v.waiting)).toBe(true);
    await meet.waitForTimeout(4500); // longer than it takes to call it over
    expect((await view(meet)).on).toBe(true);
    expect(await noteText(meet)).toBe(null);
  });

  test("on Meet's front page it says to join a call instead of covering the page", async ({ browserKit, worker }) => {
    const page = browserKit.page;
    await page.goto("https://meet.google.com/");
    expect(await pressShortcut(worker)).toEqual({ meet: true, on: false });
    expect((await view(page)).hosts).toBe(0);
    expect(await noteText(page)).toBe("Join a call first, then turn on clean view.");
  });

  test("Meet changing its own address in a call is not taken for a page load", async ({ meet, worker }) => {
    await turnOn(meet, worker);
    await meet.keyboard.press("f");
    await expect.poll(() => windowState(worker)).toBe("fullscreen");
    await meet.evaluate(() => history.replaceState({}, "", location.pathname + "?authuser=0"));
    await meet.waitForTimeout(800);
    expect(await toolbarTitle(worker)).toBe(TITLE_ON);
    expect(await windowState(worker)).toBe("fullscreen");
    expect((await view(meet)).on).toBe(true);
  });

  test("a choice made in one Meet tab counts in another", async ({ browserKit, meet, worker }) => {
    const other = await browserKit.context.newPage();
    await other.goto("https://meet.google.com/xyz-abcd-efg?share");
    await other.bringToFront();
    await pressShortcut(worker, { active: true });
    await expect.poll(() => isOn(other)).toBe(true);
    await other.keyboard.press("v");
    await expect.poll(() => view(other).then((v) => v.peopleOn)).toBe(true);
    await other.close();
    await turnOn(meet, worker);
    expect((await view(meet)).peopleOn).toBe(true);
  });

  test("on a tab that is not Meet the shortcut changes nothing", async ({ browserKit, worker }) => {
    const page = browserKit.page;
    await page.goto(OTHER_URL);
    expect(await pressShortcut(worker, { active: true })).toEqual({ meet: false, on: false });
    expect(await page.locator("#meet-clean-view").count()).toBe(0);
  });
});

test.describe("finding and following the shared screen", () => {
  test("it waits when nothing is shared, then lights up when sharing starts", async ({ browserKit, worker }) => {
    const page = browserKit.page;
    await page.goto(MEET_URL);
    await pressShortcut(worker);
    await expect.poll(() => view(page).then((v) => v.waiting)).toBe(true);
    await expect(page.getByText("Waiting for a screen share")).toBeVisible();

    // With nothing to watch the controls stay, so the way back is always in sight.
    await page.waitForTimeout(6000);
    expect((await view(page)).awake).toBe(true);
    await expect(page.getByRole("button", { name: "Leave clean view" })).toBeVisible();

    const id = await fake(page, "startShare");
    await expect.poll(() => streamId(page)).toBe(id);
    expect((await view(page)).waiting).toBe(false);
    await expect(page.getByText("Waiting for a screen share")).toBeHidden();
    await expect.poll(() => view(page).then((v) => v.awake), { timeout: 8000 }).toBe(false); // ...and fade once there is
  });

  test("it picks the big shared screen, not the camera or a hidden video", async ({ browserKit, worker }) => {
    const page = browserKit.page;
    await page.goto(MEET_URL + "?cam&ghost&share");
    await pressShortcut(worker);
    await expect.poll(() => streamId(page)).toBe(await fake(page, "id", "share"));
  });

  test("it moves to the shared screen when sharing starts after the camera", async ({ browserKit, worker }) => {
    const page = browserKit.page;
    await page.goto(MEET_URL + "?cam");
    await pressShortcut(worker);
    await expect.poll(() => streamId(page)).toBe(await fake(page, "id", "cam"));
    const shareId = await fake(page, "startShare");
    await expect.poll(() => streamId(page)).toBe(shareId);
  });

  test("it follows a restarted share and falls back when sharing ends", async ({ meet, worker }) => {
    await pressShortcut(worker);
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
    await pressShortcut(worker);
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
    await pressShortcut(worker);
    await expect.poll(() => streamId(page)).not.toBe(null);
    expect((await view(page)).nextHidden).toBe(true);
    await page.keyboard.press("n");
    expect((await view(page)).toast).toBe("This is the only video right now");
  });
});

test.describe("keeping chat on screen", () => {
  test("an open chat panel shows through, beside the shared screen", async ({ browserKit, worker }) => {
    const page = browserKit.page;
    await page.goto(MEET_URL + "?share&cam&chat");
    await turnOn(page, worker);

    await expect.poll(() => view(page).then((v) => v.stage.right)).toBe(PANEL.left);
    const v = await view(page);
    expect(v.chatOn).toBe(true);
    expect(v.holes).toBe(true);
    expect(v.stage).toEqual({ left: 0, top: 0, right: PANEL.left, bottom: 720 });

    // Inside the panel it is Meet; everywhere else it is the black layer.
    expect(await topAt(page, PANEL.centerX, PANEL.centerY)).toBe("messages");
    expect(await topAt(page, 400, 300)).toBe("clean");
    expect(await topAt(page, PANEL.centerX, 4)).toBe("clean"); // above the panel
    expect(await topAt(page, PANEL.centerX, 700)).toBe("clean"); // Meet's buttons, below it
    expect(await topAt(page, 1274, 300)).toBe("clean"); // the sliver right of it
  });

  test("in a mirrored Meet (Arabic, Hebrew, Urdu) the chat shows through on the left", async ({ browserKit, worker }) => {
    const page = browserKit.page;
    await page.goto(MEET_URL + "?share&cam&rtl");
    await turnOn(page, worker);
    await expect.poll(() => view(page).then((v) => v.stage)).toEqual({ left: 376, top: 0, right: 1280, bottom: 720 });
    expect((await view(page)).chatOn).toBe(true);
    expect(await topAt(page, 196, PANEL.centerY)).toBe("messages");
    expect(await topAt(page, 800, 300)).toBe("clean");
    expect(await topAt(page, 196, 4)).toBe("clean"); // above the panel
    expect(await topAt(page, 196, 700)).toBe("clean"); // Meet's buttons, below it
    expect(await topAt(page, 6, 300)).toBe("clean"); // the sliver left of it

    // Clean view's own words are English, so its controls still run from left to right.
    const order = await page.evaluate(() => {
      const x = (action) => document.getElementById("meet-clean-view").shadowRoot.querySelector(`[data-action="${action}"]`).getBoundingClientRect().left;
      return x("exit") < x("chat") && x("chat") < x("fullscreen");
    });
    expect(order).toBe(true);
    await page.keyboard.press("c");
    await expect.poll(() => view(page).then((v) => v.stage)).toEqual({ left: 0, top: 0, right: 1280, bottom: 720 });
  });

  test("you can type in the chat, and letters are not taken as clean view keys", async ({ browserKit, worker }) => {
    const page = browserKit.page;
    await page.goto(MEET_URL + "?share&cam&chat");
    await turnOn(page, worker);
    await expect.poll(() => view(page).then((v) => v.stage.right)).toBe(PANEL.left);

    await page.locator("#chat").click();
    await page.keyboard.type("fzn pcb back in 5");
    await page.keyboard.press("Enter");
    await expect(page.locator("#messages p")).toHaveText("fzn pcb back in 5");

    const v = await view(page);
    expect(v.on).toBe(true);
    expect(v.objectFit).toBe("contain"); // Z did not fire
    expect(v.fullscreen).toBe(false); // F did not fire
    expect(v.chatOn).toBe(true); // C did not fire
    expect(v.controlsOn).toBe(false); // B did not fire
    expect(v.streamId).toBe(await fake(page, "id", "share")); // N did not fire
  });

  test("C hides the chat and brings it back", async ({ browserKit, worker }) => {
    const page = browserKit.page;
    await page.goto(MEET_URL + "?share&cam&chat");
    await turnOn(page, worker);
    await expect.poll(() => view(page).then((v) => v.stage.right)).toBe(PANEL.left);

    await page.keyboard.press("c");
    await expect.poll(() => view(page).then((v) => v.stage.right)).toBe(1280);
    expect((await view(page)).toast).toBe("Chat hidden");
    expect((await view(page)).holes).toBe(false);
    expect(await topAt(page, PANEL.centerX, PANEL.centerY)).toBe("clean");

    await page.keyboard.press("c");
    await expect.poll(() => view(page).then((v) => v.stage.right)).toBe(PANEL.left);
    expect((await view(page)).toast).toBe("Chat stays on screen");
  });

  test("the mouse wheel scrolls the chat", async ({ browserKit, worker }) => {
    const page = browserKit.page;
    await page.goto(MEET_URL + "?share&cam&chat");
    await page.evaluate(() => {
      for (let i = 0; i < 60; i++) window.fake.say(i % 2 ? "Zoe" : "You", "Message number " + i);
    });
    await turnOn(page, worker);
    await expect.poll(() => view(page).then((v) => v.stage.right)).toBe(PANEL.left);
    const scrolled = () => page.evaluate(() => document.getElementById("messages").scrollTop);
    const wheelAt = async (x, y) => {
      await page.evaluate(() => (document.getElementById("messages").scrollTop = 0));
      await page.mouse.move(x, y);
      await page.mouse.wheel(0, 240);
      await expect.poll(scrolled).toBeGreaterThan(100);
    };

    await wheelAt(PANEL.centerX, 360); // the middle of the messages
    await wheelAt(PANEL.left + 30, 200); // near the edge, next to the shared screen
    await wheelAt(PANEL.right - 30, 540);

    await page.keyboard.press("b"); // the same with Meet's buttons kept as well
    await expect.poll(() => view(page).then((v) => v.stage.bottom)).toBe(BAR_TOP);
    await wheelAt(PANEL.centerX, 360);
  });

  test("with chat switched on, Meet's chat is opened for you", async ({ meet, worker }) => {
    await turnOn(meet, worker);
    await expect.poll(() => view(meet).then((v) => v.stage.right)).toBe(PANEL.left);
    expect(await meet.evaluate(() => window.chatClicks)).toBe(1);
    expect((await view(meet)).chatOn).toBe(true);
  });

  test("a chat that is already open is left alone", async ({ browserKit, worker }) => {
    const page = browserKit.page;
    await page.goto(MEET_URL + "?share&cam&chat");
    await turnOn(page, worker);
    await expect.poll(() => view(page).then((v) => v.stage.right)).toBe(PANEL.left);
    await page.waitForTimeout(600);
    expect(await page.evaluate(() => window.chatClicks)).toBe(0);
    expect(await page.evaluate(() => document.body.classList.contains("chat-open"))).toBe(true);
  });

  test("closing or opening the chat in Meet itself is followed", async ({ meet, worker }) => {
    await turnOn(meet, worker);
    await expect.poll(() => view(meet).then((v) => v.stage.right)).toBe(PANEL.left);

    await meet.locator("#close-chat").click(); // the X on Meet's own panel
    await expect.poll(() => view(meet).then((v) => v.stage.right)).toBe(1280);
    await expect.poll(() => view(meet).then((v) => v.chatOn)).toBe(false);

    await meet.keyboard.press("Control+Alt+c"); // Meet's own shortcut
    await expect.poll(() => view(meet).then((v) => v.stage.right)).toBe(PANEL.left);
    expect((await view(meet)).chatOn).toBe(true);

    await meet.keyboard.press("Control+Alt+c");
    await expect.poll(() => view(meet).then((v) => v.chatOn)).toBe(false);
    await meet.keyboard.press("c"); // clean view's own key opens it again
    expect((await view(meet)).toast).toBe("Opening chat");
    await expect.poll(() => view(meet).then((v) => v.stage.right)).toBe(PANEL.left);
  });

  test("Meet's chat button is found by its icon when the label is in another language", async ({ browserKit, worker }) => {
    const page = browserKit.page;
    await page.goto(MEET_URL + "?share&cam&oddchat");
    await turnOn(page, worker);
    await expect.poll(() => view(page).then((v) => v.stage.right)).toBe(PANEL.left);
  });

  test("when Meet's chat button can't be found, the chat button says what to do", async ({ browserKit, worker }) => {
    const page = browserKit.page;
    await page.goto(MEET_URL + "?share&cam&lostchat");
    await turnOn(page, worker);
    await page.waitForTimeout(700);
    let v = await view(page);
    expect(v.stage.right).toBe(1280);
    expect(v.chatOn).toBe(false); // the button shows what is on screen, not what was asked for

    await page.keyboard.press("c");
    expect((await view(page)).toast).toBe("Open the chat in Meet with Ctrl + Alt + C");
    await page.keyboard.press("Control+Alt+c");
    await expect.poll(() => view(page).then((x) => x.stage.right)).toBe(PANEL.left);
    expect((await view(page)).chatOn).toBe(true);
  });

  test("a chat that clean view opened does not take the keys away", async ({ browserKit, worker }) => {
    const page = browserKit.page;
    await page.goto(MEET_URL + "?share&cam&focuschat"); // the cursor lands in the chat, as in Meet
    await turnOn(page, worker);
    await expect.poll(() => view(page).then((v) => v.stage.right)).toBe(PANEL.left);
    await page.waitForTimeout(300);
    await page.keyboard.press("b");
    await expect.poll(() => view(page).then((v) => v.controlsOn)).toBe(true);
    expect(await page.locator("#chat").inputValue()).toBe("");

    await page.locator("#chat").click(); // a click means: I want to type
    await page.keyboard.type("hello");
    expect(await page.locator("#chat").inputValue()).toBe("hello");
  });

  test("the cursor does not stay in a chat that has gone out of sight", async ({ browserKit, worker }) => {
    const page = browserKit.page;
    await page.goto(MEET_URL + "?share&cam&chat");
    await turnOn(page, worker);
    await expect.poll(() => view(page).then((v) => v.stage.right)).toBe(PANEL.left);
    await page.locator("#chat").click();
    await page.keyboard.type("a draft");
    await page.mouse.move(300, 300);
    await page.getByRole("button", { name: "Hide chat" }).click();
    await expect.poll(() => view(page).then((v) => v.stage.right)).toBe(1280);
    await expect.poll(() => focused(page)).toBe("BODY");
    await page.keyboard.press("Enter"); // would have sent the draft to everyone, unseen
    expect(await page.locator("#messages p").count()).toBe(0);
    expect(await page.locator("#chat").inputValue()).toBe("a draft");
  });

  test("Esc takes the cursor out of the chat, and the next Esc leaves clean view", async ({ browserKit, worker }) => {
    const page = browserKit.page;
    await page.goto(MEET_URL + "?share&cam&chat");
    await turnOn(page, worker);
    await page.locator("#chat").click();
    await page.keyboard.type("not sent yet");
    await page.keyboard.press("Escape");
    await expect.poll(() => view(page).then((v) => v.toast)).toBe("Press Esc again to go back to Meet");
    expect((await view(page)).on).toBe(true);
    expect(await page.locator("#chat").inputValue()).toBe("not sent yet");
    await page.keyboard.press("Escape");
    await expect.poll(() => view(page).then((v) => v.hosts)).toBe(0);
  });

  test("in a window too small for the chat it says so, and the chat returns with the room", async ({ browserKit, worker }) => {
    const page = browserKit.page;
    await page.goto(MEET_URL + "?share&cam&chat");
    await turnOn(page, worker);
    await expect.poll(() => view(page).then((v) => v.stage.right)).toBe(PANEL.left);
    await page.setViewportSize({ width: 560, height: 600 });
    await expect.poll(() => view(page).then((v) => v.stage.right)).toBe(560);
    await page.waitForTimeout(800); // long enough for it to be taken for a closed chat
    expect((await pageState(worker)).settings.chat).toBe(true);
    await page.keyboard.press("c");
    expect((await view(page)).toast).toBe("Make the window wider to fit the chat");
    await page.setViewportSize({ width: 1280, height: 720 });
    await expect.poll(() => view(page).then((v) => v.stage.right)).toBe(PANEL.left);
  });

  test("the chat choice is remembered", async ({ browserKit, worker }) => {
    const page = browserKit.page;
    await page.goto(MEET_URL + "?share&chat");
    await turnOn(page, worker);
    await page.keyboard.press("c");
    await expect.poll(() => view(page).then((v) => v.chatOn)).toBe(false);
    await page.reload();
    await turnOn(page, worker);
    await expect.poll(() => view(page).then((v) => v.chatOn)).toBe(false);
    await expect.poll(() => view(page).then((v) => v.stage.right)).toBe(1280);
  });
});

test.describe("keeping the people in the call on screen", () => {
  const people = (page) => view(page).then((v) => v.people);

  test("V shows the other people as bubbles over the screen, and hides them again", async ({ meet, worker }) => {
    await turnOn(meet, worker);
    await expect.poll(() => view(meet).then((x) => x.stage.right)).toBe(PANEL.left); // chat has opened beside the screen
    expect(await people(meet)).toEqual([]); // off to begin with
    const shareId = await fake(meet, "id", "share");
    const camId = await fake(meet, "id", "cam");

    await meet.keyboard.press("v");
    let v = await view(meet);
    expect(v.toast).toBe("People stay on screen");
    expect(v.peopleOn).toBe(true);
    expect(v.people).toEqual([{ name: "Zoe", stream: camId, picture: false, text: "" }]);
    expect(v.streamId).toBe(shareId); // the main picture is still the shared screen
    expect(await meet.evaluate(() => window.keys)).not.toContain("v"); // clean view took the key

    // A bubble is a small circle at the top right, clear of the chat.
    // It grows into place, so wait for it to reach its size before measuring.
    const bubbleWidth = () => view(meet).then((x) => Math.round(x.bubbles[0].right - x.bubbles[0].left));
    await expect.poll(bubbleWidth).toBeGreaterThanOrEqual(36);
    const [box] = (await view(meet)).bubbles;
    expect(Math.round(box.right - box.left)).toBe(Math.round(box.bottom - box.top));
    expect(box.right - box.left).toBeLessThanOrEqual(56);
    expect(box.right).toBeLessThanOrEqual(PANEL.left);
    expect(box.top).toBeLessThan(40);

    await meet.keyboard.press("v");
    v = await view(meet);
    expect(v.toast).toBe("People hidden");
    expect(v.people).toEqual([]);
  });

  test("someone with the camera off shows as their picture, or the first letter of their name", async ({ browserKit, worker }) => {
    const page = browserKit.page;
    await page.goto(MEET_URL + "?share&cam&away");
    await turnOn(page, worker);
    await page.keyboard.press("v");
    const camId = await fake(page, "id", "cam");
    await expect
      .poll(() => people(page))
      .toEqual([
        { name: "Zoe", stream: camId, picture: false, text: "" },
        { name: "Omar", stream: null, picture: true, text: "" },
      ]);

    await fake(page, "stopCam"); // Zoe turns her camera off: no picture of her, so her initial
    await expect.poll(() => people(page).then((list) => list.find((p) => p.name === "Zoe"))).toEqual({ name: "Zoe", stream: null, picture: false, text: "Z" });
    await fake(page, "startCam"); // ...and on again
    await expect.poll(() => people(page).then((list) => list.filter((p) => p.name === "Zoe"))).toEqual([{ name: "Zoe", stream: await fake(page, "id", "cam"), picture: false, text: "" }]);
  });

  test("a name that starts with an emoji keeps it whole", async ({ meet, worker }) => {
    await meet.evaluate(() => {
      window.fake.stopCam();
      document.querySelector("#zoe .name").textContent = "\u{1F469}\u200D\u{1F4BB} Zoe"; // one emoji, made of three characters
    });
    await turnOn(meet, worker);
    await meet.keyboard.press("v");
    await expect.poll(() => view(meet).then((v) => v.people.map((p) => p.text))).toEqual(["\u{1F469}\u200D\u{1F4BB}"]);
  });

  test("the bubbles never cover the picture", async ({ browserKit, worker }) => {
    const page = browserKit.page;
    await page.goto(MEET_URL + "?share&cam&away");
    await turnOn(page, worker);
    await page.keyboard.press("v");
    // Settled: two bubbles, and none of them over any part of the picture.
    const clear = async () => {
      const v = await view(page);
      const apart = (a, b) => a.right <= b.left + 0.5 || a.left >= b.right - 0.5 || a.bottom <= b.top + 0.5 || a.top >= b.bottom - 0.5;
      return v.bubbles.length === 2 && v.bubbles.every((b) => apart(b, v.picture));
    };
    const pictureWidth = () => view(page).then((v) => Math.round(v.picture.right - v.picture.left));

    // Chat open: the picture has black above it, so the bubbles sit there and it keeps its full width.
    await expect.poll(() => view(page).then((v) => v.stage.right)).toBe(PANEL.left);
    await expect.poll(clear).toBe(true);
    expect(await pictureWidth()).toBe(PANEL.left);

    // Chat hidden: the picture fits the window exactly, so it gives up a thin strip.
    await page.keyboard.press("c");
    await expect.poll(() => view(page).then((v) => v.stage.right)).toBe(1280);
    await expect.poll(clear).toBe(true);
    const narrowed = await pictureWidth();
    expect(narrowed).toBeLessThan(1280);
    expect(narrowed).toBeGreaterThan(1280 - 90); // a strip, not a column

    await page.keyboard.press("z"); // filling the screen
    await expect.poll(clear).toBe(true);
    await page.keyboard.press("b"); // with Meet's buttons kept as well
    await expect.poll(() => view(page).then((v) => v.stage.bottom)).toBe(BAR_TOP);
    await expect.poll(clear).toBe(true);

    await page.keyboard.press("v"); // people off: the picture takes the strip back
    await page.keyboard.press("z");
    await page.keyboard.press("b");
    await expect.poll(pictureWidth).toBe(1280);
  });

  // What a bubble shows, in a word: "Zoe:video", "Omar:picture", "Zoe:Z".
  const who = (page) => people(page).then((list) => list.map((p) => `${p.name}:${p.stream ? "video" : p.picture ? "picture" : p.text}`));
  const withPeople = async (page, worker, query) => {
    await page.goto(MEET_URL + query);
    await turnOn(page, worker);
    await page.keyboard.press("v");
  };

  test("with every camera off, the people still show", async ({ browserKit, worker }) => {
    // Someone is presenting and nobody has a camera on: the shared screen is the only video.
    await withPeople(browserKit.page, worker, "?share&away");
    await expect.poll(() => who(browserKit.page)).toEqual(["Omar:picture", "Zoe:Z"]);
    expect((await view(browserKit.page)).nextHidden).toBe(true); // one video on the page
  });

  test("a tile Meet has hidden for lack of space still counts", async ({ browserKit, worker }) => {
    await withPeople(browserKit.page, worker, "?share&cam&away&tucked");
    await expect.poll(() => who(browserKit.page)).toEqual(["Zoe:video", "Omar:picture"]);
  });

  test("without Meet's marks on the tiles, people are found by their profile pictures", async ({ browserKit, worker }) => {
    const page = browserKit.page;
    await withPeople(page, worker, "?share&cam&away&plain");
    // Zoe by her camera, Omar by his picture. The small pictures beside chat messages are not more people.
    await expect.poll(() => who(page)).toEqual(["Zoe:video", "Omar:picture"]);
    await expect.poll(() => view(page).then((v) => v.stage.right)).toBe(PANEL.left);
    await page.waitForTimeout(1200);
    expect(await who(page)).toEqual(["Zoe:video", "Omar:picture"]);

    await fake(page, "stopCam");
    await expect.poll(() => who(page)).toEqual(["Omar:picture"]);
  });

  test("the bubbles follow who is there, and it says when there is nobody", async ({ meet, worker }) => {
    await turnOn(meet, worker);
    await meet.keyboard.press("v");
    await expect.poll(() => people(meet).then((list) => list.length)).toBe(1);

    await fake(meet, "alone"); // Zoe leaves the call
    await expect.poll(() => people(meet)).toEqual([]);
    await meet.keyboard.press("v");
    await meet.keyboard.press("v");
    expect((await view(meet)).toast).toBe("Nobody else to show yet");
  });

  test("the picture in the middle is never repeated as a bubble", async ({ meet, worker }) => {
    await turnOn(meet, worker);
    await meet.keyboard.press("v");
    const shareId = await fake(meet, "id", "share");
    const camId = await fake(meet, "id", "cam");
    await meet.keyboard.press("n"); // Zoe's camera becomes the main picture
    await expect.poll(() => streamId(meet)).toBe(camId);
    await expect.poll(() => people(meet).then((list) => list.map((p) => p.stream))).toEqual([shareId]);
  });

  test("a large call shows a few bubbles and counts the rest", async ({ meet, worker }) => {
    await meet.evaluate(() => {
      for (const name of ["Ali", "Bea", "Cy", "Dee", "Eli", "Fay"]) {
        const tile = document.createElement("div");
        tile.setAttribute("data-participant-id", "spaces/fake/devices/" + name);
        tile.style.cssText = "position:absolute;left:0;top:400px;width:120px;height:68px";
        const label = document.createElement("span");
        label.className = "notranslate";
        label.textContent = name;
        tile.append(label);
        document.body.append(tile);
      }
    });
    await turnOn(meet, worker);
    await meet.keyboard.press("v");
    const list = await people(meet);
    expect(list.map((p) => p.name)).toEqual(["Zoe", "Ali", "Bea", "Cy", "3 more in the call"]);
    expect(list[4].text).toBe("+3"); // seven people: four bubbles, and three more counted
  });

  test("the people choice is remembered", async ({ meet, worker }) => {
    await turnOn(meet, worker);
    await meet.keyboard.press("v");
    await meet.reload();
    await turnOn(meet, worker);
    await expect.poll(() => view(meet).then((v) => v.peopleOn)).toBe(true);
    await expect.poll(() => people(meet).then((list) => list.length)).toBe(1);
  });
});

test.describe("keeping the call buttons on screen", () => {
  test("B shows Meet's button row, and the buttons work", async ({ meet, worker }) => {
    await turnOn(meet, worker);
    expect(await topAt(meet, 640, 680)).toBe("clean");

    await meet.keyboard.press("b");
    await expect.poll(() => view(meet).then((v) => v.stage.bottom)).toBe(BAR_TOP);
    expect((await view(meet)).toast).toBe("Call buttons stay on screen");
    expect((await view(meet)).controlsOn).toBe(true);
    expect(await topAt(meet, 300, 680)).toBe("controls");
    expect(await topAt(meet, 300, 600)).toBe("clean");

    await meet.locator("#mic").click();
    expect(await meet.evaluate(() => window.micClicks)).toBe(1);

    await meet.keyboard.press("b");
    await expect.poll(() => view(meet).then((v) => v.stage.bottom)).toBe(720);
    expect(await topAt(meet, 300, 680)).toBe("clean");
  });

  test("chat and call buttons together", async ({ browserKit, worker }) => {
    const page = browserKit.page;
    await page.goto(MEET_URL + "?share&cam&chat");
    await turnOn(page, worker);
    await page.keyboard.press("b");
    expect(await page.evaluate(() => window.keys)).not.toContain("b"); // clean view took the key
    await expect.poll(() => view(page).then((v) => v.controlsOn)).toBe(true);
    await expect.poll(() => view(page).then((v) => v.stage)).toEqual({ left: 0, top: 0, right: PANEL.left, bottom: BAR_TOP });
    expect(await topAt(page, PANEL.centerX, PANEL.centerY)).toBe("messages");
    expect(await topAt(page, 300, 680)).toBe("controls");
    expect(await topAt(page, PANEL.centerX, 632)).toBe("clean"); // the gap between them
    expect(await topAt(page, 400, 300)).toBe("clean");
    // Meet's own chat button is reachable, and closing chat gives the space back.
    await page.locator("#chat-button").click();
    await expect.poll(() => view(page).then((v) => v.stage.right)).toBe(1280);
  });
});

test.describe("picture controls", () => {
  test("Z switches between fit and fill, and the choice is remembered", async ({ meet, worker }) => {
    await turnOn(meet, worker);
    await meet.keyboard.press("z");
    let v = await view(meet);
    expect(v.objectFit).toBe("cover");
    expect(v.toast).toBe("Filling the screen");
    expect(v.fitLabel).toBe("Fit the whole picture");

    await meet.reload();
    await pressShortcut(worker);
    await expect.poll(() => view(meet).then((x) => x.objectFit)).toBe("cover");

    await meet.keyboard.press("z");
    v = await view(meet);
    expect(v.objectFit).toBe("contain");
    expect(v.toast).toBe("Showing the whole picture");
    expect(v.fitLabel).toBe("Fill the screen");
  });

  test("F puts the whole browser window in full screen, and back", async ({ meet, worker }) => {
    await turnOn(meet, worker);
    const before = await windowState(worker);
    await meet.keyboard.press("f");
    await expect.poll(() => windowState(worker)).toBe("fullscreen");
    await expect.poll(() => view(meet).then((v) => v.fullscreen)).toBe(true);
    await expect.poll(() => view(meet).then((v) => v.fullscreenLabel)).toBe("Leave full screen");
    await meet.keyboard.press("f");
    await expect.poll(() => windowState(worker)).toBe(before);
    await expect.poll(() => view(meet).then((v) => v.fullscreenLabel)).toBe("Full screen");
  });

  test("double-click and the Full screen button also work", async ({ meet, worker }) => {
    await turnOn(meet, worker);
    await meet.mouse.dblclick(640, 300);
    await expect.poll(() => windowState(worker)).toBe("fullscreen");
    await meet.mouse.move(600, 320);
    await meet.getByRole("button", { name: "Leave full screen" }).click();
    await expect.poll(() => windowState(worker)).not.toBe("fullscreen");
  });

  test("leaving clean view leaves full screen; coming back returns to it", async ({ meet, worker }) => {
    await turnOn(meet, worker);
    const before = await windowState(worker);
    await meet.keyboard.press("f");
    await expect.poll(() => windowState(worker)).toBe("fullscreen");

    await meet.keyboard.press("Escape");
    await expect.poll(() => windowState(worker)).toBe(before);
    await expect.poll(() => view(meet).then((v) => v.hosts)).toBe(0);

    await pressShortcut(worker); // full screen is remembered as part of clean view
    await expect.poll(() => windowState(worker)).toBe("fullscreen");
    await pressShortcut(worker);
    await expect.poll(() => windowState(worker)).toBe(before);
  });

  test("reloading Meet while in full screen gives the window back", async ({ meet, worker }) => {
    await turnOn(meet, worker);
    await meet.keyboard.press("f");
    await expect.poll(() => windowState(worker)).toBe("fullscreen");
    await meet.reload();
    await expect.poll(() => windowState(worker)).not.toBe("fullscreen");
  });

  test("another Meet tab opening in the window does not end full screen", async ({ meet, worker }) => {
    await turnOn(meet, worker);
    await meet.keyboard.press("f");
    await expect.poll(() => windowState(worker)).toBe("fullscreen");
    const asked = await worker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ url: "https://meet.google.com/*" });
      // The same as the message a Meet page sends when it loads, from a tab that never had the window.
      await setFullscreen(tab.windowId, tab.id + 1, { onlyIfOurs: true });
      const other = (await chrome.windows.get(tab.windowId)).state;
      await setFullscreen(tab.windowId, tab.id, { onlyIfOurs: true });
      return { other, own: (await chrome.windows.get(tab.windowId)).state };
    });
    expect(asked.other).toBe("fullscreen");
    expect(asked.own).not.toBe("fullscreen");
  });

  test("closing the Meet tab while in full screen gives the window back", async ({ meet, worker }) => {
    await turnOn(meet, worker);
    await meet.keyboard.press("f");
    await expect.poll(() => windowState(worker)).toBe("fullscreen");
    await worker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ url: "https://meet.google.com/*" });
      await chrome.tabs.create({ windowId: tab.windowId, active: false });
      await chrome.windows.update(tab.windowId, { state: "fullscreen" }); // without a display, a new tab ends full screen
      await chrome.tabs.remove(tab.id);
    });
    await expect.poll(() => windowState(worker)).not.toBe("fullscreen");
  });

  test("the controls fade when the mouse rests and return when it moves", async ({ meet, worker }) => {
    await pressShortcut(worker);
    await expect.poll(() => view(meet).then((v) => v.awake)).toBe(true); // shown as an intro
    await expect.poll(() => view(meet).then((v) => v.awake), { timeout: 8000 }).toBe(false);
    await meet.mouse.move(500, 200);
    await meet.mouse.move(520, 220);
    await expect.poll(() => view(meet).then((v) => v.awake)).toBe(true);
    await expect(meet.getByRole("toolbar", { name: "Clean view controls" })).toBeVisible();
  });

  test("the controls fade even when the mouse is left resting on them", async ({ meet, worker }) => {
    await turnOn(meet, worker);
    await meet.mouse.move(600, 300);
    await meet.getByRole("button", { name: "Fill the screen" }).hover();
    await expect(meet.getByText("Fill the screen")).toBeVisible(); // its tooltip
    await expect.poll(() => view(meet).then((v) => v.awake), { timeout: 9000 }).toBe(false);
  });

  test("a trembling mouse does not bring the controls back", async ({ meet, worker }) => {
    await turnOn(meet, worker);
    await meet.mouse.move(500, 200);
    await expect.poll(() => view(meet).then((v) => v.awake), { timeout: 9000 }).toBe(false);
    for (const [x, y] of [[501, 200], [502, 201], [500, 199], [503, 202]]) await meet.mouse.move(x, y);
    await meet.waitForTimeout(300);
    expect((await view(meet)).awake).toBe(false);
    await meet.mouse.move(540, 240); // a real movement
    await expect.poll(() => view(meet).then((v) => v.awake)).toBe(true);
  });

  test("the control bar is easy to see and fits a small window", async ({ meet, worker }) => {
    await turnOn(meet, worker);
    await meet.mouse.move(600, 300);
    const measure = () =>
      meet.evaluate(() => {
        const root = document.getElementById("meet-clean-view").shadowRoot;
        const box = (node) => node.getBoundingClientRect();
        const stage = box(root.querySelector(".stage"));
        const dock = box(root.querySelector(".dock"));
        const button = root.querySelector('[data-action="chat"]');
        return {
          // Laid-out sizes: the bar grows a little as it fades in, which would skew what is on screen.
          button: button.offsetWidth,
          icon: parseFloat(getComputedStyle(button.querySelector("svg")).width),
          colour: getComputedStyle(button.nextElementSibling).color, // a button that is not switched on
          inside: dock.left >= stage.left && dock.right <= stage.right,
          backText: box(root.querySelector(".back-text")).width > 0,
        };
      });
    let m = await measure();
    expect(m.button).toBeGreaterThanOrEqual(48);
    expect(m.icon).toBeGreaterThanOrEqual(24);
    expect(m.colour).toBe("rgb(255, 255, 255)");
    expect(m.inside).toBe(true);
    expect(m.backText).toBe(true);

    await meet.setViewportSize({ width: 560, height: 480 }); // small: the bar shrinks to fit
    await meet.mouse.move(200, 200);
    await expect.poll(() => measure().then((x) => x.inside)).toBe(true);
    m = await measure();
    expect(m.backText).toBe(false); // the arrow says it alone

    // Every width down to a very small one, without the chat and with it beside the screen.
    const cutOff = () =>
      meet.evaluate(() => {
        const root = document.getElementById("meet-clean-view").shadowRoot;
        const stage = root.querySelector(".stage").getBoundingClientRect();
        return [...root.querySelectorAll(".dock .btn")].filter((node) => {
          const box = node.getBoundingClientRect();
          return box.width && (box.left < stage.left || box.right > stage.right || box.bottom > stage.bottom);
        }).length;
      });
    await meet.keyboard.press("b"); // the least room: with Meet's buttons as well
    for (const width of [900, 700, 640, 530, 480, 400, 320]) {
      await meet.setViewportSize({ width, height: 480 });
      await meet.mouse.move(100, 100 + width / 10);
      await expect.poll(() => view(meet).then((v) => v.stage.bottom), { message: `at ${width}` }).toBe(400); // right down to Meet's row, with nothing in between
      await expect.poll(cutOff, { message: `at ${width}` }).toBe(0);
    }
    await meet.getByRole("button", { name: "Leave clean view" }).click();
    await expect.poll(() => view(meet).then((v) => v.hosts)).toBe(0);
  });

  test("the dock buttons do the same as the keys", async ({ meet, worker }) => {
    await turnOn(meet, worker);
    await meet.mouse.move(600, 300);
    await meet.getByRole("button", { name: "Fill the screen" }).click();
    expect((await view(meet)).objectFit).toBe("cover");
    await meet.getByRole("button", { name: "Fit the whole picture" }).click();
    expect((await view(meet)).objectFit).toBe("contain");
    await meet.getByRole("button", { name: "Show call buttons" }).click();
    await expect.poll(() => view(meet).then((v) => v.stage.bottom)).toBe(BAR_TOP);
    await meet.getByRole("button", { name: "Hide call buttons" }).click();
    await expect.poll(() => view(meet).then((v) => v.stage.bottom)).toBe(720);
    await meet.getByRole("button", { name: "Hide chat" }).click();
    expect((await view(meet)).chatOn).toBe(false);
    await meet.getByRole("button", { name: "Show people" }).click();
    expect((await view(meet)).people.length).toBe(1);
    await meet.getByRole("button", { name: "Hide people" }).click();
    expect((await view(meet)).people.length).toBe(0);
  });

  test("P pops the screen out, or says clearly that it cannot", async ({ meet, worker }) => {
    await pressShortcut(worker);
    await expect.poll(() => view(meet).then((v) => v.playing)).toBe(true);
    await meet.keyboard.press("p");
    await expect
      .poll(() => view(meet).then((v) => v.poppedOut || v.toast === "Pop out isn't available here"))
      .toBe(true);
  });

  test("Meet's own shortcuts still reach Meet; clean view keys do not", async ({ meet, worker }) => {
    await turnOn(meet, worker);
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
    await pressShortcut(worker);
    await pressShortcut(worker);
    await expect.poll(() => view(meet).then((v) => v.hosts)).toBe(0);
    await meet.evaluate(() => (window.keys.length = 0));
    await meet.keyboard.press("f");
    expect(await meet.evaluate(() => window.keys)).toContain("f");
    expect(await windowState(worker)).not.toBe("fullscreen");
  });

  test("the keys work on a keyboard set to another alphabet", async ({ meet, worker }) => {
    await turnOn(meet, worker);
    await pressForeignKey(meet, "\u0628", "KeyB"); // Arabic, on the B key
    await expect.poll(() => view(meet).then((v) => v.controlsOn)).toBe(true);
    await pressForeignKey(meet, "\u044f", "KeyZ"); // Russian, on the Z key
    await expect.poll(() => view(meet).then((v) => v.objectFit)).toBe("cover");
  });

  test("the Tab key only stops at what can be seen", async ({ browserKit, worker }) => {
    const page = browserKit.page;
    await page.goto(MEET_URL + "?share&cam&chat");
    await turnOn(page, worker);
    await expect.poll(() => view(page).then((v) => v.stage.right)).toBe(PANEL.left);
    const walk = async (key, times) => {
      const stops = [];
      for (let i = 0; i < times; i++) {
        await page.keyboard.press(key);
        stops.push(await focused(page));
      }
      return stops;
    };
    // Meet's chat, then the controls, and none of the call buttons hidden in between.
    expect(await walk("Tab", 4)).toEqual(["close-chat", "chat", "bar: Leave clean view", "bar: Hide chat"]);
    expect(await walk("Shift+Tab", 3)).toEqual(["bar: Leave clean view", "chat", "close-chat"]);

    await page.locator("#chat").evaluate((node) => node.blur());
    await page.keyboard.press("b"); // with the call buttons kept, they can be reached as well
    await expect.poll(() => view(page).then((v) => v.stage.bottom)).toBe(BAR_TOP);
    expect(await walk("Tab", 12)).toContain("leave");
  });

  test("a control reached with the keyboard is never invisible", async ({ meet, worker }) => {
    await turnOn(meet, worker);
    await expect.poll(() => view(meet).then((v) => v.stage.right)).toBe(PANEL.left); // the chat has opened
    await meet.keyboard.press("c");
    await expect.poll(() => view(meet).then((v) => v.stage.right)).toBe(1280);
    await expect.poll(() => view(meet).then((v) => v.awake), { timeout: 9000 }).toBe(false);
    await meet.keyboard.press("Tab");
    expect(await focused(meet)).toBe("bar: Leave clean view");
    expect((await view(meet)).awake).toBe(true);
  });

  test("a tap brings the controls up, for screens without a mouse", async ({ meet, worker }) => {
    await turnOn(meet, worker);
    await expect.poll(() => view(meet).then((v) => v.awake), { timeout: 9000 }).toBe(false);
    const session = await meet.context().newCDPSession(meet);
    await session.send("Emulation.setTouchEmulationEnabled", { enabled: true });
    const spot = await meet.evaluate(() => {
      const box = document.getElementById("meet-clean-view").shadowRoot.querySelector('[data-action="exit"]').getBoundingClientRect();
      return { x: box.left + 20, y: box.top + 20 };
    });
    // Even where the hidden "Back to Meet" button is, the first tap only shows the controls.
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [spot] });
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(() => view(meet).then((v) => v.awake)).toBe(true);
    expect((await view(meet)).on).toBe(true);
  });

  test("clean view text uses its own font and colours, not the page's", async ({ meet, worker }) => {
    await turnOn(meet, worker);
    const v = await view(meet);
    expect(v.fontFamily).toMatch(/^"?Clean View Bricolage/);
    expect(v.titleColor).toBe("rgb(243, 245, 248)");
    expect(v.toastColor).toBe("rgb(243, 245, 248)");
  });

  test("in a Windows contrast theme it stays black, and shows what is on", async ({ meet, worker }) => {
    await meet.emulateMedia({ forcedColors: "active" });
    await turnOn(meet, worker);
    await expect.poll(() => view(meet).then((v) => v.chatOn)).toBe(true); // one button that is on, to compare with
    const look = () =>
      meet.evaluate(() => {
        const root = document.getElementById("meet-clean-view").shadowRoot;
        const paint = (selector) => getComputedStyle(root.querySelector(selector)).backgroundColor;
        return { stage: paint(".stage"), on: paint('.btn[aria-pressed="true"]') !== paint('.btn[aria-pressed="false"]') };
      });
    await expect.poll(look).toEqual({ stage: "rgb(0, 0, 0)", on: true });
  });

  test("the bundled font loads even under a strict page policy", async ({ meet, worker }) => {
    await pressShortcut(worker);
    await expect
      .poll(() => meet.evaluate(() => [...document.fonts].some((f) => f.family.includes("Clean View Bricolage") && f.status === "loaded")))
      .toBe(true);
  });
});

test.describe("zooming in on the shared screen", () => {
  // Clean view with the picture alone in the window: 1280 x 720, no chat.
  const alone = async (meet, worker) => {
    await turnOn(meet, worker);
    await expect.poll(() => view(meet).then((v) => v.playing)).toBe(true);
    await expect.poll(() => view(meet).then((v) => v.stage.right)).toBe(PANEL.left);
    await meet.keyboard.press("c");
    await expect.poll(() => view(meet).then((v) => v.stage.right)).toBe(1280);
  };
  const zoom = (meet) => view(meet).then((v) => v.zoom);

  test("+ and - zoom, 0 shows it all again", async ({ meet, worker }) => {
    await alone(meet, worker);
    await meet.keyboard.press("+");
    await expect.poll(() => zoom(meet)).toBe(1.25);
    expect((await view(meet)).toast).toBe("125%");
    await meet.keyboard.press("=");
    await expect.poll(() => zoom(meet)).toBe(1.56);
    await meet.keyboard.press("-");
    await expect.poll(() => zoom(meet)).toBe(1.25);
    await meet.keyboard.press("0");
    await expect.poll(() => zoom(meet)).toBe(1);
    expect((await view(meet)).toast).toBe("Showing the whole picture");
    await meet.keyboard.press("-"); // never smaller than the window
    await expect.poll(() => zoom(meet)).toBe(1);
    for (let i = 0; i < 14; i++) await meet.keyboard.press("+");
    await expect.poll(() => zoom(meet)).toBe(6); // and there is an end to it
  });

  test("Ctrl and the wheel zoom in on the spot under the mouse", async ({ meet, worker }) => {
    await alone(meet, worker);
    await meet.mouse.move(960, 180);
    const before = (await view(meet)).picture;
    const spot = (p) => [(960 - p.left) / (p.right - p.left), (180 - p.top) / (p.bottom - p.top)];
    await meet.keyboard.down("Control");
    for (let i = 0; i < 3; i++) await meet.mouse.wheel(0, -50);
    await meet.keyboard.up("Control");
    await expect.poll(() => zoom(meet)).toBeGreaterThan(4);
    const after = (await view(meet)).picture;
    expect(spot(after)[0]).toBeCloseTo(spot(before)[0], 2);
    expect(spot(after)[1]).toBeCloseTo(spot(before)[1], 2);
    expect(await meet.evaluate(() => window.devicePixelRatio)).toBe(1); // the page itself did not zoom

    await meet.mouse.wheel(0, 400); // the wheel alone does nothing
    expect((await view(meet)).picture).toEqual(after);
  });

  test("a zoomed picture is dragged and moved with the arrow keys, and stops at its edges", async ({ meet, worker }) => {
    await alone(meet, worker);
    await meet.keyboard.press("ArrowLeft"); // not zoomed: left to Meet
    expect((await view(meet)).picture.left).toBe(0);

    await meet.mouse.move(640, 300);
    await meet.getByRole("button", { name: "Zoom in" }).click();
    await expect.poll(() => view(meet).then((v) => v.picture)).toEqual({ left: -640, top: -360, right: 1920, bottom: 1080 });

    await meet.mouse.move(640, 300);
    await meet.mouse.down();
    await meet.mouse.move(740, 350, { steps: 4 });
    await expect.poll(() => view(meet).then((v) => v.picture.left)).toBe(-540);
    expect((await view(meet)).picture.top).toBe(-310);
    await meet.mouse.move(1270, 700, { steps: 4 });
    await meet.mouse.up();
    await expect.poll(() => view(meet).then((v) => v.picture.top)).toBe(0); // the edge, not past it

    await meet.keyboard.press("ArrowDown");
    await expect.poll(() => view(meet).then((v) => v.picture.top)).toBeLessThan(-80);
    await meet.mouse.move(600, 320);
    await meet.getByRole("button", { name: "Show it all" }).click();
    await expect.poll(() => zoom(meet)).toBe(1);
  });

  test("a zoomed picture never runs under the people bubbles", async ({ meet, worker }) => {
    await alone(meet, worker);
    await meet.keyboard.press("v");
    await expect.poll(() => view(meet).then((v) => v.bubbles.length)).toBe(1);
    await meet.keyboard.press("+");
    await meet.keyboard.press("+");
    await expect.poll(() => zoom(meet)).toBe(1.56);
    const { bubbles, clip } = await view(meet);
    for (const b of bubbles) expect(b.left >= clip.right || b.bottom <= clip.top).toBe(true);
  });

  test("another video, or turning clean view on again, starts from the whole picture", async ({ meet, worker }) => {
    await alone(meet, worker);
    await meet.keyboard.press("+");
    await expect.poll(() => zoom(meet)).toBe(1.25);
    await meet.keyboard.press("n");
    await expect.poll(() => zoom(meet)).toBe(1);
    await meet.keyboard.press("+");
    await meet.keyboard.press("Escape");
    await expect.poll(() => view(meet).then((v) => v.hosts)).toBe(0);
    await turnOn(meet, worker);
    expect(await zoom(meet)).toBe(1);
  });
});

test.describe("keeping the display on", () => {
  test("the display stays awake while clean view is on, and only then", async ({ meet, worker }) => {
    await meet.bringToFront();
    await turnOn(meet, worker);
    await expect.poll(() => pageState(worker).then((s) => s.awake)).toBe(true);
    await meet.keyboard.press("Escape");
    await expect.poll(() => view(meet).then((v) => v.hosts)).toBe(0);
    expect((await pageState(worker)).awake).toBe(false);
  });
});

test.describe("the menu on the toolbar icon", () => {
  const sw = (popup, name) => popup.getByRole("switch", { name, exact: true });
  // How tall the menu is. The test opens it in a tab, which is taller than the menu itself.
  const menuHeight = (popup) => popup.evaluate(() => Math.ceil(document.querySelector("main:not([hidden])").getBoundingClientRect().height));

  test("on a Meet tab it shows switches, and the main one turns clean view on and off", async ({ browserKit, extensionId, meet, worker }) => {
    const popup = await openPopup(browserKit.context, extensionId, await meetTabId(worker));
    await expect(sw(popup, "Clean view")).toHaveText("Turn on clean view");
    await expect(sw(popup, "Clean view")).toHaveAttribute("aria-checked", "false");
    await expect(popup.getByText("Will show the screen and chat")).toBeVisible();
    await expect(sw(popup, "Chat")).toHaveAttribute("aria-checked", "true"); // on by default
    await expect(sw(popup, "People")).toHaveAttribute("aria-checked", "false");
    await expect(sw(popup, "Call buttons")).toHaveAttribute("aria-checked", "false");
    await expect(sw(popup, "Full screen")).toHaveAttribute("aria-checked", "false");
    await expect(sw(popup, "Fill the screen")).toHaveAttribute("aria-checked", "false");
    expect(await popup.evaluate(() => document.fonts.check('16px "Clean View Bricolage"'))).toBe(true);

    await sw(popup, "Clean view").click();
    await expect(sw(popup, "Clean view")).toHaveAttribute("aria-checked", "true");
    await expect.poll(() => view(meet).then((v) => v.hosts)).toBe(1);
    await expect(sw(popup, "Clean view")).toHaveText("Clean view is on");
    await expect(popup.getByText("Showing the screen and chat")).toBeVisible();
    await expect.poll(() => toolbarTitle(worker)).toBe(TITLE_ON);

    await sw(popup, "Clean view").click();
    await expect.poll(() => view(meet).then((v) => v.hosts)).toBe(0);
    await expect(sw(popup, "Clean view")).toHaveText("Turn on clean view");
  });

  test("the menu fits Chrome's popup without scrolling", async ({ browserKit, extensionId, meet, worker }) => {
    const controls = await openPopup(browserKit.context, extensionId, await meetTabId(worker));
    expect(await menuHeight(controls)).toBeLessThanOrEqual(600); // Chrome's limit for a popup
    await controls.close();

    const movie = await browserKit.context.newPage();
    await movie.goto(OTHER_URL);
    const share = await openPopup(browserKit.context, extensionId, await otherTabId(worker));
    await expect(share.getByRole("heading", { name: "Share this tab, no bar." })).toBeVisible();
    expect(await menuHeight(share)).toBeLessThanOrEqual(600);
  });

  test("on Meet's front page, before a call, it says to join one first", async ({ browserKit, extensionId, worker }) => {
    await browserKit.page.goto("https://meet.google.com/");
    const popup = await openPopup(browserKit.context, extensionId, await meetTabId(worker));
    await expect(popup.getByText("Join a call first, then turn it on here")).toBeVisible();
  });

  test("the switches choose what stays on screen", async ({ browserKit, extensionId, worker }) => {
    const meet = browserKit.page;
    await meet.goto(MEET_URL + "?share&cam&chat");
    const popup = await openPopup(browserKit.context, extensionId, await meetTabId(worker));
    await sw(popup, "Clean view").click();
    await meet.bringToFront();
    await expect.poll(() => view(meet).then((v) => v.stage)).toEqual({ left: 0, top: 0, right: PANEL.left, bottom: 720 });

    await sw(popup, "Call buttons").click();
    await expect.poll(() => view(meet).then((v) => v.stage.bottom)).toBe(BAR_TOP);
    await sw(popup, "Chat").click();
    await expect.poll(() => view(meet).then((v) => v.stage.right)).toBe(1280);
    await sw(popup, "Fill the screen").click();
    await expect.poll(() => view(meet).then((v) => v.objectFit)).toBe("cover");
    await sw(popup, "People").click();
    await expect.poll(() => view(meet).then((v) => v.people.length)).toBe(1);
    await expect(popup.getByText("Showing the screen, people and call buttons", { exact: true })).toBeVisible();
    await expect(sw(popup, "People")).toHaveAttribute("aria-checked", "true");
    await fake(meet, "alone"); // the menu says so when there is nobody to show
    await expect(popup.getByText("Showing the screen, people and call buttons. Nobody else is in view yet")).toBeVisible({ timeout: 4000 });

    await expect(sw(popup, "Call buttons")).toHaveAttribute("aria-checked", "true");
    await expect(sw(popup, "Chat")).toHaveAttribute("aria-checked", "false");
    await expect(sw(popup, "Fill the screen")).toHaveAttribute("aria-checked", "true");
  });

  test("choices made while clean view is off apply when it turns on", async ({ browserKit, extensionId, worker }) => {
    const meet = browserKit.page;
    await meet.goto(MEET_URL + "?share&cam&chat");
    const popup = await openPopup(browserKit.context, extensionId, await meetTabId(worker));
    await sw(popup, "Call buttons").click();
    await sw(popup, "Chat").click();
    await expect(sw(popup, "Chat")).toHaveAttribute("aria-checked", "false");
    expect((await view(meet)).hosts).toBe(0);

    await meet.bringToFront();
    await turnOn(meet, worker);
    await expect.poll(() => view(meet).then((v) => v.stage)).toEqual({ left: 0, top: 0, right: 1280, bottom: BAR_TOP });
  });

  test("the Full screen switch works from the menu", async ({ browserKit, extensionId, meet, worker }) => {
    const popup = await openPopup(browserKit.context, extensionId, await meetTabId(worker));
    const before = await windowState(worker);
    await sw(popup, "Clean view").click();
    await sw(popup, "Full screen").click();
    await expect.poll(() => windowState(worker)).toBe("fullscreen");
    await expect(sw(popup, "Full screen")).toHaveAttribute("aria-checked", "true");
    await sw(popup, "Full screen").click();
    await expect.poll(() => windowState(worker)).toBe(before);
    await expect(sw(popup, "Full screen")).toHaveAttribute("aria-checked", "false");
  });

  test("it says when chat is on but could not be opened in Meet", async ({ browserKit, extensionId, worker }) => {
    const meet = browserKit.page;
    await meet.goto(MEET_URL + "?share&cam&lostchat");
    const popup = await openPopup(browserKit.context, extensionId, await meetTabId(worker));
    await expect(popup.getByText("Will show the screen and chat")).toBeVisible();
    await sw(popup, "Clean view").click();
    await expect(popup.getByText("Chat is closed in Meet. Open it with Ctrl + Alt + C")).toBeVisible({ timeout: 4000 });
    await fake(meet, "openChat");
    await expect(popup.getByText("Showing the screen and chat")).toBeVisible({ timeout: 4000 });
  });

  test("when the window is too small for the chat, the menu does not call it closed", async ({ browserKit, extensionId, worker }) => {
    const meet = browserKit.page;
    await meet.goto(MEET_URL + "?share&cam&chat");
    await turnOn(meet, worker);
    await meet.setViewportSize({ width: 560, height: 600 });
    const popup = await openPopup(browserKit.context, extensionId, await meetTabId(worker));
    await expect(popup.getByText("Make the window wider to fit the chat")).toBeVisible({ timeout: 4000 });
  });

  test("when Meet does not answer, the menu says so and offers to reload", async ({ browserKit, extensionId, meet, worker }) => {
    const id = await meetTabId(worker);
    await browserKit.context.route("https://meet.google.com/**", (route) => route.abort("internetdisconnected"));
    await meet.reload().catch(() => {});
    const popup = await openPopup(browserKit.context, extensionId, id);
    await expect(popup.getByText("Meet is not answering in this tab.")).toBeVisible();
    await expect(sw(popup, "Clean view")).toBeDisabled();
    await expect(sw(popup, "Clean view")).toHaveAttribute("aria-checked", "false");
    await popup.evaluate(() => {
      window.close = () => {};
      chrome.tabs.reload = (tab) => (window.reloaded = tab);
    });
    await popup.getByRole("button", { name: "Reload the tab" }).click();
    expect(await popup.evaluate(() => window.reloaded)).toBe(id);
  });

  test("the menu names the shortcut that is really set", async ({ browserKit, extensionId, meet, worker }) => {
    const popup = await openPopup(browserKit.context, extensionId, await meetTabId(worker));
    await expect(popup.locator("#shortcut")).toHaveText("AltShiftH turns it on and off");
    const set = (shortcut) =>
      popup.evaluate((keys) => {
        chrome.commands.getAll = async () => [{ name: "toggle-clean-view", shortcut: keys }];
        return shortcutKeys();
      }, shortcut);
    await set("Ctrl+Shift+Y");
    await expect(popup.locator("#shortcut")).toHaveText("CtrlShiftY turns it on and off");
    await set("\u2325\u21e7H"); // how Chrome writes it on a Mac
    await expect(popup.locator("#shortcut kbd")).toHaveText(["\u2325", "\u21e7", "H"]);
    await set(""); // another extension had the keys already
    await expect(popup.locator("#shortcut")).toBeHidden();
    await expect(popup.getByRole("button", { name: "Set a shortcut key" })).toBeVisible();
  });

  test("with no Meet call open it explains itself and opens Google Meet", async ({ browserKit, extensionId, worker }) => {
    await browserKit.page.goto(OTHER_URL);
    const popup = await openPopup(browserKit.context, extensionId, await otherTabId(worker));
    await expect(popup.getByRole("heading", { name: "Lights down, screen up." })).toBeVisible();
    await expect(popup.getByText("Join a Google Meet call.")).toBeVisible();
    await expect(popup.getByText("Press Turn on clean view.")).toBeVisible();
    expect(await menuHeight(popup)).toBeLessThanOrEqual(600);

    // Record what the buttons would open instead of really opening it.
    await popup.evaluate(() => {
      window.opened = [];
      chrome.tabs.create = (options) => window.opened.push(options.url);
      window.close = () => {};
    });
    await popup.getByRole("button", { name: "Open Google Meet" }).click();
    await popup.getByRole("button", { name: "Change shortcut" }).click();
    await popup.getByRole("button", { name: "How it works" }).click();
    expect(await popup.evaluate(() => window.opened)).toEqual([
      "https://meet.google.com/",
      "chrome://extensions/shortcuts",
      `chrome-extension://${extensionId}/welcome/welcome.html`,
    ]);
  });

  test("on another tab during a call it offers to share that tab", async ({ browserKit, extensionId, meet, worker }) => {
    const movie = await browserKit.context.newPage();
    await movie.goto(OTHER_URL);
    const popup = await openPopup(browserKit.context, extensionId, await otherTabId(worker));
    await expect(popup.getByRole("heading", { name: "Share this tab, no bar." })).toBeVisible();
    await expect(popup.getByRole("button", { name: "Share this tab to Meet" })).toBeVisible();

    // Someone looking for clean view itself is one click from the call.
    await popup.evaluate(() => (window.close = () => {}));
    await popup.getByRole("button", { name: "Go to the call" }).click();
    await expect.poll(() => worker.evaluate(async () => (await chrome.tabs.query({ active: true }))[0].url)).toContain("meet.google.com");
  });
});

test.describe("the guide", () => {
  test.use({ options: { keepGuide: true } });

  test("it opens once, right after installing, and says how to start", async ({ browserKit }) => {
    const guide = browserKit.guide;
    expect(guide).not.toBe(null);
    await expect(guide.getByRole("heading", { name: "Clean View is ready." })).toBeVisible();
    await expect(guide.getByRole("heading", { name: "Pin the icon" })).toBeVisible();
    await expect(guide.getByRole("heading", { name: "Join a Google Meet call" })).toBeVisible();
    await expect(guide.getByRole("heading", { name: "Click the icon and turn on clean view" })).toBeVisible();
    expect(await guide.evaluate(() => document.fonts.check('16px "Clean View Bricolage"'))).toBe(true);
    expect(await guide.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

    await guide.getByRole("button", { name: "Open Google Meet" }).click();
    await expect(guide).toHaveURL("https://meet.google.com/");
  });
});

test.describe("sharing a tab without Chrome's bar", () => {
  test.use({ options: { allowCapture: true } });

  async function shareMovie(browserKit, extensionId, worker) {
    const movie = await browserKit.context.newPage();
    await movie.goto(OTHER_URL);
    const popup = await openPopup(browserKit.context, extensionId, await otherTabId(worker));
    await popup.getByRole("button", { name: "Share this tab to Meet" }).click();
    return movie;
  }
  const presented = (page) => page.evaluate(() => window.presented);

  test("the tab reaches Meet with picture and sound, and no picker", async ({ browserKit, extensionId, meet, worker }) => {
    await fake(meet, "stopShare");
    await shareMovie(browserKit, extensionId, worker);

    // The fake Meet has a "Share screen" button, so sharing starts by itself.
    await expect.poll(() => presented(meet).then((p) => p && typeof p === "object")).toBe(true);
    const result = await presented(meet);
    expect(result.audioTracks).toBe(1);
    expect(result.settings.displaySurface).toBe("browser");
    expect(result.settings.width).toBeGreaterThan(0);
    await expect.poll(() => meet.evaluate(() => document.getElementById("share").videoWidth)).toBeGreaterThan(0);
    await expect.poll(() => noteText(meet)).toBe("Sharing your tab. Chrome's sharing bar stays away.");

    // The Meet tab was brought to the front.
    expect(await worker.evaluate(async () => (await chrome.tabs.query({ active: true }))[0].url)).toContain("meet.google.com");

    // Clean view shows the shared tab like any other shared screen.
    await pressShortcut(worker);
    await expect.poll(() => streamId(meet)).toBe(result.id);
    await expect.poll(() => view(meet).then((v) => v.playing)).toBe(true);
  });

  test("when Meet's button can't be found, it waits for you to click it", async ({ browserKit, extensionId, worker }) => {
    const meet = browserKit.page;
    await meet.goto(MEET_URL + "?cam&oddpresent");
    await shareMovie(browserKit, extensionId, worker);
    await expect.poll(() => noteText(meet)).toBe("Ready. Click Share screen in Meet: it starts straight away, with no Chrome bar.");
    expect(await presented(meet)).toBe(null);

    await meet.locator("#present").click();
    await expect.poll(() => presented(meet).then((p) => p && typeof p === "object")).toBe(true);
    await expect.poll(() => noteText(meet)).toBe("Sharing your tab. Chrome's sharing bar stays away.");
  });

  test("Meet's button is found by its icon when the label is in another language", async ({ browserKit, extensionId, worker }) => {
    const meet = browserKit.page;
    await meet.goto(MEET_URL + "?cam&iconpresent");
    await shareMovie(browserKit, extensionId, worker);
    await expect.poll(() => presented(meet).then((p) => p && typeof p === "object")).toBe(true); // nobody clicked it
  });

  test("a tab that is already shared says so", async ({ browserKit, extensionId, meet, worker }) => {
    await fake(meet, "stopShare");
    await shareMovie(browserKit, extensionId, worker);
    await expect.poll(() => presented(meet).then((p) => p && typeof p === "object")).toBe(true);
    const again = await openPopup(browserKit.context, extensionId, await otherTabId(worker));
    await again.getByRole("button", { name: "Share this tab to Meet" }).click();
    await expect(again.getByText("This tab is already being shared. To start again, stop sharing in Meet first.")).toBeVisible();
    await expect(again.getByRole("button", { name: "Share this tab to Meet" })).toBeEnabled();
  });

  test("stopping the share cleans up", async ({ browserKit, extensionId, meet, worker }) => {
    await fake(meet, "stopShare");
    await shareMovie(browserKit, extensionId, worker);
    await expect.poll(() => presented(meet).then((p) => p && typeof p === "object")).toBe(true);
    await fake(meet, "stopShare"); // Meet's "Stop presenting"
    await expect.poll(() => noteText(meet), { timeout: 8000 }).toBe(null);
    // The next request from Meet goes to Chrome as usual, not to a stale capture.
    const usesChrome = await meet.evaluate(() => {
      const asked = navigator.mediaDevices.getDisplayMedia({ video: true });
      return Promise.race([asked.then(() => "resolved", () => "rejected"), new Promise((r) => setTimeout(() => r("left to Chrome"), 800))]);
    });
    expect(usesChrome).not.toBe("resolved");
  });
});

test.describe("Chrome's own sharing bar", () => {
  // These need Chrome's info bars switched on and the real window size.
  test.use({
    options: {
      allowCapture: true,
      infoBars: true,
      viewport: null,
      extraArgs: ["--auto-select-tab-capture-source-by-title=Movie night", "--window-size=1200,800"],
    },
  });

  const pageHeight = async (page) => {
    await page.bringToFront();
    await page.waitForTimeout(700);
    return page.evaluate(() => window.innerHeight);
  };

  test("normal sharing adds a bar that stays in full screen; sharing through the extension adds none", async ({ browserKit, extensionId, worker }) => {
    const meet = browserKit.page;
    await meet.goto(MEET_URL + "?cam&oddpresent");
    const movie = await browserKit.context.newPage();
    await movie.goto(OTHER_URL);
    const movieId = await otherTabId(worker);
    const resting = await pageHeight(meet);

    const fullScreenHeight = async () => {
      await meet.bringToFront();
      await worker.evaluate(async () => chrome.windows.update((await chrome.windows.getLastFocused()).id, { state: "fullscreen" }));
      await meet.waitForTimeout(900);
      const height = await meet.evaluate(() => window.innerHeight);
      await worker.evaluate(async () => chrome.windows.update((await chrome.windows.getLastFocused()).id, { state: "normal" }));
      await meet.waitForTimeout(600);
      return height;
    };
    const plainFullScreen = await fullScreenHeight();

    // 1. The way Meet shares by itself: Chrome's picker (answered automatically here).
    await meet.bringToFront();
    await meet.locator("#present").click();
    await expect.poll(() => meet.evaluate(() => window.presented && typeof window.presented === "object"), { timeout: 10000 }).toBe(true);
    const withBar = await pageHeight(meet);
    expect(withBar).toBeLessThan(resting - 20); // the bar took room from the page
    expect(await fullScreenHeight()).toBeLessThan(plainFullScreen - 20); // ...and full screen does not remove it

    await fake(meet, "stopShare");
    await expect.poll(() => pageHeight(meet)).toBe(resting);

    // 2. Through the extension.
    const popup = await openPopup(browserKit.context, extensionId, movieId);
    await popup.getByRole("button", { name: "Share this tab to Meet" }).click();
    await expect.poll(() => noteText(meet)).toContain("Ready.");
    await meet.evaluate(() => (window.presented = null));
    await meet.locator("#present").click();
    await expect.poll(() => meet.evaluate(() => window.presented && typeof window.presented === "object")).toBe(true);
    expect(await pageHeight(meet)).toBe(resting); // no bar on the Meet tab
    expect(await pageHeight(movie)).toBe(resting); // none on the shared tab either
    expect(await fullScreenHeight()).toBe(plainFullScreen); // and none in full screen
  });
});
