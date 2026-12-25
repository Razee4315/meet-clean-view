// The popup has three faces, picked by where it was opened:
//   on a Google Meet tab           -> switches for what stays on screen
//   elsewhere, with a call open    -> "Share this tab to Meet" (no Chrome bar)
//   elsewhere, with no call        -> what this is and how to start

const MEET = "https://meet.google.com/";
const CALL = /^https:\/\/meet\.google\.com\/[a-z]{3,}-[a-z]{3,}-[a-z]{3,}/;

const CHAT_KEYS = /^Mac/.test(navigator.platform) ? "Ctrl + \u2318 + C" : "Ctrl + Alt + C"; // Meet's own

const $ = (id) => document.getElementById(id);
const isMeet = (url) => typeof url === "string" && url.startsWith(MEET);

function show(viewId) {
  $(viewId).hidden = false;
  document.body.classList.add("ready");
}

// ---- 1. switches on a Meet tab ---------------------------------------------------

const SWITCHES = { "sw-on": "on", "sw-chat": "chat", "sw-people": "people", "sw-controls": "controls", "sw-fullscreen": "fullscreen", "sw-fill": "fill" };

// Messages go through the background worker, which loads the page script first
// if this Meet tab was opened before the extension was installed or updated.
// A page that cannot answer (offline, crashed, stuck) counts as no answer after a while.
const NO_ANSWER_MS = 4000;
const askPage = (tabId, message) =>
  Promise.race([
    chrome.runtime.sendMessage({ type: "ask", tabId, message }).catch(() => null),
    new Promise((resolve) => setTimeout(resolve, NO_ANSWER_MS, null)),
  ]);

function render(state) {
  // Nobody there: say so, and don't let the switches pretend.
  const answered = !!(state && state.settings);
  $("no-answer").hidden = answered;
  $("caption").hidden = !answered;
  for (const id of Object.keys(SWITCHES)) $(id).disabled = !answered;
  if (!answered) {
    $("sw-on").setAttribute("aria-checked", "false");
    return;
  }
  const { on, settings } = state;
  const values = { on, ...settings };
  for (const [id, key] of Object.entries(SWITCHES)) $(id).setAttribute("aria-checked", String(!!values[key]));
  $("master-label").textContent = on ? "Clean view is on" : "Turn on clean view";

  // One line under the picture: what is (or will be) on screen, or what is missing.
  const kept = ["chat", "people", "controls"].filter((key) => settings[key]).map((key) => (key === "controls" ? "call buttons" : key));
  const list = kept.length ? `the screen${kept.length > 1 ? ", " + kept.slice(0, -1).join(", ") : ""} and ${kept[kept.length - 1]}` : "only the screen";
  // Clean view opens Meet's chat by itself. This is for when it could not.
  const chatMissing = on && settings.chat && !state.chatShown;
  let text = `Will show ${list}`;
  if (!on && !state.inCall) text = "Join a call first, then turn it on here";
  else if (chatMissing && state.chatOpen) text = "Make the window wider to fit the chat";
  else if (chatMissing) text = `Chat is closed in Meet. Open it with ${CHAT_KEYS}`;
  else if (on && !state.screen) text = "On. Waiting for someone to share their screen";
  else if (on && settings.people && !state.peopleCount) text = `Showing ${list}. Nobody else is in view yet`;
  else if (on) text = `Showing ${list}`;
  $("caption").textContent = text;
  $("caption").classList.toggle("warn", chatMissing || (!on && !state.inCall));

  drawPreview(state, chatMissing);
}

// The small picture of the browser window. Its pieces are moved here, in the
// same way clean view lays out the real page, and CSS animates the change.
const PREVIEW = { width: 296, height: 148, chrome: 14, chat: 82, bar: 28 };

