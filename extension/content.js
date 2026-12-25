// Clean View for Google Meet: the page side.
//
// Clean view covers the Meet page in black and plays a copy of the shared
// screen on top. Meet keeps running untouched underneath, so leaving clean view
// brings every button back exactly as it was. The parts of Meet you choose to
// keep (the chat panel, the call buttons) are simply left uncovered, so they
// are the real thing and work as usual.
(() => {
  const HOST_ID = "meet-clean-view";
  const NOTE_ID = "meet-clean-view-note";
  const SVG_NS = "http://www.w3.org/2000/svg";
  const IDLE_MS = 2400; // controls fade this long after the mouse stops
  const DOCK_IDLE_MS = 4000; // ...a little longer when the mouse stopped on the controls
  const MOVE_PX = 6; // smaller movements than this are a resting mouse trembling
  const INTRO_MS = 4200; // ...but stay longer right after turning on
  const TICK_MS = 500; // how often to look for the shared screen
  const LAYOUT_MS = 250; // how often to re-measure the parts of Meet kept on screen
  const CALL_BAR_FALLBACK = 88; // height of Meet's button row when it cannot be found
  const CORNER = 16; // how round the corners of the space left for the chat are
  const INTRO_TIMES = 3; // how many times the "how to get back" tip is shown
  const MAX_PEOPLE = 5; // bubbles shown at once; the rest become a "+2"
  const FACE_GAP = 10; // space around the bubbles
  const MOST_ZOOM = 6; // how far you can zoom into the shared screen
  const ZOOM_STEP = 1.25; // one press of + or -
  const PAN_STEP = 0.12; // one press of an arrow key, as a part of the window

  const EVENT_ID = "clean-view:share-id";
  const EVENT_STATE = "clean-view:share-state";
  const EVENT_PING = "clean-view:ping";
  const EVENT_PONG = "clean-view:pong";
  const EVENT_REPLACE = "clean-view:replace"; // a newer copy of this file has arrived

  // Loading this file twice (for example after the extension updates) replaces
  // the old copy instead of stacking a second one on top. An updated extension
  // cannot see the old copy's variables, only the page, so it is told through
  // the page. If clean view was on, the new copy takes over with it on.
  const oldHost = document.getElementById(HOST_ID);
  const wasOn = !!(oldHost && oldHost.shadowRoot && !oldHost.shadowRoot.querySelector(".leaving"));
  document.dispatchEvent(new Event(EVENT_REPLACE)); // listeners run before this returns
  // Versions up to 3.3.0 don't listen for that. Their own "Back to Meet" button stops them.
  if (wasOn && !oldHost.shadowRoot.querySelector(".leaving")) {
    const back = oldHost.shadowRoot.querySelector('[data-action="exit"]');
    if (back) back.click();
  }

  const DEFAULTS = {
    chat: true, // keep Meet's chat panel on screen when it is open
    controls: false, // keep Meet's row of call buttons on screen
    people: false, // show the other people in the call as small bubbles over the screen
    fill: false, // crop the picture to fill the space instead of fitting it
    fullscreen: false, // go full screen whenever clean view is on
  };

  const PALETTE = `
    --text: #f3f5f8;
    --muted: #9ba3b0;
    --accent: #7c9cff;
    --ink: #0d0f13;
    --glass: rgba(22, 24, 30, 0.62);
    --line: rgba(255, 255, 255, 0.14);
    font-family: "Clean View Bricolage", "Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif;
    font-size: 14px;
    line-height: 1.3;
    color: var(--text);
    -webkit-font-smoothing: antialiased;
  `;

  // Colours and type are set inside the shadow root, not on :host: the host
  // element is reset with "all: initial" (so Meet's styles can't touch it),
  // which would wipe them out.
  const CSS = `
    *, *::before, *::after { box-sizing: border-box; }

    /* The frame paints nothing and lets the mouse through. The black is made
       of separate pieces laid around the parts of Meet that stay on screen, so
       nothing of ours lies on top of them. One black layer with holes cut in
       it looks the same, but Chrome picks what a mouse wheel scrolls from the
       outlines of layers and ignores such holes: Meet's chat could be clicked
       and typed in, but not scrolled. */
    .frame {
      ${PALETTE}
      position: absolute;
      inset: 0;
      pointer-events: none;
      forced-color-adjust: none; /* a dark room stays dark in Windows' contrast themes, and what is on stays marked */
      animation: dim 0.16s ease-out both;
    }
    .frame.leaving { animation: lift 0.16s ease-in both; }
    .frame.leaving * { pointer-events: none !important; }

    .cover, .curtain, .corner { position: absolute; }
    .cover, .curtain, .stage { background: #000; pointer-events: auto; }
    /* Each piece is its own layer, exactly as large as it looks. */
    .curtain, .corner { will-change: transform; }
    .curtain[hidden], .corner[hidden] { display: none; }

    /* Black under the stage. It changes size at once, while the stage glides. */
    .cover { inset: 0; }

    /* A square with a quarter circle taken out: rounds a corner of the chat's space. */
    .corner { pointer-events: none; }

    /* The part of the window that shows the shared screen. */
    .stage {
      position: absolute;
      inset: 0;
      overflow: hidden;
      cursor: none;
      user-select: none;
      container-type: inline-size;
      transition: left 0.22s ease, right 0.22s ease, bottom 0.22s ease;
    }
    .stage.awake { cursor: default; }

    /* --room-top and --room-right: space kept free of the picture for the people bubbles.
       The box clips the picture, so zooming in never pushes it under them. */
    .view {
      position: absolute;
      top: var(--room-top, 0px);
      left: 0;
      width: calc(100% - var(--room-right, 0px));
      height: calc(100% - var(--room-top, 0px));
      overflow: hidden;
    }
    .screen {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: contain;
      background: #000;
      transform-origin: 0 0;
      animation: part 0.55s cubic-bezier(0.2, 0.8, 0.2, 1) 0.06s both;
    }
    .screen.gliding { transition: transform 0.22s cubic-bezier(0.2, 0.8, 0.2, 1); }
    .stage.zoomed { touch-action: none; }
    .stage.zoomed.awake { cursor: grab; }
    .stage.zoomed.held { cursor: grabbing; }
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
      background: radial-gradient(52% 46% at 50% 40%, rgba(124, 156, 255, 0.12), transparent 72%), #000;
    }
    .stage.waiting .empty { display: flex; }
    .unlit {
      width: 136px;
      height: 86px;
      margin-bottom: 30px;
      border: 2px solid rgba(255, 255, 255, 0.55);
      border-radius: 14px;
      box-shadow: 0 0 64px rgba(124, 156, 255, 0.3), inset 0 0 34px rgba(124, 156, 255, 0.12);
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
      color: var(--muted);
    }

    /* The other people in the call: small round bubbles beside the picture, never
       on it. They sit in the black above it or to its right; where there is
       none, the picture gives up a thin strip (see seatPeople). */
    .faces {
      position: absolute;
      top: ${FACE_GAP}px;
      right: ${FACE_GAP}px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      pointer-events: none;
    }
    .faces.row { flex-direction: row-reverse; }
    .faces[hidden] { display: none; }
    .person {
      position: relative;
      display: grid;
      place-items: center;
      width: var(--size);
      height: var(--size);
      overflow: hidden;
      border-radius: 50%;
      background: #24262b;
      box-shadow: 0 0 0 1.5px rgba(255, 255, 255, 0.3);
      font-size: calc(var(--size) * 0.4);
      font-weight: 600;
      color: var(--text);
      animation: pop 0.3s cubic-bezier(0.2, 0.9, 0.3, 1.2) both;
    }
    .person video, .person img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .person[hidden] { display: none; }
    .person.mirrored video { transform: scaleX(-1); }
    .person.more { font-size: calc(var(--size) * 0.34); }

    /* Short messages at the top. */
    .toast {
      position: absolute;
      top: 28px;
      left: 50%;
      max-width: calc(100% - 32px);
      padding: 9px 16px;
      border: 1px solid var(--line);
      border-radius: 999px;
      background: var(--glass);
      backdrop-filter: blur(22px) saturate(1.4);
      font-size: 14px;
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      opacity: 0;
      transform: translate(-50%, -10px);
      transition: opacity 0.18s ease, transform 0.28s cubic-bezier(0.2, 0.9, 0.3, 1.2);
      pointer-events: none;
    }
    .toast.show { opacity: 1; transform: translate(-50%, 0); }

    /* The floating controls: one pane of dark glass. Nothing on it is coloured,
       so it never competes with what is on screen. A control that is switched
       on turns into a solid white tile. */
    .dock {
      position: absolute;
      left: 50%;
      bottom: 24px;
      display: flex;
      flex-wrap: wrap; /* a very narrow space gives it two rows, never a cut-off button */
      align-items: center;
      justify-content: center;
      width: max-content;
      max-width: calc(100% - 8px);
      gap: 6px;
      padding: 8px;
      border: 1px solid rgba(255, 255, 255, 0.2);
      border-radius: 26px;
      background: rgba(16, 17, 21, 0.84);
      backdrop-filter: blur(28px) saturate(1.6);
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.12), 0 20px 48px rgba(0, 0, 0, 0.55);
      opacity: 0;
      transform: translate(-50%, 12px) scale(0.97);
      transition: opacity 0.22s ease, transform 0.3s cubic-bezier(0.2, 0.9, 0.3, 1.15);
      pointer-events: none;
    }
    .stage.awake .dock { opacity: 1; transform: translate(-50%, 0) scale(1); pointer-events: auto; }

    .btn {
      all: unset;
      box-sizing: border-box;
      position: relative;
      display: grid;
      place-items: center;
      width: 48px;
      height: 48px;
      border-radius: 17px;
      background: rgba(255, 255, 255, 0.08);
      color: #fff;
      cursor: pointer;
      transition: background 0.15s ease, color 0.15s ease, transform 0.12s ease;
    }
    .btn[hidden] { display: none; }
    .btn:hover { background: rgba(255, 255, 255, 0.2); }
    .btn:active { transform: scale(0.93); }
    .btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .btn[aria-pressed="true"] { background: #fff; color: var(--ink); }
    .btn[aria-pressed="true"]:hover { background: #fff; color: var(--ink); }

    .btn.back {
      display: flex;
      gap: 9px;
      width: auto;
      padding: 0 18px 0 13px;
      background: rgba(255, 255, 255, 0.14);
      font-size: 15px;
      font-weight: 600;
      letter-spacing: -0.005em;
      white-space: nowrap;
    }
    .btn.back:hover { background: rgba(255, 255, 255, 0.24); }
    .sep { flex: none; width: 1px; height: 24px; margin: 0 3px; background: rgba(255, 255, 255, 0.16); }

    svg {
      display: block;
      width: 25px;
      height: 25px;
      fill: none;
      stroke: currentColor;
      stroke-width: 2;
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
      padding: 7px 8px 7px 12px;
      border: 1px solid rgba(255, 255, 255, 0.2);
      border-radius: 12px;
      background: rgba(13, 15, 19, 0.96);
      color: var(--text);
      font-size: 13.5px;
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
      min-width: 22px;
      height: 22px;
      padding: 0 6px;
      border-radius: 6px;
      background: rgba(255, 255, 255, 0.16);
      font-size: 12px;
      font-weight: 700;
    }

    /* Beside an open chat, or in a small window, the arrow says it alone. */
    @container (max-width: 640px) {
      .btn.back { width: 48px; padding: 0; justify-content: center; }
      .back-text { display: none; }
    }
    @container (max-width: 540px) {
      .dock { gap: 3px; padding: 6px; }
      .btn { width: 40px; height: 40px; border-radius: 14px; }
      .btn.back { width: 40px; }
      .sep { margin: 0; }
      svg { width: 21px; height: 21px; }
    }
    @container (max-width: 420px) {
      .btn.zoom, .sep { display: none; }
    }

    @keyframes dim { from { opacity: 0; } }
    @keyframes lift { to { opacity: 0; } }
    @keyframes part { from { clip-path: inset(0 50% 0 50%); } to { clip-path: inset(0 0 0 0); } }
    @keyframes pop { from { opacity: 0; transform: scale(0.8); } }
    @keyframes breathe { 50% { opacity: 0.55; transform: scale(0.97); } }

    @media (prefers-reduced-motion: reduce) {
      .frame, .screen, .unlit, .person { animation: none; }
      .stage, .dock, .toast, .tip, .btn, .screen.gliding { transition: none; }
    }
  `;

  const NOTE_CSS = `
    .note {
      ${PALETTE}
      position: fixed;
      top: 20px;
      left: 50%;
      transform: translateX(-50%);
      display: flex;
      align-items: center;
      gap: 12px;
      max-width: min(560px, calc(100vw - 32px));
      padding: 12px 18px 12px 14px;
      border: 1px solid var(--line);
      border-radius: 16px;
      background: var(--ink);
      box-shadow: 0 18px 50px rgba(0, 0, 0, 0.55);
      font-size: 14.5px;
      font-weight: 500;
      animation: drop 0.3s cubic-bezier(0.2, 0.9, 0.3, 1.2) both;
    }
    .lamp {
      flex: none;
      width: 26px;
      height: 18px;
      border-radius: 5px;
      background: var(--accent);
      box-shadow: 0 0 18px rgba(124, 156, 255, 0.55);
    }
    @keyframes drop { from { opacity: 0; transform: translate(-50%, -12px); } }
    @media (prefers-reduced-motion: reduce) { .note { animation: none; } }
  `;

  // Icon outlines on a 24x24 grid, drawn for a 2px line. A leading "*" marks a filled shape.
  const SCREEN = "M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z";
  const DOT = (x, y) => `*M${x} ${y - 1.5}a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3z`;
  const ICONS = {
    back: ["M20 12H5", "M11 5l-7 7 7 7"],
    // A speech bubble with two lines of writing.
    chat: ["M6 4h12a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-5.5L8 20.5V17H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z", "M8 9h8", "M8 12.5h5"],
    // Two people, head and shoulders.
    people: ["M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z", "M2.5 20a6.5 6.5 0 0 1 13 0", "M16 4.6a3.5 3.5 0 0 1 0 6.8", "M18.5 14.6A6.5 6.5 0 0 1 21.5 20"],
    // The window with Meet's row of round buttons along the bottom.
    controls: [SCREEN, DOT(7.6, 14.4), DOT(12, 14.4), DOT(16.4, 14.4)],
    fill: [SCREEN, "M7.5 12h9", "M10 9.5L7.5 12l2.5 2.5", "M14 9.5l2.5 2.5-2.5 2.5"],
    fit: [SCREEN, "*M8 9h8v6H8z"],
    next: ["M17 2.5l3.5 3.5L17 9.5", "M3.5 11V9a3 3 0 0 1 3-3h14", "M7 21.5L3.5 18 7 14.5", "M20.5 13v2a3 3 0 0 1-3 3h-14"],
    pip: [SCREEN, "*M12 11.5h6.5v5H12z"],
    zoom: ["M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z", "M15.3 15.3L20.5 20.5", "M10.5 7.8v5.4", "M7.8 10.5h5.4"],
    unzoom: ["M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z", "M15.3 15.3L20.5 20.5", "M7.8 10.5h5.4"],
    expand: ["M3.5 9V5.5a2 2 0 0 1 2-2H9", "M15 3.5h3.5a2 2 0 0 1 2 2V9", "M20.5 15v3.5a2 2 0 0 1-2 2H15", "M9 20.5H5.5a2 2 0 0 1-2-2V15"],
    shrink: ["M9 3.5V7a2 2 0 0 1-2 2H3.5", "M20.5 9H17a2 2 0 0 1-2-2V3.5", "M15 20.5V17a2 2 0 0 1 2-2h3.5", "M3.5 15H7a2 2 0 0 1 2 2v3.5"],
  };

  const KEYS = { escape: "exit", f: "fullscreen", z: "fit", n: "next", p: "pip", c: "chat", b: "controls", v: "people", "+": "zoomIn", "=": "zoomIn", "-": "zoomOut", 0: "zoomReset" };
  // Only while zoomed in; otherwise the arrow keys are left alone.
  const ARROWS = { arrowleft: [1, 0], arrowright: [-1, 0], arrowup: [0, 1], arrowdown: [0, -1] };

  // Meet's pages that are not a call. Covering those would only hide the way into one.
  const NOT_A_CALL = /^\/(landing|home|new)?\/?$/;
  const CALL_GONE_MS = 3000; // the hang-up button has to be missing this long to say the call is over
  const KEEP_KEYS_MS = 1500; // how long Meet may take to put the cursor in a chat that clean view opened
  const FOCUSABLE = 'a[href], button, input, textarea, select, [tabindex], [contenteditable="true"], [contenteditable=""]';

  // Meet's own keys for its chat, for when it has to be opened by hand.
  const CHAT_KEYS = /^Mac/.test(navigator.platform) ? "Ctrl + \u2318 + C" : "Ctrl + Alt + C";

  const fullscreenQuery = window.matchMedia("(display-mode: fullscreen)");

  let settings = { ...DEFAULTS };
  let ui = null; // everything on screen while clean view is on
  let source = null; // the Meet <video> being copied
  let pinned = false; // true once the user picked a video with N
  let tickTimer = 0;
  let layoutTimer = 0;
  let idleTimer = 0;
  let toastTimer = 0;
  let noteTimer = 0;
  let anchor = null; // where the mouse was when it last really moved
  let lastLayout = "";
  let callBarMark = null;
  let callBarSearched = 0;
  let zoom = { k: 1, x: 0, y: 0 }; // how far in, and how far the picture is moved, in pixels
  let hold = null; // the picture being dragged
  let tabbing = 0; // the Tab key is moving the focus right now: 1 forwards, -1 backwards
  let keepKeysUntil = 0; // until then, a chat field that takes the focus by itself gives it back
  let awakeLock = null; // keeps the display from going dark
  let introShown = INTRO_TIMES; // until the saved count has been read, assume the tip is not needed
  const captured = new WeakMap();

  // ---- small helpers -------------------------------------------------------

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function sheet(css) {
    const s = new CSSStyleSheet();
    s.replaceSync(css);
    return s;
  }

  // Set straight on the element, as "important", so no rule in Meet's own
  // styles can win.
  function pin(node, styles) {
    for (const [prop, value] of Object.entries(styles)) node.style.setProperty(prop, value, "important");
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

  function toast(text, ms = 2200) {
    if (!ui) return;
    ui.toast.textContent = text;
    ui.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ui && ui.toast.classList.remove("show"), ms);
  }

  function tellBackground(message) {
    try {
      chrome.runtime.sendMessage(message).catch(() => {});
    } catch {}
  }

  function save(keys) {
    const changed = {};
    for (const key of keys) changed[key] = settings[key];
    if (!keys.length) return;
    try {
      chrome.storage.local.set(changed).catch(() => {});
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

  // ---- the other people in the call --------------------------------------------
  //
  // Anyone with a camera on is a video on the page, found the same way as the
  // shared screen. Someone with the camera off is only a picture and a name.
  // Those are looked for in more than one way, because Meet's page cannot be
  // relied on to stay the same:
  //   1. the tiles Meet marks with a participant id, and the picture inside;
  //   2. any Google profile picture on the page outside the chat panel, with
  //      the name written next to it;
  //   3. a marked tile with only a name: shown as its first letter.
  // A tile that is hidden still counts: Meet hides tiles when space is short,
  // and the person is in the call all the same.

  const TILE_MARK = "[data-participant-id], [data-requested-participant-id]";

  function showsPicture(video) {
    const track = liveTrack(video);
    if (!track || track.muted || !(video.videoWidth > 0)) return false;
    const box = video.getBoundingClientRect();
    return box.width >= 24 && box.height >= 24;
  }

  const pictureOf = (img) => img.currentSrc || img.src || "";

  // Google serves profile pictures from here, in Meet's tiles as anywhere else.
  function isProfilePicture(src) {
    try {
      return /(^|\.)googleusercontent\.com$/.test(new URL(src).hostname);
    } catch {
      return false;
    }
  }

  // The same picture is used at several sizes ("...=s32-c", "...=s192-c").
  const pictureKey = (src) => src.replace(/=[swh]\d+[^/]*$/, "");

  // The tile a video or picture sits in. Meet's mark settles it; failing that
  // it is the largest box around it that holds nobody else's video or picture.
  function tileOf(node) {
    const marked = node.closest(TILE_MARK);
    if (marked) return marked;
    let tile = null;
    for (let up = node.parentElement, steps = 0; up && up !== document.body && steps < 6; up = up.parentElement, steps++) {
      if (up.querySelectorAll("video").length > 1) break;
      const faces = new Set();
      for (const img of up.querySelectorAll("img")) if (isProfilePicture(pictureOf(img))) faces.add(pictureKey(pictureOf(img)));
      if (faces.size > 1) break;
      tile = up;
    }
    return tile;
  }

  function tileName(tile) {
    if (!tile) return "";
    const label = tile.querySelector(".notranslate, [data-self-name]");
    const picture = tile.querySelector("img[alt]");
    return ((label && label.textContent) || (picture && picture.alt) || "").trim().slice(0, 40);
  }

  // The first letter of a name, or the whole emoji if it starts with one.
  function initialOf(name) {
    const [first] = new Intl.Segmenter().segment(name);
    return first.segment.toUpperCase();
  }

  function findPeople(list) {
    const people = [];
    const seen = new Set();
    const used = new Set(); // tiles already shown
    const mainTrack = source ? liveTrack(source) : null;
    if (mainTrack) seen.add(mainTrack.id);

    // Cameras that are on.
    for (const video of list) {
      if (video === source || !showsPicture(video)) continue;
      const track = liveTrack(video);
      if (seen.has(track.id)) continue; // Meet sometimes draws the same camera twice
      seen.add(track.id);
      const tile = tileOf(video);
      if (tile) {
        used.add(tile);
        for (const img of tile.querySelectorAll("img")) if (pictureOf(img)) seen.add(pictureKey(pictureOf(img))); // their own picture, under the video
      }
      const style = getComputedStyle(video).transform; // Meet shows your own camera mirrored
      people.push({ key: "v:" + track.id, video, mirrored: /^matrix\(-/.test(style), name: tileName(tile) });
    }

    // Cameras that are off: the person's picture. Largest copy first, so the sharpest one is used.
    const panel = findSidePanel();
    const inChat = (node) => !!(panel && panel.node && panel.node.contains(node));
    const pictures = [...document.querySelectorAll("img")]
      .filter((img) => pictureOf(img) && img.naturalWidth >= 16 && !inChat(img) && (img.closest(TILE_MARK) || isProfilePicture(pictureOf(img))))
      .sort((a, b) => b.naturalWidth - a.naturalWidth);
    for (const img of pictures) {
      const src = pictureOf(img);
      const key = pictureKey(src);
      if (seen.has(key)) continue;
      const tile = tileOf(img);
      // A tile with a moving picture needs no still one. Only Meet's own mark is
      // trusted to say the main picture is this person's: a guess that is wrong
      // there would hide the very person who is presenting.
      const sure = !!(tile && tile.matches(TILE_MARK));
      if (tile && [...tile.querySelectorAll("video")].some((v) => (sure && v === source) || (v !== source && showsPicture(v)))) continue;
      seen.add(key);
      if (tile) used.add(tile);
      people.push({ key: "p:" + key, image: src, name: tileName(tile) || (img.alt || "").trim().slice(0, 40) });
    }

    // Marked tiles with a name and nothing else.
    for (const tile of document.querySelectorAll(TILE_MARK)) {
      const id = tile.getAttribute("data-participant-id") || tile.getAttribute("data-requested-participant-id");
      if (!id || seen.has(id) || used.has(tile) || inChat(tile)) continue;
      seen.add(id);
      if ([...tile.querySelectorAll("video")].some((v) => v === source || showsPicture(v))) continue;
      if ([...tile.querySelectorAll("img")].some((img) => seen.has(pictureKey(pictureOf(img))))) continue;
      const name = tileName(tile);
      if (name) people.push({ key: "t:" + id, image: "", name });
    }
    return people;
  }

  // Where the bubbles go so that they never cover the picture. If the black
  // above the picture or to its right is already deep enough, they go there
  // and the picture stays where it is. Otherwise the picture gives up a strip
  // along the top or the right, whichever leaves it larger.
  function seatPeople() {
    if (!ui) return;
    const size = Math.round(Math.min(56, Math.max(36, window.innerHeight * 0.06)));
    const strip = size + 2 * FACE_GAP;
    const stage = ui.stage.getBoundingClientRect();
    const w = ui.video.videoWidth;
    const h = ui.video.videoHeight;
    let row = false;
    let roomTop = 0;
    let roomRight = 0;

    if (ui.peopleCount && w && h && ui.video.srcObject) {
      // How much of the window the picture covers when given this much room.
      const shown = (W, H) => (W <= 0 || H <= 0 ? 0 : settings.fill ? W * H : Math.min(W, (H * w) / h) * Math.min(H, (W * h) / w));
      const whole = shown(stage.width, stage.height);
      const same = (a) => Math.abs(a - whole) < 1;
      if (same(shown(stage.width, stage.height - 2 * strip))) row = true; // black above already
      else if (same(shown(stage.width - 2 * strip, stage.height))) row = false; // black to the right already
      else if (shown(stage.width, stage.height - strip) > shown(stage.width - strip, stage.height)) {
        row = true;
        roomTop = strip;
      } else roomRight = strip;
    }

    const key = [size, row, roomTop, roomRight].join("|");
    if (key === ui.seat) return;
    ui.seat = key;
    ui.faces.style.setProperty("--size", size + "px");
    ui.faces.classList.toggle("row", row);
    ui.stage.style.setProperty("--room-top", roomTop + "px");
    ui.stage.style.setProperty("--room-right", roomRight + "px");
  }

  // Bring the bubbles in line with who is there now. A bubble keeps its place
  // once made, so the row does not shuffle while people come and go.
  function showPeople(list) {
    if (!ui) return;
    const people = settings.people ? findPeople(list) : [];
    const shown = people.length > MAX_PEOPLE ? people.slice(0, MAX_PEOPLE - 1) : people;
    const keep = new Set(shown.map((p) => p.key));

    for (const [key, bubble] of ui.persons) {
      if (keep.has(key)) continue;
      if (bubble.video) bubble.video.srcObject = null;
      bubble.node.remove();
      ui.persons.delete(key);
    }

    for (const person of shown) {
      let bubble = ui.persons.get(person.key);
      if (!bubble) {
        bubble = { node: el("div", "person"), video: null, image: null };
        bubble.node.setAttribute("role", "img");
        ui.persons.set(person.key, bubble);
        ui.faces.insertBefore(bubble.node, ui.more);
      }
      const label = person.name || "Someone in the call";
      if (bubble.node.getAttribute("aria-label") !== label) bubble.node.setAttribute("aria-label", label);

      if (person.video) {
        if (!bubble.video) {
          bubble.video = el("video");
          bubble.video.muted = true;
          bubble.video.autoplay = true;
          bubble.video.playsInline = true;
          bubble.node.replaceChildren(bubble.video);
        }
        const stream = streamFor(person.video);
        if (bubble.video.srcObject !== stream) {
          bubble.video.srcObject = stream;
          bubble.video.play().catch(() => {});
        }
        bubble.node.classList.toggle("mirrored", person.mirrored);
      } else if (person.image) {
        if (!bubble.image) {
          bubble.image = el("img");
          bubble.image.alt = "";
          bubble.node.replaceChildren(bubble.image);
        }
        if (bubble.image.src !== person.image) bubble.image.src = person.image;
      } else {
        const initial = initialOf(person.name); // no picture
        if (bubble.node.textContent !== initial) bubble.node.textContent = initial;
      }
    }

    const extra = people.length - shown.length;
    ui.more.hidden = !extra;
    ui.more.textContent = extra ? "+" + extra : "";
    ui.more.setAttribute("aria-label", `${extra} more in the call`);
    ui.faces.hidden = !people.length;
    ui.peopleCount = people.length;
    seatPeople();

    // Switched on with nobody found: leave a note of what the page holds (counts
    // only, nothing about anyone) in the browser's console, once, to work from.
    if (settings.people && !people.length && !ui.peopleNoted) {
      ui.peopleNoted = true;
      const count = (selector) => document.querySelectorAll(selector).length;
      const faces = [...document.querySelectorAll("img")].filter((img) => isProfilePicture(pictureOf(img))).length;
      console.info(`[Clean View] People found nobody. On the page: ${count("video")} videos, ${list.length} of them playing, ${count(TILE_MARK)} marked tiles, ${faces} profile pictures, ${count(".notranslate")} names.`);
    }
  }

  function show(video) {
    if (video !== source) zoomTo(1);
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
    showPeople(list);

    // Hung up, or the call was ended: there is nothing left to wait for, and Meet has something to say.
    if (callIsOver()) {
      disable();
      note("The call is over, so clean view is off.", 6000);
    }
  }

  // ---- finding the parts of Meet to keep on screen ---------------------------
  //
  // Meet's class names change often and its labels are translated, so these
  // look for shapes instead: the chat is a tall, narrow box on the right that
  // holds a text field; the call buttons are a wide row along the bottom that
  // holds the hang-up button. In languages written from right to left (Arabic,
  // Hebrew, Urdu...) Meet is mirrored, and the chat is on the left.

  const mirrored = () => getComputedStyle(document.body || document.documentElement).direction === "rtl";

  function findSidePanel() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    // Meet's panel keeps its width in a small window, where it is then more than half of it. It still
    // has to be found there, to know that the chat is open and only the room is missing.
    const PANEL = 440;
    const widest = Math.min(Math.max(vw * 0.5, PANEL), 620, vw * 0.95);
    const onLeft = mirrored();
    const inner = Math.min(vw * 0.35, vw - PANEL); // the panel starts beyond this, seen from the other side
    const fields = document.querySelectorAll('textarea, [contenteditable="true"], [contenteditable=""], input[type="text"], input:not([type])');
    for (const field of fields) {
      const own = field.getBoundingClientRect();
      if (own.width < 60 || own.height < 12) continue;
      let panel = null;
      let panelNode = null;
      for (let node = field.parentElement; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
        const box = node.getBoundingClientRect();
        if (box.width > widest) break;
        if (box.width >= 240 && box.height >= Math.min(320, vh * 0.45)) {
          panel = box;
          panelNode = node;
        }
      }
      if (panel && (onLeft ? panel.right <= vw - inner && panel.left >= -1 : panel.left >= inner && panel.right <= vw + 1)) {
        const top = Math.max(0, Math.round(panel.top));
        const left = Math.max(0, Math.round(panel.left));
        return { left, top, width: Math.min(vw, Math.round(panel.right)) - left, height: Math.min(vh, Math.round(panel.bottom)) - top, node: panelNode, onLeft };
      }
    }
    return null;
  }

  // Meet's hang-up button, known by its icon, which Meet writes as a word. Null while there is none.
  function findHangUp() {
    if (callBarMark && callBarMark.isConnected) return callBarMark;
    callBarMark = null;
    if (Date.now() - callBarSearched > 1000) {
      callBarSearched = Date.now();
      callBarMark =
        [...document.querySelectorAll("i, span")].find((n) => n.childElementCount === 0 && n.textContent.trim() === "call_end") ||
        document.querySelector('[aria-label="Leave call"]');
    }
    return callBarMark;
  }

  // The call is over once the hang-up button, seen earlier, has been gone for a
  // while and nothing is playing any more. Where the button was never found,
  // this never says so. Meet can also move the whole call into a small floating
  // window, by itself when you look at another tab: that is not the end of it.
  function callIsOver() {
    const floating = window.documentPictureInPicture && window.documentPictureInPicture.window;
    if (findHangUp() || floating || document.visibilityState !== "visible") {
      if (callBarMark) ui.wasInCall = true;
      ui.goneSince = 0;
      return false;
    }
    if (!ui.wasInCall || ui.video.srcObject) return false;
    if (!ui.goneSince) ui.goneSince = Date.now();
    return Date.now() - ui.goneSince >= CALL_GONE_MS;
  }

  function findCallBar() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const mark = findHangUp();
    if (mark) {
      for (let node = mark.parentElement; node && node !== document.body; node = node.parentElement) {
        const box = node.getBoundingClientRect();
        if (box.height > 200) break;
        // In a small window the buttons alone are nearly as wide as the row they sit in: keep looking for the row.
        if (box.width >= vw * 0.8 && box.bottom >= vh - 4 && box.top > vh * 0.5) return { top: Math.floor(box.top) };
      }
    }
    return { top: vh - CALL_BAR_FALLBACK };
  }

  // Meet's own button that opens the chat. In English it is found by its
  // label; in other languages by its icon, which Meet writes as a word, in the
  // row of buttons along the bottom.
  function findChatButton() {
    const labelled = document.querySelector('button[aria-label="Chat with everyone"], button[aria-label="Chat"]');
    if (labelled) return labelled;
    const low = window.innerHeight * 0.6;
    const mark = [...document.querySelectorAll("button i, button span")].find(
      (n) => n.childElementCount === 0 && /^chat(_bubble)?(_outline)?$/.test(n.textContent.trim()) && n.getBoundingClientRect().top > low
    );
    return mark ? mark.closest("button") : null;
  }

  // Open Meet's chat. The button is a switch, so it is left alone when it says
  // the chat is already open.
  function tryOpenChat() {
    const opener = findChatButton();
    if (!opener) return false;
    if (opener.getAttribute("aria-pressed") !== "true") {
      // Meet puts the cursor in the chat it opens. Nobody has asked to type yet, and from
      // there every key of clean view, Esc too, would land in the chat (see onFocusIn).
      keepKeysUntil = Date.now() + KEEP_KEYS_MS;
      opener.click();
    }
    setTimeout(layout, 120); // show it as soon as Meet has drawn it
    return true;
  }

  function place(node, left, top, width, height) {
    node.hidden = width <= 0 || height <= 0;
    if (node.hidden) return;
    node.style.left = left + "px";
    node.style.top = top + "px";
    node.style.width = width + "px";
    node.style.height = height + "px";
  }

  // Meet's chat opened or closed by itself (its own button, the X on the panel,
  // Ctrl+Alt+C). Take that as the choice, so "chat on" always means there is a
  // chat on screen. A panel has to be gone for two looks in a row to count as
  // closed, in case Meet redraws it.
  function followPanel(open) {
    if (open) ui.panelMissed = 0;
    else if (ui.panelOpen && ++ui.panelMissed < 2) return;
    const first = ui.panelOpen === null;
    if (ui.panelOpen === open) return;
    ui.panelOpen = open;
    if (first || settings.chat === open) return;
    settings.chat = open;
    save(["chat"]);
  }

  // Lay the black pieces around the parts of Meet that stay on screen.
  function layout() {
    if (!ui) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const panel = findSidePanel();
    followPanel(!!panel);

    const bar = settings.controls ? findCallBar() : null;
    const floor = bar ? bar.top : vh;
    let chat = settings.chat ? panel : null;
    // What the chat takes from the window: everything from its inner side to the edge.
    const taken = chat ? (chat.onLeft ? chat.left + chat.width : vw - chat.left) : 0;
    if (taken > vw * 0.6) chat = null; // too narrow a window to give up the space
    if (chat) {
      chat.height = Math.min(chat.top + chat.height, floor) - chat.top;
      if (chat.height <= 40) chat = null;
    }

    if (ui.chatShown !== !!chat) {
      ui.chatShown = !!chat;
      showChatState();
    }

    ui.open = { chat, floor };
    keepCursorOut();
    const left = chat && chat.onLeft ? taken : 0;
    const right = chat && !chat.onLeft ? taken : 0;
    const bottom = vh - floor;
    const key = [vw, vh, left, right, bottom, chat ? [chat.top, chat.width, chat.height] : ""].join("|");
    if (key === lastLayout) return;
    lastLayout = key;
    keepCursorOut(true); // buttons too: the row they are in may just have gone

    for (const node of [ui.cover, ui.stage]) {
      node.style.left = left + "px";
      node.style.right = right + "px";
      node.style.bottom = bottom + "px";
    }
    setTimeout(() => (seatPeople(), drawZoom()), 260); // once the stage has glided to its new size

    const [above, below, beside] = ui.curtains;
    if (!chat) {
      for (const node of [...ui.curtains, ...ui.corners]) node.hidden = true;
      return;
    }
    const chatRight = chat.left + chat.width;
    const chatBottom = chat.top + chat.height;
    const from = chat.onLeft ? 0 : chat.left;
    place(above, from, 0, taken, chat.top);
    place(below, from, chatBottom, taken, floor - chatBottom);
    if (chat.onLeft) place(beside, 0, chat.top, chat.left, chat.height);
    else place(beside, chatRight, chat.top, vw - chatRight, chat.height);

    const r = Math.min(CORNER, chat.width / 2, chat.height / 2);
    const spots = [
      [chat.left, chat.top, "100% 100%"],
      [chatRight - r, chat.top, "0 100%"],
      [chat.left, chatBottom - r, "100% 0"],
      [chatRight - r, chatBottom - r, "0 0"],
    ];
    ui.corners.forEach((node, i) => {
      const [x, y, centre] = spots[i];
      place(node, x, y, r, r);
      node.style.background = `radial-gradient(circle at ${centre}, transparent ${r - 0.5}px, #000 ${r}px)`;
    });
  }

  // ---- settings and actions ----------------------------------------------------

  function applySettings() {
    if (!ui) return;
    ui.stage.classList.toggle("fill", settings.fill);
    relabel(ui.fit, settings.fill ? "fit" : "fill", settings.fill ? "Fit the whole picture" : "Fill the screen", settings.fill);
    relabel(ui.controls, "controls", settings.controls ? "Hide call buttons" : "Show call buttons", settings.controls);
    relabel(ui.people, "people", settings.people ? "Hide people" : "Show people", settings.people);
    showPeople(candidates());
    showFullscreenState();
    layout();
    showChatState();
  }

  // The chat button shows what is really on screen, not only what was asked for.
  function showChatState() {
    if (ui) relabel(ui.chat, "chat", ui.chatShown ? "Hide chat" : "Show chat", ui.chatShown);
  }

  function showFullscreenState() {
    if (!ui) return;
    const on = fullscreenQuery.matches;
    relabel(ui.fullscreen, on ? "shrink" : "expand", on ? "Leave full screen" : "Full screen", on);
  }

  // Change one or more settings, from the keyboard, the dock or the popup.
  function change(patch, announce) {
    const changed = [];
    let peopleChanged = false;
    for (const key of Object.keys(DEFAULTS)) {
      if (!(key in patch) || settings[key] === !!patch[key]) continue;
      settings[key] = !!patch[key];
      changed.push(key);
      if (key === "fullscreen" && ui) tellBackground({ type: "window", fullscreen: settings.fullscreen });
      if (key === "chat" && settings.chat && ui && !findSidePanel()) {
        const opening = tryOpenChat();
        if (announce) toast(opening ? "Opening chat" : "Open the chat in Meet with " + CHAT_KEYS);
        announce = false;
      }
      if (announce && ui) {
        if (key === "fill") toast(settings.fill ? "Filling the screen" : "Showing the whole picture");
        if (key === "chat") toast(settings.chat ? "Chat stays on screen" : "Chat hidden");
        if (key === "controls") toast(settings.controls ? "Call buttons stay on screen" : "Call buttons hidden");
        if (key === "people") peopleChanged = true;
      }
    }
    save(changed);
    applySettings();
    // Said last, once the bubbles are drawn, so it can say when there is nobody to show.
    if (peopleChanged) toast(!settings.people ? "People hidden" : ui.peopleCount ? "People stay on screen" : "Nobody else to show yet");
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

  // ---- zooming in on the shared screen --------------------------------------------
  //
  // Small text in somebody's editor or spreadsheet is hard to read. This makes only
  // your own copy of the picture larger. x and y keep whatever is under the mouse in place.

  function drawZoom(glide) {
    if (!ui) return;
    const box = ui.view;
    zoom.x = Math.min(0, Math.max(box.clientWidth * (1 - zoom.k), zoom.x)); // never past an edge
    zoom.y = Math.min(0, Math.max(box.clientHeight * (1 - zoom.k), zoom.y));
    const zoomed = zoom.k > 1;
    ui.video.classList.toggle("gliding", !!glide);
    ui.video.style.transform = zoomed ? `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.k})` : "";
    if (ui.stage.classList.contains("zoomed") === zoomed) return;
    ui.stage.classList.toggle("zoomed", zoomed);
    relabel(ui.zoom, zoomed ? "unzoom" : "zoom", zoomed ? "Show it all" : "Zoom in", zoomed);
    ui.zoom.querySelector(".key").textContent = zoomed ? "0" : "+";
  }

  // at: the point of the window that should stay where it is; the middle if there is none.
  function zoomTo(k, at, glide) {
    if (!ui) return;
    const box = ui.view.getBoundingClientRect();
    const x = at ? at.x - box.left : box.width / 2;
    const y = at ? at.y - box.top : box.height / 2;
    const next = Math.min(MOST_ZOOM, Math.max(1, k));
    const to = next < 1.02 ? 1 : next;
    zoom = { k: to, x: x - ((x - zoom.x) * to) / zoom.k, y: y - ((y - zoom.y) * to) / zoom.k };
    drawZoom(glide);
  }

  function zoomBy(factor) {
    if (!ui.video.srcObject) return toast("Nothing to zoom into yet");
    zoomTo(zoom.k * factor, null, true);
    toast(zoom.k > 1 ? `${Math.round(zoom.k * 100)}%` : "Showing the whole picture", 1100);
  }

  function pan(dx, dy, glide) {
    zoom.x += dx;
    zoom.y += dy;
    drawZoom(glide);
  }

  // Ctrl and the mouse wheel, or two fingers pinching on a touchpad, which Chrome reports the same way.
  function onWheel(e) {
    if (!ui || !e.ctrlKey || !ui.video.srcObject || e.target.closest(".dock")) return;
    e.preventDefault();
    const pixels = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
    zoomTo(zoom.k * Math.exp(-Math.max(-60, Math.min(60, pixels)) * 0.01), { x: e.clientX, y: e.clientY });
  }

  function onHold(e) {
    if (zoom.k <= 1 || e.button !== 0 || e.target.closest(".dock")) return;
    hold = { id: e.pointerId, x: e.clientX, y: e.clientY };
    ui.stage.setPointerCapture(e.pointerId);
    ui.stage.classList.add("held");
  }

  function onDrag(e) {
    if (!hold || e.pointerId !== hold.id) return;
    pan(e.clientX - hold.x, e.clientY - hold.y);
    hold.x = e.clientX;
    hold.y = e.clientY;
  }

  function onLetGo() {
    hold = null;
    if (ui) ui.stage.classList.remove("held");
  }

  // ---- keeping the display on --------------------------------------------------------

  // Somebody watching does not touch the mouse, and the display would go dark. Chrome takes the
  // lock away whenever the tab is hidden, so it is asked for again when the tab comes back.
  async function keepAwake() {
    if (!ui || awakeLock || document.visibilityState !== "visible" || !navigator.wakeLock) return;
    try {
      const lock = await navigator.wakeLock.request("screen");
      if (!ui || awakeLock) return void lock.release();
      awakeLock = lock;
      lock.addEventListener("release", () => {
        if (awakeLock === lock) awakeLock = null;
      });
    } catch {} // saving power, or not allowed here: the display then behaves as usual
  }

  function letSleep() {
    const lock = awakeLock;
    awakeLock = null;
    if (lock) lock.release().catch(() => {});
  }

  const ACTIONS = {
    exit: () => disable(),
    fullscreen: () => {
      const want = !fullscreenQuery.matches;
      if (settings.fullscreen !== want) change({ fullscreen: want });
      else tellBackground({ type: "window", fullscreen: want }); // chosen before, but the window did not follow
    },
    fit: () => change({ fill: !settings.fill }, true),
    chat: () => {
      // Chat is switched on but not on screen: bring it up instead of switching it off.
      if (settings.chat && !ui.chatShown) {
        if (findSidePanel()) toast("Make the window wider to fit the chat");
        else toast(tryOpenChat() ? "Opening chat" : "Open the chat in Meet with " + CHAT_KEYS);
        return;
      }
      change({ chat: !settings.chat }, true);
    },
    controls: () => change({ controls: !settings.controls }, true),
    people: () => change({ people: !settings.people }, true),
    next: nextVideo,
    pip: togglePopOut,
    zoom: () => (zoom.k > 1 ? ACTIONS.zoomReset() : zoomBy(2)),
    zoomIn: () => zoomBy(ZOOM_STEP),
    zoomOut: () => zoomBy(1 / ZOOM_STEP),
    zoomReset: () => {
      if (zoom.k > 1) zoomBy(1 / zoom.k);
    },
  };

  // ---- showing and hiding the controls ---------------------------------------

  function wake(ms = IDLE_MS) {
    if (!ui) return;
    ui.stage.classList.add("awake");
    clearTimeout(idleTimer);
    idleTimer = setTimeout(rest, ms);
  }

  // The controls always fade once the mouse is still, even if it stopped on top
  // of them. A button being used from the keyboard keeps them up...
  function rest() {
    if (!ui) return;
    // ...and they stay while there is nothing to watch, so the way back is in sight.
    if (ui.root.querySelector(":focus-visible") || ui.stage.classList.contains("waiting")) {
      idleTimer = setTimeout(rest, 800);
      return;
    }
    ui.stage.classList.remove("awake");
  }

  function onPointerMove(e) {
    // Ignore the page shifting under a still mouse, and the few pixels a mouse
    // drifts or trembles while nobody is touching it.
    if (anchor && Math.hypot(e.screenX - anchor.x, e.screenY - anchor.y) < MOVE_PX) return;
    anchor = { x: e.screenX, y: e.screenY };
    if (ui.root.activeElement) ui.root.activeElement.blur(); // the mouse has taken over from the keyboard
    wake(e.target.closest && e.target.closest(".dock") ? DOCK_IDLE_MS : IDLE_MS);
  }

  function isTyping(e) {
    const target = e.composedPath ? e.composedPath()[0] : e.target;
    return !!(target && target.nodeType === 1 && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)));
  }

  // The letter of a key. A keyboard set to another alphabet (Urdu, Arabic, Russian...) sends its own
  // letter, so there the place of the key on the keyboard counts.
  function keyOf(e) {
    const key = (e.key || "").toLowerCase();
    if (key.length !== 1 || key.charCodeAt(0) < 128) return key;
    const place = /^(?:Key([A-Z])|(?:Digit|Numpad)(\d))$/.exec(e.code || "");
    return place ? (place[1] || place[2]).toLowerCase() : key;
  }

  // Esc in the chat is Meet's first (it may close a menu there). If Meet has no use for it, it takes
  // the cursor out of the chat, so that the next Esc leaves clean view.
  function escFromField(e) {
    const field = e.composedPath()[0];
    setTimeout(() => {
      if (!ui || e.defaultPrevented || document.activeElement !== field) return;
      field.blur();
      toast("Press Esc again to go back to Meet");
    }, 0);
  }

  // Can this part of Meet be seen: is it in the chat or the row of buttons that stay on screen?
  function showsThrough(node) {
    const box = node.getBoundingClientRect();
    if (!box.width || !box.height) return false;
    const x = box.left + box.width / 2;
    const { chat, floor } = ui.open;
    if (floor < window.innerHeight && box.top >= floor - 1 && box.top < window.innerHeight) return true;
    return !!chat && x > chat.left && x < chat.left + chat.width && box.bottom > chat.top && box.top < chat.top + chat.height;
  }

  // Is the cursor somewhere it must not be? In a chat that clean view has only just opened (while the
  // menu is open Chrome does not report the focus moving, so onFocusIn alone would miss it), or in a
  // part of Meet that has gone out of sight: what is typed there, and Enter, would still reach the call.
  function keepCursorOut(moved) {
    const node = document.activeElement;
    if (!node || node === document.body || node === ui.host) return;
    const field = node.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(node.tagName);
    if ((field && Date.now() < keepKeysUntil) || ((field || moved) && !showsThrough(node))) node.blur();
  }

  // The Tab key goes through the whole page, also through Meet's buttons under the black, where a press
  // of Enter could hang up without anyone seeing why. Send it on to the next thing that can be seen.
  function onFocusIn(e) {
    if (!ui || e.target === ui.host || !(e.target instanceof Element)) return;
    const node = e.target;
    if (!tabbing) {
      if (Date.now() < keepKeysUntil && isTyping(e)) node.blur();
      return;
    }
    if (showsThrough(node)) return;
    const after = tabbing > 0;
    const seen = [...document.querySelectorAll(FOCUSABLE)].filter(
      (n) => n !== node && n.tabIndex >= 0 && !n.disabled && node.compareDocumentPosition(n) & (after ? Node.DOCUMENT_POSITION_FOLLOWING : Node.DOCUMENT_POSITION_PRECEDING) && showsThrough(n) && n.checkVisibility({ visibilityProperty: true })
    );
    const buttons = [...ui.dock.querySelectorAll(".btn:not([hidden])")];
    const next = after ? seen[0] || buttons[0] : seen[seen.length - 1] || buttons[buttons.length - 1];
    next.focus({ focusVisible: true });
  }

  function onKeyDown(e) {
    if (!ui || e.ctrlKey || e.metaKey || e.altKey) return; // Ctrl+D etc. still reach Meet
    if (e.key === "Tab") {
      keepKeysUntil = 0;
      tabbing = e.shiftKey ? -1 : 1;
      setTimeout(() => (tabbing = 0), 0); // the focus has moved by then
      return;
    }
    if (isTyping(e)) {
      if (e.key === "Escape" && !e.isComposing) escFromField(e);
      return; // typing in Meet's chat
    }
    const key = keyOf(e);
    const arrow = zoom.k > 1 ? ARROWS[key] : null;
    const action = KEYS[key];
    if (!action && !arrow) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (arrow) {
      pan(arrow[0] * ui.view.clientWidth * PAN_STEP, arrow[1] * ui.view.clientHeight * PAN_STEP, true);
      return;
    }
    if (e.repeat && !/^zoom(In|Out)$/.test(action)) return;
    if (action !== "exit") wake();
    ACTIONS[action]();
  }

  // A click or a tap in the chat means: I want to type here.
  function onPress(e) {
    if (ui && e.target !== ui.host) keepKeysUntil = 0;
  }

  function onFullscreenChange() {
    if (!ui) return;
    // Keep the setting in step when the user presses F11 themselves.
    if (settings.fullscreen !== fullscreenQuery.matches) {
      settings.fullscreen = fullscreenQuery.matches;
      save(["fullscreen"]);
    }
    showFullscreenState();
    lastLayout = "";
    layout();
    wake();
  }

  // ---- turning clean view on and off -----------------------------------------

  function build() {
    const host = el("div");
    host.id = HOST_ID;
    pin(host, {
      all: "initial",
      direction: "ltr", // "all" leaves this one alone, and Meet is mirrored in some languages
      position: "fixed",
      inset: "0",
      "z-index": "2147483647",
      display: "block",
      visibility: "visible",
      opacity: "1",
      "pointer-events": "none", // only the black pieces inside take the mouse
    });

    const root = host.attachShadow({ mode: "open" });
    root.adoptedStyleSheets = [sheet(CSS)];

    const frame = el("div", "frame");
    const cover = el("div", "cover");
    const curtains = [el("div", "curtain"), el("div", "curtain"), el("div", "curtain")];
    const corners = [el("div", "corner"), el("div", "corner"), el("div", "corner"), el("div", "corner")];
    for (const node of [...curtains, ...corners]) node.hidden = true;
    const stage = el("div", "stage waiting");

    const view = el("div", "view");
    const video = el("video", "screen");
    view.append(video);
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

    const chat = button("chat", "chat", "Show chat", "C");
    const controls = button("controls", "controls", "Show call buttons", "B");
    const people = button("people", "people", "Show people", "V");

    const faces = el("div", "faces");
    faces.hidden = true;
    const more = el("div", "person more");
    more.setAttribute("role", "img");
    more.hidden = true;
    faces.append(more);
    const fit = button("fit", "fill", "Fill the screen", "Z");
    const next = button("next", "next", "Next video", "N");
    const zoomer = button("zoom", "zoom", "Zoom in", "+");
    zoomer.classList.add("zoom");
    zoomer.setAttribute("aria-pressed", "false");
    const pip = button("pip", "pip", "Pop out", "P");
    const fullscreen = button("fullscreen", "expand", "Full screen", "F");
    pip.setAttribute("aria-pressed", "false");
    next.hidden = true;
    pip.hidden = !document.pictureInPictureEnabled;

    dock.append(back, el("span", "sep"), chat, people, controls, el("span", "sep"), zoomer, fit, next, pip, fullscreen);
    stage.append(view, empty, faces, toastBox, dock);
    frame.append(cover, ...curtains, ...corners, stage);
    root.append(frame);

    dock.addEventListener("mousedown", (e) => e.preventDefault()); // clicks don't steal focus
    dock.addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      if (btn && ACTIONS[btn.dataset.action]) ACTIONS[btn.dataset.action]();
    });
    stage.addEventListener("pointermove", onPointerMove);
    stage.addEventListener("wheel", onWheel, { passive: false });
    stage.addEventListener("pointerdown", onHold);
    stage.addEventListener("pointermove", onDrag);
    stage.addEventListener("pointerup", onLetGo);
    stage.addEventListener("pointercancel", onLetGo);
    // A finger does not move a pointer: a tap has to bring the controls up. On "click" and not earlier,
    // so that the tap does not press a button that only now appears under it.
    stage.addEventListener("click", (e) => {
      if (!e.target.closest(".dock")) wake();
    });
    dock.addEventListener("focusin", () => wake()); // never a focused button that cannot be seen
    stage.addEventListener("dblclick", (e) => {
      if (!e.target.closest(".dock")) ACTIONS.fullscreen();
    });
    video.addEventListener("enterpictureinpicture", () => relabel(pip, "pip", "Pop back in", true));
    video.addEventListener("leavepictureinpicture", () => relabel(pip, "pip", "Pop out", false));

    return {
      host, root, frame, cover, curtains, corners, stage, view, video, toast: toastBox, dock, chat, controls, people, zoom: zoomer, fit, next, pip, fullscreen,
      faces, more, persons: new Map(), peopleCount: 0, seat: "", // the bubbles for the other people in the call
      chatShown: false, // Meet's chat is on screen right now
      panelOpen: null, // Meet's side panel was open at the last look (null: not looked yet)
      panelMissed: 0,
      wasInCall: false, // Meet's hang-up button has been seen
      goneSince: 0, // when it was first missed
      open: { chat: null, floor: Infinity }, // the parts of the window where Meet shows through
      focusBefore: null, // what had the keyboard focus when clean view was turned on
    };
  }

  // takeOver: an older copy had clean view on, and this one carries on from there.
  function enable(takeOver = false) {
    if (ui || NOT_A_CALL.test(location.pathname)) return;
    document.querySelectorAll("#" + HOST_ID).forEach((old) => old.remove());
    const focused = document.activeElement;
    if (focused && focused.blur) focused.blur();

    ui = build();
    ui.focusBefore = focused && focused !== document.body ? focused : null;
    zoom = { k: 1, x: 0, y: 0 };
    lastLayout = "";
    applySettings();
    document.documentElement.append(ui.host);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("focusin", onFocusIn, true);
    window.addEventListener("pointerdown", onPress, true);
    window.addEventListener("resize", layout);
    fullscreenQuery.addEventListener("change", onFullscreenChange);
    document.addEventListener("visibilitychange", keepAwake);
    keepAwake();

    tickTimer = setInterval(tick, TICK_MS);
    layoutTimer = setInterval(layout, LAYOUT_MS);
    tick();
    wake(INTRO_MS);
    if (settings.chat && !findSidePanel()) tryOpenChat();

    // The first few times, say how to get the controls and the way back.
    if (introShown < INTRO_TIMES) {
      introShown++;
      try {
        chrome.storage.local.set({ introShown }).catch(() => {});
      } catch {}
      toast("Move the mouse for controls. Esc goes back to Meet.", INTRO_MS);
    }

    tellBackground({ type: "state", on: true });
    if (settings.fullscreen) tellBackground({ type: "window", fullscreen: true, takeOver });
  }

  function disable() {
    if (!ui) return;
    const { host, root, frame, stage, video, persons, focusBefore } = ui;
    const focused = document.activeElement;
    ui = null;
    source = null;
    pinned = false;
    anchor = null;
    clearInterval(tickTimer);
    clearInterval(layoutTimer);
    clearTimeout(idleTimer);
    clearTimeout(toastTimer);
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("focusin", onFocusIn, true);
    window.removeEventListener("pointerdown", onPress, true);
    window.removeEventListener("resize", layout);
    fullscreenQuery.removeEventListener("change", onFullscreenChange);
    document.removeEventListener("visibilitychange", keepAwake);
    letSleep();
    hold = null;

    if (root.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});

    // Give the keyboard focus back, unless it has moved on to another part of Meet.
    if (focusBefore && focusBefore.isConnected && (!focused || focused === document.body || focused === host)) focusBefore.focus({ preventScroll: true });

    frame.classList.add("leaving");
    stage.classList.add("leaving");
    setTimeout(() => {
      video.srcObject = null;
      for (const bubble of persons.values()) if (bubble.video) bubble.video.srcObject = null;
      host.remove();
    }, 180);

    tellBackground({ type: "state", on: false });
    // Put the window back, unless the user went full screen themselves.
    tellBackground({ type: "window", fullscreen: false, onlyIfOurs: true });
  }

  function state() {
    return {
      on: !!ui,
      settings: { ...settings },
      screen: !!(ui && ui.video.srcObject),
      chatOpen: !!findSidePanel(),
      chatShown: !!(ui && ui.chatShown),
      peopleCount: ui ? ui.peopleCount : 0,
      fullscreen: fullscreenQuery.matches,
      awake: !!awakeLock,
      inCall: /^\/[a-z]{3,}-[a-z]{3,}-[a-z]{3,}/.test(location.pathname),
    };
  }

  // ---- sharing a tab without Chrome's bar (see hook.js) -------------------------

  // A small message at the top of the Meet page, separate from clean view.
  function note(text, ms) {
    clearTimeout(noteTimer);
    document.querySelectorAll("#" + NOTE_ID).forEach((old) => old.remove());
    if (!text) return;
    const host = el("div");
    host.id = NOTE_ID;
    pin(host, { all: "initial", direction: "ltr", position: "fixed", inset: "0 0 auto 0", height: "0", "z-index": "2147483647", display: "block" });
    const root = host.attachShadow({ mode: "open" });
    root.adoptedStyleSheets = [sheet(NOTE_CSS)];
    const box = el("div", "note");
    box.setAttribute("role", "status");
    box.append(el("span", "lamp"), el("span", "note-text", text));
    root.append(box);
    document.documentElement.append(host);
    if (ms) noteTimer = setTimeout(() => note(""), ms);
  }

  function hookIsLoaded() {
    let answered = false;
    const hear = () => (answered = true);
    document.addEventListener(EVENT_PONG, hear);
    document.dispatchEvent(new Event(EVENT_PING)); // listeners run before this returns
    document.removeEventListener(EVENT_PONG, hear);
    return answered;
  }

  function onShareState(e) {
    const what = String(e.detail || "");
    if (what === "used") note("Sharing your tab. Chrome's sharing bar stays away.", 4500);
    else if (what === "dropped") note("Sharing was not started in time, so it was cancelled.", 6000);
    else if (what === "ended") note("");
  }

  // Meet's own button that starts sharing. In English it is found by its label; in other languages by
  // its icon, which Meet writes as a word, in the row of buttons along the bottom.
  function findShareButton() {
    const labelled = document.querySelector('button[aria-label="Share screen"], button[aria-label="Present now"]');
    if (labelled) return labelled;
    const low = window.innerHeight * 0.6;
    const mark = [...document.querySelectorAll("button i, button span")].find(
      (n) => n.childElementCount === 0 && /^(computer_arrow_up|present_to_all|screen_share)$/.test(n.textContent.trim()) && n.getBoundingClientRect().top > low
    );
    return mark ? mark.closest("button") : null;
  }

  // Hand the captured tab to the Meet page and wait until it holds it.
  function receiveShare(id) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (result) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        document.removeEventListener(EVENT_STATE, hear);
        resolve(result);
      };
      const hear = (e) => {
        const what = String(e.detail || "");
        if (what === "ready") finish({ ok: true });
        else if (what.startsWith("failed:")) finish({ ok: false, error: what.slice(7) });
      };
      const timer = setTimeout(() => finish({ ok: false, error: "no-answer" }), 5000);
      document.addEventListener(EVENT_STATE, hear);
      document.dispatchEvent(new CustomEvent(EVENT_ID, { detail: id }));
    }).then((result) => {
      if (result.ok) {
        note("Ready. Click Share screen in Meet: it starts straight away, with no Chrome bar.");
        // Start it for the user when Meet's button can be found.
        const present = findShareButton();
        if (present) present.click();
      }
      return result;
    });
  }

  // ---- messages from the popup and the background worker ---------------------

  function onMessage(msg, _sender, reply) {
    if (!msg) return;
    switch (msg.type) {
      case "hook?":
        reply({ hook: hookIsLoaded() });
        return;
      case "share-id":
        receiveShare(String(msg.id || "")).then(reply);
        return true;
      default:
        // Before the saved choices are known, clean view could open a chat that was switched off.
        loaded.then(() => answer(msg, reply));
        return true;
    }
  }

  function answer(msg, reply) {
    switch (msg.type) {
      case "toggle":
        if (ui) disable();
        else {
          enable();
          if (!ui) note("Join a call first, then turn on clean view.", 5000);
        }
        reply({ on: !!ui });
        return;
      case "get":
        reply(state());
        return;
      case "set": {
        const patch = msg.patch || {};
        if ("on" in patch) {
          if (patch.on) enable();
          else disable();
        }
        change(patch, false);
        reply(state());
        return;
      }
      default:
        reply(null);
    }
  }

  // ---- start -----------------------------------------------------------------

  chrome.runtime.onMessage.addListener(onMessage);
  document.addEventListener(EVENT_STATE, onShareState);

  // A choice made in another Meet tab counts here too, unless this one is being watched.
  function onStored(changes, area) {
    if (ui || area !== "local") return;
    for (const key of Object.keys(DEFAULTS)) if (changes[key]) settings[key] = !!changes[key].newValue;
  }
  try {
    chrome.storage.onChanged.addListener(onStored);
  } catch {}

  // Remember choices between calls. If they can't be read, the defaults do.
  const loaded = (async () => {
    try {
      const saved = await chrome.storage.local.get({ ...DEFAULTS, introShown: 0 });
      for (const key of Object.keys(DEFAULTS)) settings[key] = !!saved[key];
      introShown = Number(saved.introShown) || 0;
    } catch {}
  })();

  // The display font ships with the extension; the system font is the fallback.
  try {
    const face = new FontFace(
      "Clean View Bricolage",
      `url("${chrome.runtime.getURL("fonts/bricolage-grotesque.woff2")}") format("woff2")`,
      { weight: "200 800" }
    );
    face.load().then((loaded) => document.fonts.add(loaded), () => {});
  } catch {}

  // A newer copy of this file is here: step aside.
  let replaced = false;
  function destroy() {
    replaced = true;
    document.removeEventListener(EVENT_REPLACE, destroy);
    disable();
    note("");
    document.removeEventListener(EVENT_STATE, onShareState);
    try {
      chrome.runtime.onMessage.removeListener(onMessage);
      chrome.storage.onChanged.removeListener(onStored);
    } catch {}
  }
  document.addEventListener(EVENT_REPLACE, destroy);

  // A page that has just loaded starts with clean view off, whatever it was before.
  if (wasOn) loaded.then(() => replaced || enable(true));
  else {
    tellBackground({ type: "state", on: false });
    tellBackground({ type: "window", fullscreen: false, onlyIfOurs: true });
  }
})();
