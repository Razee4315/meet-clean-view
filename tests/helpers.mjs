// Shared test plumbing: start Chromium with the real extension loaded, and serve
// a fake Meet page at https://meet.google.com/ so the extension treats it as Meet.
import { chromium } from "@playwright/test";
import { cp, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const EXTENSION_DIR = path.resolve(here, "..", "extension");
export const MEET_URL = "https://meet.google.com/abc-defg-hij";
export const OTHER_URL = "https://example.com/";

// Roughly as strict as the real Meet page: no inline scripts or styles without
// a nonce, no fonts from the page, and Trusted Types required.
const MEET_CSP =
  "script-src 'nonce-fake'; style-src 'nonce-fake'; font-src 'none'; require-trusted-types-for 'script'";

const MOVIE_PAGE = `<!DOCTYPE html><title>Movie night</title>
<body style="margin:0;height:100vh;display:grid;place-items:center;background:#7a2e1d;color:#ffe9c7;font:700 72px sans-serif">
Movie night</body>`;

let extensionIdCache = null;

async function start({ viewport, extraArgs = [], infoBars = false, scale = 1, keepGuide = false }) {
  const context = await chromium.launchPersistentContext("", {
    channel: "chromium", // the full browser in new headless mode, which runs extensions
    headless: !process.env.HEADED,
    viewport,
    ...(viewport ? { deviceScaleFactor: scale } : {}), // 2 for sharp README pictures
    // The test tool normally switches Chrome's info bars off. Turn them back on
    // for tests that are about the "Sharing this tab" bar.
    ignoreDefaultArgs: infoBars ? ["--disable-infobars"] : [],
    args: [
      `--disable-extensions-except=${EXTENSION_DIR}`,
      `--load-extension=${EXTENSION_DIR}`,
      "--autoplay-policy=no-user-gesture-required",
      ...extraArgs,
    ],
  });
  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent("serviceworker");
  const extensionId = new URL(worker.url()).host;

  // A fresh install opens the guide in a new tab. Wait for it, so it cannot pop
  // up in the middle of a test, and close it unless the test is about it.
  const isGuide = (p) => p.url().startsWith(`chrome-extension://${extensionId}/welcome/`);
  const guide = context.pages().find(isGuide) || (await context.waitForEvent("page", { predicate: isGuide, timeout: 10_000 }).catch(() => null));
  if (guide && !keepGuide) await guide.close();
  return { context, worker, extensionId, guide: keepGuide ? guide : null };
}

// allowCapture: let the extension capture a tab without a real click on its
// toolbar icon, which a test cannot perform. Chrome needs the extension's id
// on the command line for that, so the browser is started once to learn it.
// keepGuide: leave the guide tab that opens on install, and return it as "guide".
export async function launch({ viewport = { width: 1280, height: 720 }, allowCapture = false, infoBars = false, extraArgs = [], scale = 1, keepGuide = false } = {}) {
  const fakeMeet = await readFile(path.join(here, "fake-meet.html"), "utf8");

  if (allowCapture && !extensionIdCache) {
    const probe = await start({ viewport, scale });
    extensionIdCache = probe.extensionId;
    await probe.context.close();
  }
  const args = allowCapture ? [`--allowlisted-extension-id=${extensionIdCache}`, ...extraArgs] : extraArgs;
  const { context, worker, extensionId, guide } = await start({ viewport, extraArgs: args, infoBars, scale, keepGuide });

  await context.route("https://meet.google.com/**", (route) => {
    // The one picture the fake page can show as a shared screen (README pictures only).
    if (new URL(route.request().url()).pathname === "/_fake/scene.webp") {
      return route.fulfill({ status: 200, contentType: "image/webp", path: path.join(here, "assets", "scene.webp") });
    }
    return route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      headers: { "content-security-policy": MEET_CSP },
      body: fakeMeet,
    });
  });
  // Google's profile pictures, as Meet's tiles and chat use them.
  await context.route("https://lh3.googleusercontent.com/**", (route) =>
    route.fulfill({ status: 200, contentType: "image/webp", path: path.join(here, "assets", "scene.webp") })
  );
  await context.route("https://example.com/**", (route) =>
    route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: MOVIE_PAGE })
  );

  // Work in a fresh tab: the tab a persistent browser starts with can never go
  // full screen, which is a quirk of the test tool rather than of the extension.
  const starters = context.pages().filter((p) => p !== guide);
  const page = await context.newPage();
  await Promise.all(starters.map((p) => p.close()));

  return { context, worker, extensionId, page, guide };
}

