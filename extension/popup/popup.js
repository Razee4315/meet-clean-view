// The popup has three faces, picked by where it was opened:
//   on a Google Meet tab           -> switches for what stays on screen
//   elsewhere, with a call open    -> "Share this tab to Meet" (no Chrome bar)
//   elsewhere, with no call        -> what this is and how to start

const MEET = "https://meet.google.com/";
const CALL = /^https:\/\/meet\.google\.com\/[a-z]{3,}-[a-z]{3,}-[a-z]{3,}/;

const $ = (id) => document.getElementById(id);
const isMeet = (url) => typeof url === "string" && url.startsWith(MEET);

function show(viewId) {
  $(viewId).hidden = false;
  document.body.classList.add("ready");
}

// ---- 1. switches on a Meet tab ---------------------------------------------------

const SWITCHES = { "sw-on": "on", "sw-chat": "chat", "sw-controls": "controls", "sw-fullscreen": "fullscreen", "sw-fill": "fill" };

// Messages go through the background worker, which loads the page script first
// if this Meet tab was opened before the extension was installed or updated.
const askPage = (tabId, message) => chrome.runtime.sendMessage({ type: "ask", tabId, message });

function render(state) {
  if (!state || !state.settings) return;
  const values = { on: state.on, ...state.settings };
  for (const [id, key] of Object.entries(SWITCHES)) $(id).setAttribute("aria-checked", String(!!values[key]));

  $("master-status").textContent = !state.on
    ? "Only the shared screen"
    : state.screen
      ? "On. Meet is still running underneath."
      : "On. Waiting for a screen share.";

  $("hint-chat").textContent =
    state.settings.chat && !state.chatOpen ? "Open the chat in Meet: Ctrl + Alt + C" : "Meet's chat, beside the screen";
  $("hint-chat").classList.toggle("warn", state.settings.chat && !state.chatOpen && state.on);
}

async function controls(tab) {
  show("view-controls");
  const refresh = () => askPage(tab.id, { type: "get" }).then(render, () => {});
  for (const [id, key] of Object.entries(SWITCHES)) {
    $(id).addEventListener("click", async (e) => {
      e.preventDefault();
      const turnOn = $(id).getAttribute("aria-checked") !== "true";
      $(id).setAttribute("aria-checked", String(turnOn)); // answer the click at once
      render(await askPage(tab.id, { type: "set", patch: { [key]: turnOn } }).catch(() => null));
    });
  }
  await refresh();
  setInterval(refresh, 1000); // follows the chat opening, a share starting, F11...
}

// ---- 2. share this tab to the call -------------------------------------------------

const SHARE_ERRORS = {
  NotAllowedError: "Chrome did not allow this tab to be shared.",
  "no-answer": "Meet did not answer. Reload the Meet tab and try again.",
};

function share(tab, meetTab) {
  show("view-share");
  $("share").addEventListener("click", async () => {
    const fail = (text) => {
      $("share-error").textContent = text;
      $("share-error").hidden = false;
      $("share").disabled = false;
    };
    $("share").disabled = true;
    $("share-error").hidden = true;
    try {
      const ready = await chrome.runtime.sendMessage({ type: "prepare-share", meetTabId: meetTab.id });
      if (!ready || !ready.ok) return fail(SHARE_ERRORS["no-answer"]);

      // Only valid for a few seconds, so it is asked for last.
      let streamId;
      try {
        streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id, consumerTabId: meetTab.id });
      } catch {
        return fail("Chrome can't share this page. Pages like New Tab and Settings are off limits.");
      }

      const sent = await chrome.runtime.sendMessage({ type: "share", meetTabId: meetTab.id, streamId });
      if (!sent || !sent.ok) return fail(SHARE_ERRORS[sent && sent.error] || "Sharing could not start. Try again.");
      window.close();
    } catch {
      fail("Sharing could not start. Try again.");
    }
  });
}

// ---- 3. help ---------------------------------------------------------------------

function help() {
  show("view-help");
  $("open-meet").addEventListener("click", () => {
    chrome.tabs.create({ url: MEET });
    window.close();
  });
  $("change-shortcut").addEventListener("click", () => {
    chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
    window.close();
  });
}

// ---- start ------------------------------------------------------------------------

async function start() {
  // Tests open this page in a normal tab and name the tab it should act on.
  const asked = Number(new URLSearchParams(location.search).get("tab"));
  let tab;
  try {
    tab = asked ? await chrome.tabs.get(asked) : (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  } catch {}

  if (tab && isMeet(tab.url)) return controls(tab);

  let calls = [];
  try {
    calls = (await chrome.tabs.query({ url: MEET + "*" })).filter((t) => CALL.test(t.url || ""));
  } catch {}
  if (tab && calls.length) return share(tab, calls[0]);

  help();
}

start();