function drawPreview(state, chatMissing) {
  const { on, settings } = state;
  const full = on && settings.fullscreen;
  const pv = $("preview");
  pv.classList.toggle("on", on);
  pv.classList.toggle("full", full);
  pv.classList.toggle("chat", on && settings.chat);
  pv.classList.toggle("chat-closed", chatMissing);
  pv.classList.toggle("bar", on && settings.controls);
  pv.classList.toggle("people", on && settings.people);

  const width = PREVIEW.width;
  const height = PREVIEW.height - (full ? 0 : PREVIEW.chrome);
  let screen = { x: 10, y: 22, w: 212, h: height - 54 }; // a tile in Meet's own layout
  if (on) {
    const w = width - (settings.chat ? PREVIEW.chat : 0);
    const h = height - (settings.controls ? PREVIEW.bar : 0);
    // The people bubbles sit beside the picture, never on it: the same rule as in clean view.
    const STRIP = 16;
    const shown = (W, H) => (settings.fill ? W * H : Math.min(W, (H * 16) / 9) * Math.min(H, (W * 9) / 16));
    let row = false;
    let top = 0;
    let right = 0;
    if (settings.people) {
      const same = (a) => Math.abs(a - shown(w, h)) < 1;
      if (same(shown(w, h - 2 * STRIP))) row = true;
      else if (same(shown(w - 2 * STRIP, h))) row = false;
      else if (shown(w, h - STRIP) > shown(w - STRIP, h)) [row, top] = [true, STRIP];
      else right = STRIP;
    }
    const [aw, ah] = [w - right, h - top];
    const fitW = Math.min(aw, (ah * 16) / 9);
    screen = settings.fill ? { x: 0, y: top, w: aw, h: ah } : { x: (aw - fitW) / 2, y: top + (ah - (fitW * 9) / 16) / 2, w: fitW, h: (fitW * 9) / 16 };
    place($("pv-chat"), { x: w + 4, y: 4, w: PREVIEW.chat - 8, h: h - 8 });
    place($("pv-people"), { x: w - 13, y: 3, w: 10, h: 10 });
    $("pv-people").classList.toggle("row", row);
  }
  place($("pv-screen"), screen);
}

function place(node, box) {
  node.style.left = box.x + "px";
  node.style.top = box.y + "px";
  node.style.width = box.w + "px";
  node.style.height = box.h + "px";
}

async function controls(tab) {
  const refresh = () => askPage(tab.id, { type: "get" }).then(render);
  for (const [id, key] of Object.entries(SWITCHES)) {
    $(id).addEventListener("click", async (e) => {
      e.preventDefault();
      const turnOn = $(id).getAttribute("aria-checked") !== "true";
      $(id).setAttribute("aria-checked", String(turnOn)); // answer the click at once
      render(await askPage(tab.id, { type: "set", patch: { [key]: turnOn } }));
    });
  }
  $("reload-meet").addEventListener("click", () => {
    chrome.tabs.reload(tab.id);
    window.close();
  });
  // Open with the switches as they are, not with all of them off and then jumping. A page
  // that is slow to answer does not hold the menu back.
  const first = refresh();
  await Promise.race([first, new Promise((resolve) => setTimeout(resolve, 300))]);
  show("view-controls");
  requestAnimationFrame(() => requestAnimationFrame(() => $("view-controls").classList.add("live")));
  await first;
  setInterval(refresh, 1000); // follows the chat opening, a share starting, F11...
}

// The keys that turn clean view on and off, as they are set in Chrome right now.
async function shortcutKeys() {
  const all = await chrome.commands.getAll();
  const { shortcut = "" } = all.find((c) => c.name === "toggle-clean-view") || {};
  const keys = shortcut.includes("+") ? shortcut.split("+") : [...shortcut]; // on a Mac: "⌥⇧H"
  $("shortcut").hidden = !keys.length;
  $("no-shortcut").hidden = !!keys.length;
  $("shortcut").replaceChildren(...keys.map((key) => Object.assign(document.createElement("kbd"), { textContent: key })), " turns it on and off");
}

// The guide: the page that opens once, right after installing. And Chrome's page for shortcut keys.
function links() {
  for (const link of document.querySelectorAll(".shortcuts")) {
    link.addEventListener("click", () => {
      chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
      window.close();
    });
  }
  for (const link of document.querySelectorAll(".guide")) {
    link.addEventListener("click", () => {
      chrome.tabs.create({ url: chrome.runtime.getURL("welcome/welcome.html") });
      window.close();
    });
  }
}

// ---- 2. share this tab to the call -------------------------------------------------

const SHARE_ERRORS = {
  NotAllowedError: "Chrome did not allow this tab to be shared.",
  "no-answer": "Meet did not answer. Reload the Meet tab and try again.",
};

function share(tab, meetTab) {
  show("view-share");
  $("go-to-call").addEventListener("click", async () => {
    await chrome.tabs.update(meetTab.id, { active: true });
    await chrome.windows.update(meetTab.windowId, { focused: true }).catch(() => {});
    window.close();
  });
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
      } catch (err) {
        // Chrome gives a tab away only once at a time.
        if (/active stream/i.test((err && err.message) || "")) return fail("This tab is already being shared. To start again, stop sharing in Meet first.");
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
}

// ---- start ------------------------------------------------------------------------

async function start() {
  links();
  shortcutKeys().catch(() => {});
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
    // With more than one call open: the one you can hear, then the one you were in last.
    calls.sort((a, b) => !!b.audible - !!a.audible || (b.lastAccessed || 0) - (a.lastAccessed || 0));
  } catch {}
  if (tab && calls.length) return share(tab, calls[0]);

  help();
}

start();
