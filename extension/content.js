// Clean View for Google Meet: the page side.
//
// Clean view is a black layer over the whole Meet page that plays a copy of the
// shared screen. Meet keeps running untouched underneath, so leaving clean view
// brings every button back exactly as it was.
(() => {
  // Loading this file twice (for example after the extension updates) replaces
  // the old copy instead of stacking a second one on top.
  if (window.__meetCleanView && window.__meetCleanView.destroy) {
    try {
      window.__meetCleanView.destroy();
    } catch {}
  }

  const HOST_ID = "meet-clean-view";
  const SVG_NS = "http://www.w3.org/2000/svg";
  const IDLE_MS = 2600; // controls fade this long after the mouse stops
  const INTRO_MS = 4200; // ...but stay longer right after turning on
  const TICK_MS = 500;

  // Colours and type live on .stage, not :host: the host element is reset with
  // "all: initial" (so Meet's styles can't touch it), which would wipe them out.
  const CSS = `
    .stage {
      --cream: #fff1d6;
      --mauve: #c9aebb;
      --amber: #ffbe3d;
      --plum: #1f0a17;
      --glass: rgba(38, 14, 29, 0.74);
      --line: rgba(255, 228, 196, 0.14);
      font-family: "Clean View Bricolage", "Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif;
      font-size: 14px;
      line-height: 1.3;
      color: var(--cream);
      -webkit-font-smoothing: antialiased;
    }
    *, *::before, *::after { box-sizing: border-box; }

    .stage {
      position: absolute;
      inset: 0;
      overflow: hidden;
      background: #000;
      cursor: none;
      user-select: none;
      animation: dim 0.16s ease-out both;
    }
    .stage.awake { cursor: default; }
    .stage.leaving { animation: lift 0.16s ease-in both; pointer-events: none; }

    .screen {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: contain;
      background: #000;
      animation: part 0.55s cubic-bezier(0.2, 0.8, 0.2, 1) 0.06s both;
    }
    .stage.fill .screen { object-fit: cover; }
    .stage.waiting .screen { visibility: hidden; }

    /* Nothing is being shared yet. */
    .empty {
      position: absolute;
      inset: 0;
      display: none;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 24px;
      text-align: center;
      background: radial-gradient(52% 46% at 50% 40%, rgba(255, 190, 61, 0.1), transparent 72%), #000;
    }
    .stage.waiting .empty { display: flex; }
    .unlit {
      width: 136px;
      height: 86px;
      margin-bottom: 30px;
      border: 2px solid rgba(255, 190, 61, 0.6);
      border-radius: 14px;
      box-shadow: 0 0 64px rgba(255, 190, 61, 0.22), inset 0 0 34px rgba(255, 190, 61, 0.1);
      animation: breathe 2.8s ease-in-out infinite;
    }
    .empty-title {
      margin: 0;
      font-size: clamp(22px, 2.5vw, 34px);
      font-weight: 700;
      letter-spacing: -0.02em;
    }
    .empty-sub {
      margin: 10px 0 0;
      max-width: 34ch;
      font-size: 15px;
      color: var(--mauve);
    }

    /* Short messages at the top. */
    .toast {
      position: absolute;
      top: 28px;
      left: 50%;
      padding: 9px 16px;
      border: 1px solid var(--line);
      border-radius: 999px;
      background: var(--glass);
      backdrop-filter: blur(22px) saturate(1.4);
      font-size: 14px;
      font-weight: 600;
      white-space: nowrap;
      opacity: 0;
      transform: translate(-50%, -10px);
      transition: opacity 0.18s ease, transform 0.28s cubic-bezier(0.2, 0.9, 0.3, 1.2);
      pointer-events: none;
    }
    .toast.show { opacity: 1; transform: translate(-50%, 0); }

    /* The floating controls. */
    .dock {
      position: absolute;
      left: 50%;
      bottom: 28px;
      display: flex;
      align-items: center;
      gap: 2px;
      padding: 6px;
      border: 1px solid var(--line);
      border-radius: 999px;
      background: var(--glass);
      backdrop-filter: blur(22px) saturate(1.4);
      box-shadow: 0 18px 50px rgba(0, 0, 0, 0.55);
      opacity: 0;
      transform: translate(-50%, 14px);
      transition: opacity 0.2s ease, transform 0.32s cubic-bezier(0.2, 0.9, 0.3, 1.2);
      pointer-events: none;
    }
    .stage.awake .dock { opacity: 1; transform: translate(-50%, 0); pointer-events: auto; }

    .btn {
      all: unset;
      box-sizing: border-box;
      position: relative;
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      border-radius: 999px;
      color: var(--cream);
      cursor: pointer;
      transition: background 0.15s ease, color 0.15s ease, transform 0.12s ease;
    }
    .btn[hidden] { display: none; }
    .btn:hover { background: rgba(255, 241, 214, 0.12); }
    .btn:active { transform: scale(0.92); }
    .btn:focus-visible { outline: 2px solid var(--amber); outline-offset: 2px; }
    .btn[aria-pressed="true"] { color: var(--amber); }

    .btn.back {
      display: flex;
      gap: 8px;
      width: auto;
      padding: 0 18px 0 13px;
      background: var(--amber);
      color: var(--plum);
      font-size: 14px;
      font-weight: 700;
      letter-spacing: -0.005em;
      white-space: nowrap;
    }
    .btn.back:hover { background: #ffd070; }

    .sep { width: 1px; height: 22px; margin: 0 6px; background: var(--line); }

    svg {
      display: block;
      width: 20px;
      height: 20px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.9;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    svg .solid { fill: currentColor; stroke: none; }

    .tip {
      position: absolute;
      left: 50%;
      bottom: calc(100% + 14px);
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 7px 6px 11px;
      border: 1px solid var(--line);
      border-radius: 10px;
      background: var(--plum);
      color: var(--cream);
      font-size: 12.5px;
      font-weight: 500;
      letter-spacing: 0;
      white-space: nowrap;
      opacity: 0;
      transform: translate(-50%, 4px);
      transition: opacity 0.12s ease, transform 0.16s ease;
      pointer-events: none;
    }
    .btn:hover .tip, .btn:focus-visible .tip { opacity: 1; transform: translate(-50%, 0); }
    .key {
      display: grid;
      place-items: center;
      min-width: 20px;
      height: 20px;
      padding: 0 5px;
      border-radius: 6px;
      background: rgba(255, 241, 214, 0.14);
      font-size: 11px;
      font-weight: 700;
    }

    @keyframes dim { from { opacity: 0; } }
    @keyframes lift { to { opacity: 0; } }
    @keyframes part { from { clip-path: inset(0 50% 0 50%); } to { clip-path: inset(0 0 0 0); } }
    @keyframes breathe { 50% { opacity: 0.55; transform: scale(0.97); } }

    @media (prefers-reduced-motion: reduce) {
      .stage, .screen, .unlit { animation: none; }
      .dock, .toast, .tip, .btn { transition: none; }
    }
  `;

  // Icon outlines on a 24x24 grid. A leading "*" marks a filled shape.
  const ICONS = {
    back: ["M19 12H5", "M11 6l-6 6 6 6"],
    fill: ["M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z", "M10 12H7m0 0l2-2m-2 2l2 2", "M14 12h3m0 0l-2-2m2 2l-2 2"],
    fit: ["M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z", "M8 9.5h8v5H8z"],
    next: ["M17 3l3 3-3 3", "M4 11V9a3 3 0 0 1 3-3h13", "M7 21l-3-3 3-3", "M20 13v2a3 3 0 0 1-3 3H4"],
    pip: ["M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z", "*M12 11.5h6v4.5h-6z"],
    expand: ["M4 9V5a1 1 0 0 1 1-1h4", "M15 4h4a1 1 0 0 1 1 1v4", "M20 15v4a1 1 0 0 1-1 1h-4", "M9 20H5a1 1 0 0 1-1-1v-4"],
    shrink: ["M9 4v4a1 1 0 0 1-1 1H4", "M20 9h-4a1 1 0 0 1-1-1V4", "M15 20v-4a1 1 0 0 1 1-1h4", "M4 15h4a1 1 0 0 1 1 1v4"],
  };

  const KEYS = { escape: "exit", f: "fullscreen", z: "fit", n: "next", p: "pip" };

  let ui = null; // everything on screen while clean view is on
  let source = null; // the Meet <video> being copied
  let pinned = false; // true once the user picked a video with N
  let fill = false;
  let tickTimer = 0;
  let idleTimer = 0;
  let toastTimer = 0;
  let lastPointer = "";
  const captured = new WeakMap();

  // ---- small helpers -------------------------------------------------------

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function icon(name) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    for (const d of ICONS[name]) {
      const path = document.createElementNS(SVG_NS, "path");
      if (d[0] === "*") path.setAttribute("class", "solid");
      path.setAttribute("d", d[0] === "*" ? d.slice(1) : d);
      svg.append(path);
    }
    return svg;
  }

  function button(action, iconName, label, key) {
    const btn = el("button", "btn");
    btn.type = "button";
    btn.dataset.action = action;
    btn.setAttribute("aria-label", label);
    const pic = el("span", "pic");
    pic.append(icon(iconName));
    const tip = el("span", "tip");
    tip.append(el("span", "tip-label", label), el("span", "key", key));
    btn.append(pic, tip);
    return btn;
  }

  function relabel(btn, iconName, label, pressed) {
    btn.querySelector(".pic").replaceChildren(icon(iconName));
    btn.querySelector(".tip-label").textContent = label;
    btn.setAttribute("aria-label", label);
    if (pressed !== undefined) btn.setAttribute("aria-pressed", String(pressed));
  }

  function toast(text) {
    if (!ui) return;
    ui.toast.textContent = text;
    ui.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ui && ui.toast.classList.remove("show"), 1800);
  }

  function tellBackground(on) {
    try {
      chrome.runtime.sendMessage({ type: "state", on }).catch(() => {});
    } catch {}
  }

  // ---- finding the shared screen -------------------------------------------

  function streamFor(video) {
    if (video.srcObject instanceof MediaStream) return video.srcObject;
    if (!captured.has(video)) {
      try {
        captured.set(video, video.captureStream());
      } catch {
        captured.set(video, null);
      }
    }
    return captured.get(video);
  }

  function liveTrack(video) {
    const stream = streamFor(video);
    return stream ? stream.getVideoTracks().find((t) => t.readyState === "live") || null : null;
  }

  // Bigger on the page wins. A local screen capture gets a boost, a frozen
  // (muted) feed gets pushed down.
  function score(video) {
    const box = video.getBoundingClientRect();
    let points = Math.max(box.width * box.height, 1);
    const track = liveTrack(video);
    if (track) {
      if (track.muted) points *= 0.01;
      try {
        if (track.getSettings().displaySurface) points *= 4;
      } catch {}
    }
    return points;
  }

  function candidates() {
    const mine = ui ? ui.video : null;
    return [...document.querySelectorAll("video")]
      .filter((v) => v !== mine && v.videoWidth > 0 && liveTrack(v))
      .map((v) => ({ v, points: score(v) }))
      .sort((a, b) => b.points - a.points)
      .map((entry) => entry.v);
  }

  function show(video) {
    source = video;
    const stream = video ? streamFor(video) : null;
    if (ui.video.srcObject !== stream) {
      ui.video.srcObject = stream;
      if (stream) ui.video.play().catch(() => {});
    }
  }

  // Runs twice a second: follow the shared screen when Meet swaps, adds or ends it.
  function tick() {
    if (!ui) return;
    const list = candidates();
    ui.next.hidden = list.length < 2;

    if (source && !list.includes(source)) {
      source = null;
      pinned = false;
    }

    let want = source;
    if (!pinned) {
      const best = list[0] || null;
      if (!source) want = best;
      else if (best && best !== source && score(best) > score(source) * 1.25) want = best;
    }

    if (want !== source || (want ? streamFor(want) : null) !== ui.video.srcObject) show(want);
    ui.stage.classList.toggle("waiting", !ui.video.srcObject);
  }

  // ---- actions --------------------------------------------------------------

  function exit() {
    disable(true);
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else ui.host.requestFullscreen().catch(() => toast("Full screen isn't available here"));
  }

  function applyFit() {
    ui.stage.classList.toggle("fill", fill);
    relabel(ui.fit, fill ? "fit" : "fill", fill ? "Fit the whole picture" : "Fill the screen", fill);
  }

  function toggleFit() {
    fill = !fill;
    applyFit();
    toast(fill ? "Filling the screen" : "Showing the whole picture");
    try {
      chrome.storage.local.set({ fill }).catch(() => {});
    } catch {}
  }

  function nextVideo() {
    const list = candidates();
    if (list.length < 2) {
      toast(list.length ? "This is the only video right now" : "Nothing is being shared yet");
      return;
    }
    const index = (list.indexOf(source) + 1) % list.length;
    pinned = true;
    show(list[index]);
    ui.stage.classList.remove("waiting");
    toast(`Video ${index + 1} of ${list.length}`);
  }

  function togglePopOut() {
    if (ui.root.pictureInPictureElement) {
      document.exitPictureInPicture().catch(() => {});
      return;
    }
    if (!ui.video.srcObject) {
      toast("Nothing to pop out yet");
      return;
    }
    ui.video.requestPictureInPicture().catch(() => toast("Pop out isn't available here"));
  }

  const ACTIONS = { exit, fullscreen: toggleFullscreen, fit: toggleFit, next: nextVideo, pip: togglePopOut };

  // ---- showing and hiding the controls ---------------------------------------

  function wake(ms = IDLE_MS) {
    if (!ui) return;
    ui.stage.classList.add("awake");
    clearTimeout(idleTimer);
    idleTimer = setTimeout(rest, ms);
  }

  function rest() {
    if (!ui) return;
    // Stay up while the mouse is on the controls or a button has keyboard focus.
    if (ui.dock.matches(":hover") || ui.root.activeElement) {
      idleTimer = setTimeout(rest, 800);
      return;
    }
    ui.stage.classList.remove("awake");
  }

  function onPointerMove(e) {
    const at = e.screenX + "," + e.screenY;
    if (at === lastPointer) return; // the page moved under a still mouse
    lastPointer = at;
    wake();
  }

  function onKeyDown(e) {
    if (!ui || e.ctrlKey || e.metaKey || e.altKey) return; // Ctrl+D etc. still reach Meet
    const action = KEYS[(e.key || "").toLowerCase()];
    if (!action) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    if (action !== "exit") wake();
    ACTIONS[action]();
  }

  function onFullscreenChange() {
    if (!ui) return;
    const on = document.fullscreenElement === ui.host;
    relabel(ui.fullscreen, on ? "shrink" : "expand", on ? "Leave full screen" : "Full screen", on);
    wake();
  }

  // ---- turning clean view on and off -----------------------------------------

  function build() {
    const host = el("div");
    host.id = HOST_ID;
    // Set straight on the element so no rule in Meet's own styles can win.
    const pin = {
      all: "initial",
      position: "fixed",
      inset: "0",
      "z-index": "2147483647",
      display: "block",
      visibility: "visible",
      opacity: "1",
      "pointer-events": "auto",
    };
    for (const [prop, value] of Object.entries(pin)) host.style.setProperty(prop, value, "important");

    const root = host.attachShadow({ mode: "open" });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
    root.adoptedStyleSheets = [sheet];

    const stage = el("div", "stage waiting");

    const video = el("video", "screen");
    video.muted = true; // Meet keeps playing the sound; this copy is picture only.
    video.autoplay = true;
    video.playsInline = true;

    const empty = el("div", "empty");
    empty.append(
      el("div", "unlit"),
      el("p", "empty-title", "Waiting for a screen share"),
      el("p", "empty-sub", "It lights up here the moment someone starts presenting.")
    );

    const toastBox = el("div", "toast");
    toastBox.setAttribute("role", "status");

    const dock = el("div", "dock");
    dock.setAttribute("role", "toolbar");
    dock.setAttribute("aria-label", "Clean view controls");

    const back = button("exit", "back", "Leave clean view", "Esc");
    back.classList.add("back");
    back.querySelector(".pic").after(el("span", "back-text", "Back to Meet"));

    const fit = button("fit", "fill", "Fill the screen", "Z");
    const next = button("next", "next", "Next video", "N");
    const pip = button("pip", "pip", "Pop out", "P");
    const fullscreen = button("fullscreen", "expand", "Full screen", "F");
    fit.setAttribute("aria-pressed", "false");
    pip.setAttribute("aria-pressed", "false");
    fullscreen.setAttribute("aria-pressed", "false");
    next.hidden = true;
    pip.hidden = !document.pictureInPictureEnabled;

    dock.append(back, el("span", "sep"), fit, next, pip, fullscreen);
    stage.append(video, empty, toastBox, dock);
    root.append(stage);

    dock.addEventListener("mousedown", (e) => e.preventDefault()); // clicks don't steal focus
    dock.addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      if (btn && ACTIONS[btn.dataset.action]) ACTIONS[btn.dataset.action]();
    });
    stage.addEventListener("pointermove", onPointerMove);
    stage.addEventListener("dblclick", (e) => {
      if (!e.target.closest(".dock")) toggleFullscreen();
    });
    video.addEventListener("enterpictureinpicture", () => relabel(pip, "pip", "Pop back in", true));
    video.addEventListener("leavepictureinpicture", () => relabel(pip, "pip", "Pop out", false));

    return { host, root, stage, video, toast: toastBox, dock, fit, next, pip, fullscreen };
  }

  function enable() {
    if (ui) return;
    document.querySelectorAll("#" + HOST_ID).forEach((old) => old.remove());
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();

    ui = build();
    applyFit();
    document.documentElement.append(ui.host);
    window.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("fullscreenchange", onFullscreenChange);

    tickTimer = setInterval(tick, TICK_MS);
    tick();
    wake(INTRO_MS);
  }

  function disable(fromPage) {
    if (!ui) return;
    const { host, root, stage, video } = ui;
    ui = null;
    source = null;
    pinned = false;
    lastPointer = "";
    clearInterval(tickTimer);
    clearTimeout(idleTimer);
    clearTimeout(toastTimer);
    window.removeEventListener("keydown", onKeyDown, true);
    document.removeEventListener("fullscreenchange", onFullscreenChange);

    if (document.fullscreenElement === host) document.exitFullscreen().catch(() => {});
    if (root.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});

    stage.classList.add("leaving");
    setTimeout(() => {
      video.srcObject = null;
      host.remove();
    }, 180);

    if (fromPage) tellBackground(false);
  }

  function onMessage(msg, _sender, reply) {
    if (!msg || msg.type !== "toggle") return;
    if (ui) disable(false);
    else enable();
    reply({ on: !!ui });
  }

  // ---- start -----------------------------------------------------------------

  chrome.runtime.onMessage.addListener(onMessage);

  // Remember "fill" between calls.
  try {
    chrome.storage.local.get({ fill: false }).then((saved) => {
      fill = !!saved.fill;
      if (ui) applyFit();
    });
  } catch {}

  // The display font ships with the extension; the system font is the fallback.
  try {
    const face = new FontFace(
      "Clean View Bricolage",
      `url("${chrome.runtime.getURL("fonts/bricolage-grotesque.woff2")}") format("woff2")`,
      { weight: "200 800" }
    );
    face.load().then((loaded) => document.fonts.add(loaded), () => {});
  } catch {}

  window.__meetCleanView = {
    destroy() {
      disable(false);
      try {
        chrome.runtime.onMessage.removeListener(onMessage);
      } catch {}
    },
  };
})();