// Options for launch that load a second copy of the extension. To a page, the two are
// what an old and an updated version are: scripts that cannot see each other. The copy is
// called "older". With { deaf: true } it is like 3.3.0, which does not listen for a newer one.
export async function twoCopies({ deaf = false } = {}) {
  const copy = path.join(await mkdtemp(path.join(tmpdir(), "clean-view-")), "extension");
  await cp(process.env.OLDER_EXTENSION || EXTENSION_DIR, copy, { recursive: true });
  const change = async (file, from, to) => {
    const text = await readFile(path.join(copy, file), "utf8");
    if (!text.includes(from)) throw new Error(`${file} no longer has: ${from}`);
    await writeFile(path.join(copy, file), text.replace(from, to));
  };
  await change("manifest.json", '"name": "Clean View for Google Meet"', '"name": "older"');
  if (deaf && !process.env.OLDER_EXTENSION) await change("content.js", "document.addEventListener(EVENT_REPLACE, destroy);", "");
  const both = `${EXTENSION_DIR},${copy}`;
  return { extraArgs: [`--disable-extensions-except=${both}`, `--load-extension=${both}`] };
}

// Press a key of a keyboard that is set to another alphabet: the letter it sends, and its place.
export async function pressForeignKey(page, letter, code) {
  const session = await page.context().newCDPSession(page);
  const key = { key: letter, code, windowsVirtualKeyCode: code.charCodeAt(code.length - 1) };
  await session.send("Input.dispatchKeyEvent", { type: "keyDown", text: letter, ...key });
  await session.send("Input.dispatchKeyEvent", { type: "keyUp", ...key });
  await session.detach();
}

// What has the keyboard focus: "bar: <button>" in clean view's own controls, or the id or label in Meet.
export function focused(page) {
  return page.evaluate(() => {
    const node = document.activeElement;
    const inside = node.shadowRoot && node.shadowRoot.activeElement;
    return inside ? "bar: " + inside.getAttribute("aria-label") : node.id || node.getAttribute("aria-label") || node.tagName;
  });
}

// Same as pressing Alt+Shift+H: on the Meet tab by default, or on whichever
// tab is in front with { active: true }.
export function pressShortcut(worker, { active = false } = {}) {
  return worker.evaluate(async (useActive) => {
    const [tab] = await chrome.tabs.query(useActive ? { active: true } : { url: "https://meet.google.com/*" });
    return toggle(tab);
  }, active);
}

export function meetTabId(worker) {
  return worker.evaluate(async () => (await chrome.tabs.query({ url: "https://meet.google.com/*" }))[0].id);
}

// The id of the newest tab that is not Meet (the extension cannot see its address).
export function otherTabId(worker) {
  return worker.evaluate(async () => {
    const tabs = await chrome.tabs.query({});
    return tabs.filter((t) => !t.url).sort((a, b) => b.id - a.id)[0].id;
  });
}

// What the page script says about itself: the same answer the menu gets.
export function pageState(worker) {
  return worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: "https://meet.google.com/*" });
    return chrome.tabs.sendMessage(tab.id, { type: "get" });
  });
}

export function toolbarTitle(worker) {
  return worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: "https://meet.google.com/*" });
    return chrome.action.getTitle({ tabId: tab.id });
  });
}

export function windowState(worker) {
  return worker.evaluate(async () => (await chrome.windows.getLastFocused()).state);
}

// Open the popup as a normal tab, acting on the tab with the given id.
export async function openPopup(context, extensionId, tabId) {
  const popup = await context.newPage();
  await popup.setViewportSize({ width: 328, height: 700 });
  await popup.goto(`chrome-extension://${extensionId}/popup/popup.html?tab=${tabId}`);
  await popup.locator("body.ready").waitFor();
  return popup;
}

