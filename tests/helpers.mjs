// Shared test plumbing: start Chromium with the real extension loaded, and serve
// a fake Meet page at https://meet.google.com/ so the extension treats it as Meet.
import { chromium } from "@playwright/test";
import { readFile } from "node:fs/promises";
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

export async function launch({ viewport = { width: 1280, height: 720 } } = {}) {
  const fakeMeet = await readFile(path.join(here, "fake-meet.html"), "utf8");

  const context = await chromium.launchPersistentContext("", {
    channel: "chromium", // the full browser in new headless mode, which runs extensions
    headless: !process.env.HEADED,
    viewport,
    args: [
      `--disable-extensions-except=${EXTENSION_DIR}`,
      `--load-extension=${EXTENSION_DIR}`,
      "--autoplay-policy=no-user-gesture-required",
    ],
  });

  await context.route("https://meet.google.com/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      headers: { "content-security-policy": MEET_CSP },
      body: fakeMeet,
    })
  );
  await context.route("https://example.com/**", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<title>Other</title><h1>Not Meet</h1>" })
  );

  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent("serviceworker");
  const extensionId = new URL(worker.url()).host;

  // Work in a fresh tab: the tab a persistent browser starts with can never go
  // full screen, which is a quirk of the test tool rather than of the extension.
  const starters = context.pages();
  const page = await context.newPage();
  await Promise.all(starters.map((p) => p.close()));

  return { context, worker, extensionId, page };
}

// Same as clicking the toolbar button (or pressing Alt+Shift+H): on the Meet tab
// by default, or on whichever tab is in front with { active: true }.
export function clickToolbarButton(worker, { active = false } = {}) {
  return worker.evaluate(async (useActive) => {
    const [tab] = await chrome.tabs.query(useActive ? { active: true } : { url: "https://meet.google.com/*" });
    return toggle(tab);
  }, active);
}

export function toolbarTitle(worker) {
  return worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: "https://meet.google.com/*" });
    return chrome.action.getTitle({ tabId: tab.id });
  });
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
    const label = (action) => root.querySelector(`[data-action="${action}"]`).getAttribute("aria-label");
    return {
      on: !stage.classList.contains("leaving"),
      hosts: hosts.length,
      waiting: stage.classList.contains("waiting"),
      awake: stage.classList.contains("awake"),
      streamId: video.srcObject ? video.srcObject.id : null,
      playing: video.videoWidth > 0 && !video.paused,
      objectFit: getComputedStyle(video).objectFit,
      width: box.width,
      height: box.height,
      display: getComputedStyle(host).display,
      opacity: getComputedStyle(host).opacity,
      nextHidden: root.querySelector('[data-action="next"]').hidden,
      toast: root.querySelector(".toast").textContent,
      fullscreen: document.fullscreenElement === host,
      fullscreenLabel: label("fullscreen"),
      fitLabel: label("fit"),
      poppedOut: !!root.pictureInPictureElement,
      fontFamily: getComputedStyle(stage).fontFamily,
      titleColor: getComputedStyle(root.querySelector(".empty-title")).color,
      toastColor: getComputedStyle(root.querySelector(".toast")).color,
    };
  });
}
