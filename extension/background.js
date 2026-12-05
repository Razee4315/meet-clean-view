// Clean View for Google Meet: background worker.
//
// On a Meet tab the toolbar button (or Alt+Shift+H) toggles clean view directly.
// On any other tab the same button opens a small help popup instead.

const MEET = "https://meet.google.com/";
const POPUP = "popup/popup.html";

const TITLE_OFF = "Clean View: show only the shared screen (Alt+Shift+H)";
const TITLE_ON = "Clean View is on. Click to bring Meet back.";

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

// Meet tabs get no popup, so a click reaches action.onClicked below.
function syncPopup(tab) {
  if (!tab || !tab.id) return;
  chrome.action.setPopup({ tabId: tab.id, popup: isMeet(tab.url) ? "" : POPUP }).catch(() => {});
}

async function syncAllMeetTabs() {
  const tabs = await chrome.tabs.query({ url: MEET + "*" });
  tabs.forEach(syncPopup);
}

async function toggle(tab) {
  if (!tab || !tab.id || !isMeet(tab.url)) return { meet: false, on: false };
  syncPopup(tab);
  let res;
  try {
    res = await chrome.tabs.sendMessage(tab.id, { type: "toggle" });
  } catch {
    // The tab was open before the extension was installed or updated.
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
    res = await chrome.tabs.sendMessage(tab.id, { type: "toggle" });
  }
  const on = !!(res && res.on);
  paint(tab.id, on);
  return { meet: true, on };
}

chrome.action.onClicked.addListener(toggle);
chrome.runtime.onInstalled.addListener(syncAllMeetTabs);
chrome.runtime.onStartup.addListener(syncAllMeetTabs);

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (info.status === "loading") {
    // A fresh page load always starts with clean view off.
    paint(tabId, false);
    syncPopup(tab);
  } else if (info.url) {
    syncPopup(tab);
  }
});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg) return;
  // The page closed clean view itself (Esc or the "Back to Meet" button).
  if (msg.type === "state" && sender.tab) {
    paint(sender.tab.id, !!msg.on);
    return;
  }
  // The popup opened on a Meet tab before the popup was switched off for it.
  if (msg.type === "toggleTab" && Number.isInteger(msg.tabId)) {
    chrome.tabs
      .get(msg.tabId)
      .then(toggle)
      .then(reply, () => reply({ meet: false, on: false }));
    return true;
  }
});