// What clean view looks like right now, read from the page.
export function view(page) {
  return page.evaluate(() => {
    const hosts = document.querySelectorAll("#meet-clean-view");
    const host = hosts[0];
    if (!host) return { on: false, hosts: 0 };
    const root = host.shadowRoot;
    const stage = root.querySelector(".stage");
    const video = root.querySelector("video");
    const box = host.getBoundingClientRect();
    const stageBox = stage.getBoundingClientRect();
    const coverBox = root.querySelector(".cover").getBoundingClientRect();
    const button = (action) => root.querySelector(`[data-action="${action}"]`);
    const label = (action) => button(action).getAttribute("aria-label");
    const pressed = (action) => button(action).getAttribute("aria-pressed") === "true";
    return {
      on: !root.querySelector(".frame").classList.contains("leaving"),
      hosts: hosts.length,
      waiting: stage.classList.contains("waiting"),
      awake: stage.classList.contains("awake"),
      streamId: video.srcObject ? video.srcObject.id : null,
      playing: video.videoWidth > 0 && !video.paused,
      objectFit: getComputedStyle(video).objectFit,
      // How far the picture is zoomed in, and the box that clips it.
      zoom: Math.round(new DOMMatrix(getComputedStyle(video).transform).a * 100) / 100,
      clip: (() => {
        const b = root.querySelector(".view").getBoundingClientRect();
        return { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
      })(),
      width: box.width,
      height: box.height,
      stage: { left: stageBox.left, top: stageBox.top, right: stageBox.right, bottom: stageBox.bottom },
      // Some of Meet is left uncovered: the black is smaller than the window.
      holes: coverBox.width < box.width || coverBox.height < box.height,
      display: getComputedStyle(host).display,
      opacity: getComputedStyle(host).opacity,
      nextHidden: button("next").hidden,
      toast: root.querySelector(".toast").textContent,
      fullscreen: matchMedia("(display-mode: fullscreen)").matches,
      fullscreenLabel: label("fullscreen"),
      fitLabel: label("fit"),
      chatOn: pressed("chat"),
      controlsOn: pressed("controls"),
      peopleOn: pressed("people"),
      // Where the picture itself is drawn (inside its black bars), and where each bubble is.
      picture: (() => {
        const b = video.getBoundingClientRect();
        if (!video.videoWidth || getComputedStyle(video).objectFit === "cover") return { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
        const w = Math.min(b.width, (b.height * video.videoWidth) / video.videoHeight);
        const h = (w * video.videoHeight) / video.videoWidth;
        const left = b.left + (b.width - w) / 2;
        const top = b.top + (b.height - h) / 2;
        return { left, top, right: left + w, bottom: top + h };
      })(),
      bubbles: [...root.querySelectorAll(".faces:not([hidden]) .person:not([hidden])")].map((node) => {
        const b = node.getBoundingClientRect();
        return { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
      }),
      // The bubbles for the other people: whose stream or picture each one shows.
      people: root.querySelector(".faces").hidden
        ? []
        : [...root.querySelectorAll(".person:not([hidden])")].map((node) => {
            const video = node.querySelector("video");
            const image = node.querySelector("img");
            return { name: node.getAttribute("aria-label"), stream: video && video.srcObject ? video.srcObject.id : null, picture: !!(image && image.naturalWidth), text: video || image ? "" : node.textContent };
          }),
      poppedOut: !!root.pictureInPictureElement,
      fontFamily: getComputedStyle(stage).fontFamily,
      titleColor: getComputedStyle(root.querySelector(".empty-title")).color,
      toastColor: getComputedStyle(root.querySelector(".toast")).color,
    };
  });
}

// Which part of the page is on top at a point: "clean" (the black layer) or the
// id of the Meet element showing through.
export function topAt(page, x, y) {
  return page.evaluate(
    ([px, py]) => {
      const hit = document.elementFromPoint(px, py);
      if (!hit) return null;
      if (hit.id === "meet-clean-view") return "clean";
      const owner = hit.closest("[id]");
      return owner ? owner.id : hit.tagName.toLowerCase();
    },
    [x, y]
  );
}

// The text of the note clean view shows at the top of the Meet page, if any.
export function noteText(page) {
  return page.evaluate(() => {
    const host = document.getElementById("meet-clean-view-note");
    return host ? host.shadowRoot.querySelector(".note-text").textContent : null;
  });
}
