// Clean View for Google Meet: background worker.
//
// The toolbar button always opens the popup. This worker does the jobs a page
// or popup cannot do itself: the toolbar icon, the Alt+Shift+H shortcut, real
// full screen for the browser window, and handing a captured tab to Meet.

const MEET = "https://meet.google.com/";

const TITLE_OFF = "Clean View";
const TITLE_ON = "Clean View is on";

const isMeet = (url) => typeof url === "string" && url.startsWith(MEET);

const iconSet = (state) => ({
  16: `icons/${state}-16.png`,
  32: `icons/${state}-32.png`,
  48: `icons/${state}-48.png`,
  128: `icons/${state}-128.png`,
});

// Toolbar icon: outlined screen when off, lit screen when on.
function paint(tabId, on) {
  chrome.action.setIcon({ tabId, path: iconSet(on ? "on" : "off") }).catch(() => {});
  chrome.action.setTitle({ tabId, title: on ? TITLE_ON : TITLE_OFF }).catch(() => {});
}

// ---- reaching the Meet page -------------------------------------------------

// Talk to the page script, loading it first if the tab was open before the
// extension was installed or updated.
async function ask(tabId, message) {
  try {
    return await chrome.tabs.sendMessage(tabId, message);
  } catch {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
    return chrome.tabs.sendMessage(tabId, message);
  }
}

async function toggle(tab) {
  if (!tab || !tab.id || !isMeet(tab.url)) return { meet: false, on: false };
  const res = await ask(tab.id, { type: "toggle" });
  return { meet: true, on: !!(res && res.on) };
}

// ---- full screen --------------------------------------------------------------

// Real browser full screen (like F11): no tabs, no address bar. The state the
// window had before is remembered so leaving puts it back, together with the
// tab that asked for it.
const savedKey = (windowId) => "window-" + windowId;

async function setFullscreen(windowId, tabId, { on = false, onlyIfOurs = false, takeOver = false } = {}) {
  const key = savedKey(windowId);
  const win = await chrome.windows.get(windowId);
  const saved = (await chrome.storage.session.get(key))[key];
  if (on) {
    if (win.state !== "fullscreen") {
      await chrome.storage.session.set({ [key]: { state: win.state, tabId } });
      await chrome.windows.update(windowId, { state: "fullscreen" });
    } else if (takeOver && !saved) {
      // Updated in the middle of a call: what the window was before is forgotten, but it still has to go back.
      await chrome.storage.session.set({ [key]: { state: "normal", tabId } });
    }
    return;
  }
  // The user pressed F11 themselves, or another Meet tab in this window is being watched: leave it alone.
  if (onlyIfOurs && !(saved && saved.tabId === tabId)) return;
  await chrome.storage.session.remove(key);
  if (win.state !== "fullscreen") return;
  await chrome.windows.update(windowId, { state: (saved && saved.state) || "normal" });
}

// A Meet tab that may have had the window in full screen is gone, or shows another page now.
const giveBackWindow = (windowId, tabId) => setFullscreen(windowId, tabId, { onlyIfOurs: true });

// ---- sharing a tab without Chrome's bar ---------------------------------------

async function hookIsLoaded(tabId) {
  const res = await ask(tabId, { type: "hook?" });
  return !!(res && res.hook);
}

// Make sure the Meet tab can receive a captured tab. Called before the popup
// asks Chrome for the capture, because that capture is only valid for seconds.
async function prepareShare(meetTabId) {
  if (await hookIsLoaded(meetTabId)) return { ok: true };
  await chrome.scripting.executeScript({ target: { tabId: meetTabId }, files: ["hook.js"], world: "MAIN" });
  return { ok: await hookIsLoaded(meetTabId) };
}

async function share(meetTabId, streamId) {
  const res = await ask(meetTabId, { type: "share-id", id: streamId });
  if (!res || !res.ok) return { ok: false, error: (res && res.error) || "no-answer" };
  const tab = await chrome.tabs.update(meetTabId, { active: true });
  await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
  return { ok: true };
}

// ---- events -------------------------------------------------------------------

// Right after installing, show the short guide: pin the icon, join a call, turn it on.
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === "install") chrome.tabs.create({ url: chrome.runtime.getURL("welcome/welcome.html") }).catch(() => {});
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "toggle-clean-view") return;
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  toggle(tab).catch(() => {});
});

// A tab has finished loading. Meet also changes its own address in the middle of a call,
// which Chrome reports in the same way although no page was loaded, so the page is asked.
chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  if (info.status !== "complete") return;
  const meet = isMeet(tab.url);
  const state = meet ? await chrome.tabs.sendMessage(tabId, { type: "get" }).catch(() => null) : null;
  const on = !!(state && state.on);
  if (meet) paint(tabId, on);
  if (!on) giveBackWindow(tab.windowId, tabId).catch(() => {});
});

chrome.tabs.onRemoved.addListener((tabId, info) => {
  if (!info.isWindowClosing) giveBackWindow(info.windowId, tabId).catch(() => {});
});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || typeof msg.type !== "string") return;
  const answer = (promise) => {
    promise.then(reply, (err) => reply({ ok: false, error: String((err && err.message) || err) }));
    return true;
  };

  switch (msg.type) {
    // From the Meet page.
    case "state":
      if (sender.tab) paint(sender.tab.id, !!msg.on);
      return;
    case "window":
      if (sender.tab) return answer(setFullscreen(sender.tab.windowId, sender.tab.id, { on: !!msg.fullscreen, onlyIfOurs: !!msg.onlyIfOurs, takeOver: !!msg.takeOver }).then(() => ({ ok: true })));
      return;

    // From the popup.
    case "ask":
      return answer(ask(msg.tabId, msg.message));
    case "prepare-share":
      return answer(prepareShare(msg.meetTabId));
    case "share":
      return answer(share(msg.meetTabId, msg.streamId));
  }
});
