// The popup only appears on tabs that are not Google Meet. If it ever opens on
// a Meet tab (the button was clicked before the background worker caught up),
// it turns clean view on and closes itself straight away.

const MEET = "https://meet.google.com/";

async function start() {
  let tab;
  try {
    [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  } catch {}

  if (tab && typeof tab.url === "string" && tab.url.startsWith(MEET)) {
    try {
      await chrome.runtime.sendMessage({ type: "toggleTab", tabId: tab.id });
    } catch {}
    window.close();
    return;
  }

  document.body.classList.add("ready");
}

document.getElementById("open-meet").addEventListener("click", () => {
  chrome.tabs.create({ url: MEET });
  window.close();
});

document.getElementById("change-shortcut").addEventListener("click", () => {
  chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
  window.close();
});

start();
