// Clean View website.
//   1. The Meet window you can try: it follows the tiles and the keys.
//   2. The two windows of one call, the keys, and the copy button.
//   3. The motion: the story in the hero, the film landing in the window you can try, the strip that
//      peels off, the install steps acted out, and the curtains at the end.
// The film itself is drawn by film.js. Without WebGL there is a still picture in its place. With less
// motion asked for, the page is complete and simply stands still.
(() => {
  "use strict";

  const root = document.documentElement;
  const $ = (selector, parent = document) => parent.querySelector(selector);
  const $$ = (selector, parent = document) => [...parent.querySelectorAll(selector)];
  const { Film, Peel } = window;
  const lerp = (a, b, k) => a + (b - a) * k;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  const hero = $("#top");
  const call = $("#call");
  const spareCall = call.cloneNode(true); // before anything on it moves: the two small windows are copies

  /* ---------- 1. The window that follows your choices ---------- */

  const demo = $("#demo");
  const demoWrap = $(".demo-wrap");
  const pic = $("#pic");
  const master = $("#d-on");
  const tiles = $$(".tile[data-key]");
  const choice = { on: false, chat: false, people: false, bar: false, full: false, fill: false };

  const HELP = {
    idle: matchMedia("(hover: none)").matches ? "The buttons work. Try them." : "The buttons work, and so do the keys on your keyboard.",
    on: "Everything Meet put on top is gone. Now choose what may come back.",
    chat: "Meet's own chat stays next to the screen. You read and type as usual.",
    people: "The others show as small round pictures beside the screen, never on it.",
    bar: "Meet's row of buttons stays along the bottom, for the mic and the camera.",
    full: "The browser's tabs and address bar go away too.",
    fill: "Crops the edges of the picture instead of leaving black bars.",
  };

  // Sizes are in hundredths of the window's width, the same unit the CSS uses.
  const WIDTH = 100;
  const HEIGHT = 62.5;
  const BROWSER_BARS = 5.6;
  const CHAT = 28.4;
  const CALL_BUTTONS = 6;

  function drawDemo(last = "idle") {
    const full = choice.on && choice.full;
    const pageHeight = HEIGHT - (full ? 0 : BROWSER_BARS);
    const box = choice.on
      ? { l: 0, t: 0, r: choice.chat ? CHAT : 0, b: choice.bar ? CALL_BUTTONS : 0 }
      : { l: 1.6, t: 4.7, r: choice.chat ? 44.6 : 17.8, b: 7.4 };
    const width = WIDTH - box.l - box.r;
    const height = pageHeight - box.t - box.b;
    const pictureWidth = Math.min(width, (height * 16) / 9);
    const pictureHeight = (pictureWidth * 9) / 16;
    const zoom = choice.on && choice.fill ? Math.max(width / pictureWidth, height / pictureHeight) : 1;

    const set = (name, value) => demo.style.setProperty(name, String(Math.round(value * 1000) / 1000));
    set("--l", box.l);
    set("--t", box.t);
    set("--r", box.r);
    set("--b", box.b);
    set("--pr", choice.chat ? CHAT : 1.6);
    set("--iw", pictureWidth);
    set("--ih", pictureHeight);
    set("--k", zoom);
    demo.toggleAttribute("data-on", choice.on);
    demo.toggleAttribute("data-chat", choice.chat);
    demo.toggleAttribute("data-people", choice.on && choice.people);
    demo.toggleAttribute("data-full", full);
    demoWrap.classList.toggle("on", choice.on);

    master.setAttribute("aria-checked", String(choice.on));
    for (const tile of tiles) tile.setAttribute("aria-checked", String(choice[tile.dataset.key]));

    $("#d-on-label").textContent = choice.on ? "Clean View is on" : "Turn on Clean View";
    $("#d-panel").toggleAttribute("data-off", !choice.on);
    const kept = [choice.chat && "chat", choice.people && "people", choice.bar && "call buttons"].filter(Boolean);
    const list = kept.length ? `the screen${kept.length > 1 ? ", " + kept.slice(0, -1).join(", ") : ""} and ${kept[kept.length - 1]}` : "only the screen";
    $("#d-caption").textContent = choice.on ? `Showing ${list}` : "Meet as usual";
    $("#d-help").textContent = !choice.on && last !== "idle" && last !== "on" ? "Turn on Clean View to see what this does." : HELP[choice.on || last === "idle" ? last : "idle"];
    Film.stir(1000);
    if (!root.classList.contains("motion")) requestAnimationFrame(Film.still);
  }

  function flip(key) {
    choice[key] = !choice[key];
    drawDemo(key);
  }

  master.addEventListener("click", () => flip("on"));
  for (const tile of tiles) tile.addEventListener("click", () => flip(tile.dataset.key));

  // Is this part of the page on screen? The keys only do something where you can see it.
  const inSight = (node, share) => {
    let seen = false;
    new IntersectionObserver(([entry]) => (seen = entry.isIntersecting), { threshold: share }).observe(node);
    return () => seen;
  };
  const demoSeen = inSight(demo, 0.35);
  const DEMO_KEYS = { c: "chat", v: "people", b: "bar", f: "full", z: "fill" };
  drawDemo();

  /* ---------- 2. Two windows, the key board, copying ---------- */

  // Where Meet puts the shared screen: the empty tile in the window.
  function slotBox(of) {
    const slot = $(".slot", of);
    let x = 0;
    let y = 0;
    for (let node = slot; node && node !== of; node = node.offsetParent) {
      x += node.offsetLeft;
      y += node.offsetTop;
    }
    return { x, y, w: slot.offsetWidth, h: slot.offsetHeight };
  }

  // Fit the screen of a standing window to its tile, or to the whole window once it is cleared.
  function seat(windowNode, cleared = false) {
    const box = cleared ? { x: 0, y: 0, w: windowNode.offsetWidth, h: windowNode.offsetHeight } : slotBox(windowNode);
    Object.assign($(".call-screen", windowNode).style, { left: box.x + "px", top: box.y + "px", width: box.w + "px", height: box.h + "px", borderRadius: cleared ? "0" : "" });
  }

  // How much of the window Meet leaves for the picture, worked out from the window itself.
  function shareLeft() {
    const box = slotBox(call);
    return Math.round((100 * box.w * box.h) / (call.offsetWidth * call.offsetHeight));
  }

  const pair = ["#yours", "#theirs"].map((id) => {
    const copy = spareCall.cloneNode(true);
    copy.removeAttribute("id");
    for (const node of $$("[id]", copy)) node.removeAttribute("id");
    copy.setAttribute("aria-label", id === "#yours" ? "Your Meet window. Clean View leaves only the shared screen in it." : "Zoe's Meet window. It stays as it was, with all its bars, tiles and buttons.");
    $(`${id} .mini-call`).append(copy);
    return copy;
  });
  const [yours, theirs] = pair;
  const duo = { clear: false, fall: null };
  const duoPress = $("#duo-press");
  const duoSeen = inSight($("#yours"), 0.5);

  function clearYours(on) {
    duo.clear = on;
    duoPress.setAttribute("aria-pressed", String(on));
    duoPress.classList.add("down");
    setTimeout(() => duoPress.classList.remove("down"), 150);
    seat(yours, on);
    Film.stir(1200);
    if (duo.fall) on ? duo.fall.timeScale(1).play() : duo.fall.timeScale(2.2).reverse();
    else {
      for (const piece of $$(".piece", yours)) piece.style.visibility = on ? "hidden" : "";
      requestAnimationFrame(Film.still);
    }
  }
  duoPress.addEventListener("click", () => {
    duo.touched = true;
    clearYours(!duo.clear);
  });

  const boardSeen = inSight($("#board"), 0.4);
  const caps = new Map($$(".key").map((key) => [key.dataset.press, key]));
  function strike(key, hold = 900) {
    key.classList.add("down", "play");
    setTimeout(() => key.classList.remove("down"), 140);
    clearTimeout(key.rest);
    key.rest = setTimeout(() => key.classList.remove("play"), hold);
  }
  for (const key of caps.values()) key.addEventListener("click", () => strike(key));

  addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.repeat || event.defaultPrevented) return;
    if (event.target.closest && event.target.closest("input, textarea, select, [contenteditable]")) return;
    const key = event.key.toLowerCase();
    if (event.altKey && event.shiftKey && key === "h") {
      if (demoSeen()) flip("on");
      else if (duoSeen()) duoPress.click();
      else return;
    } else if (event.altKey) return;
    else if (demoSeen() && DEMO_KEYS[key]) flip(DEMO_KEYS[key]);
    else if (demoSeen() && key === "escape" && choice.on) flip("on");
    else if (boardSeen() && caps.has(key === "=" ? "+" : key)) strike(caps.get(key === "=" ? "+" : key));
    else return;
    event.preventDefault();
  });

  // A web page may not open chrome:// addresses, so the next best thing is to hand it over.
  const copyButton = $("#copy");
  copyButton.addEventListener("click", async (event) => {
    event.stopPropagation();
    try {
      await navigator.clipboard.writeText(copyButton.dataset.copy);
      copyButton.textContent = "Copied";
    } catch {
      copyButton.textContent = "Copying is blocked, please type it";
    }
    setTimeout(() => (copyButton.textContent = "Copy the address"), 2200);
  });

  /* ---------- 3. The motion ---------- */

  const nav = $("#nav");
  const screen = $("#screen");
  const press = $("#press");
  const show = () => root.classList.remove("will-move");

  const film = Film.show($(".film", screen));
  Film.show($(".film", pic));
  Film.show($("#glow"), { small: 48 });
  for (const one of pair) Film.show($(".film", one));
  Film.show($("#c-screen .film"));

  const pause = $("#pause");
  pause.addEventListener("click", () => {
    Film.paused = !Film.paused;
    pause.setAttribute("aria-pressed", String(Film.paused));
    pause.setAttribute("aria-label", Film.paused ? "Play the film" : "Pause the film");
  });

  function standStill() {
    show();
    const place = () => {
      seat(call, hero.classList.contains("cleared"));
      for (const one of pair) seat(one, one === yours && duo.clear);
      $("#share-left").textContent = shareLeft() + "%";
      Film.still();
    };
    let gone = false;
    Film.night = 1;
    place();
    Film.ready.then(() => gone || place());
    addEventListener("resize", place);
    const clear = () => {
      hero.classList.toggle("cleared");
      place();
    };
    press.addEventListener("click", clear);
    return () => {
      gone = true;
      removeEventListener("resize", place);
      press.removeEventListener("click", clear);
      hero.classList.remove("cleared");
      screen.removeAttribute("style");
    };
  }

  if (!(window.gsap && window.ScrollTrigger && window.SplitText)) {
    standStill();
    return;
  }

  gsap.registerPlugin(ScrollTrigger, SplitText);
  ScrollTrigger.config({ ignoreMobileResize: true });
  const media = gsap.matchMedia();
  let lenis = null;

  media.add("(prefers-reduced-motion: reduce)", standStill);

  media.add("(prefers-reduced-motion: no-preference)", (context) => {
    root.classList.add("motion");

    /* Smooth scrolling, on devices with a mouse. One loop drives both libraries, and the film last. */
    let tick = null;
    if (window.Lenis && matchMedia("(hover: hover) and (pointer: fine)").matches) {
      lenis = new Lenis({ lerp: 0.12 });
      lenis.on("scroll", ScrollTrigger.update);
      tick = (time) => lenis.raf(time * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);
    }

    // The layers of the film lean a little towards the mouse.
    const lean = (event) => {
      Film.mouse.x = (event.clientX / innerWidth) * -2 + 1;
      Film.mouse.y = (event.clientY / innerHeight) * 2 - 1;
    };
    if (matchMedia("(hover: hover)").matches) addEventListener("pointermove", lean, { passive: true });

    let stopped = false;
    // A font that takes too long, or never arrives, holds nothing up.
    const fonts = Promise.race([document.fonts.load("640 40px Bricolage").catch(() => {}), new Promise((done) => setTimeout(done, 1200))]);
    fonts.then(() => stopped || context.add(build));
    // The words don't wait for the film. It starts after build(), so it still draws last.
    Promise.all([fonts, Film.ready]).then(() => stopped || Film.start(gsap.ticker));

    return () => {
      stopped = true;
      Film.stop();
      if (tick) gsap.ticker.remove(tick);
      if (lenis) lenis.destroy();
      lenis = null;
      film.size = null;
      film.hidden = false;
      duo.fall = null;
      removeEventListener("pointermove", lean);
      root.classList.remove("motion");
      root.style.removeProperty("--dim");
      nav.classList.remove("is-hidden", "is-solid");
      hero.classList.remove("landing", "landed");
      show();
    };
  });

  const goTo = (top, seconds = 1.6) => (lenis ? lenis.scrollTo(top, { duration: seconds, force: true }) : scrollTo({ top, behavior: "smooth" }));

  // Everything Meet put on the window comes loose and drops out of it, like paper off a board.
  function knock(windowNode) {
    const tl = gsap.timeline({ paused: true });
    const width = windowNode.offsetWidth;
    const height = windowNode.offsetHeight;
    const random = gsap.utils.random;
    // A small hop, then gravity: position is -a*p + (1+a)*p*p of the way down.
    const drop = (hop) => (p) => -hop * p + (1 + hop) * p * p;
    const fall = (node, at, { hop = 0.5, drift = 0, spin = 20, time = 1.15 } = {}) => {
      gsap.set(node, { transformPerspective: width * 0.9 });
      tl.to(node, { y: height * 1.25, duration: time, ease: drop(hop) }, at)
        .to(node, { x: drift, rotation: spin, rotationX: random(-150, 150), rotationY: random(-70, 70), duration: time, ease: "none" }, at)
        .set(node, { visibility: "hidden" }, at + time);
    };
    // The long bars let go at one end first, swing, and then fall.
    const swing = (node, at, side, angle) => {
      gsap.set(node, { transformOrigin: side < 0 ? "0% 0%" : "100% 0%" });
      tl.to(node, { rotation: angle, duration: 0.42, ease: "back.out(2.4)" }, at)
        .to(node, { y: height * 1.5, rotation: angle * 2.3, x: side * width * -0.05, duration: 0.95, ease: "power2.in" }, at + 0.3)
        .set(node, { visibility: "hidden" }, at + 1.25);
    };
    swing($(".sharebar", windowNode), 0, -1, 9);
    swing($(".chrome", windowNode), 0.09, 1, -7);
    $$(".person", windowNode).forEach((node, i) => fall(node, 0.05 + i * 0.07, { hop: 0.75 - i * 0.12, drift: width * (0.03 + i * 0.03), spin: random(30, 80), time: 1.25 }));
    fall($(".chip", windowNode), 0.04, { hop: 0.35, drift: width * -0.05, spin: -38 });
    fall($(".name", windowNode), 0.1, { hop: 0.8, drift: width * -0.04, spin: -24 });
    $$(".buttons i", windowNode).forEach((node, i, all) => fall(node, 0.02 + i * 0.022, { hop: random(1.6, 3), drift: (i - (all.length - 1) / 2) * width * random(0.03, 0.06), spin: random(-260, 260), time: random(1.05, 1.35) }));
    fall($(".meta", windowNode), 0.06, { hop: 1.4, drift: width * -0.06, spin: -30 });
    fall($(".side", windowNode), 0.06, { hop: 1.4, drift: width * 0.05, spin: 30 });
    tl.to($(".controls", windowNode), { backgroundColor: "rgba(19, 19, 20, 0)", duration: 0.25 }, 0);
    return tl;
  }

  function build(context) {
    const copy = $("#hero-copy");
    const rig = $("#rig");
    const says = $("#says");
    const [cue, ...lines] = $$(".say", says);
    const keys = $$("kbd", press);
    const canvas = film.canvas;
    const stills = $$(".still", screen);
    const choose = $("#choose");
    const lap = $("#lap");
    const part = Object.fromEntries(["bar", "tabs", "faces", "buttons"].map((name) => [name, $(`.piece[data-piece="${name}"]`, call)]));
    const labels = $$('.piece[data-piece="label"]', call);

    /* ---- The window and the film in it ---- */

    // Every number the film's place depends on. "pile" is how far each thing has arrived, "out" how far the
    // key press has undone that, "go" how far the window has moved to the middle, and "land" how far the
    // film has travelled to the window in the next section.
    const pile = { tabs: 0, bar: 0, room: 0, buttons: 0 };
    const out = { k: 0 };
    const go = { k: 0 };
    const land = { k: 0 };
    const room = {};
    const measure = () => {
      room.w = call.offsetWidth;
      room.h = call.offsetHeight;
      room.slot = slotBox(call);
      room.tabs = part.tabs.offsetHeight;
      room.bar = part.bar.offsetHeight;
      room.buttons = part.buttons.offsetHeight;
      room.facesLeft = room.w - (part.faces.offsetLeft || 0);
      room.tall = room.w < room.h;
      room.round = parseFloat(getComputedStyle($(".person", call)).borderTopLeftRadius) || 8;
      $("#share-left").textContent = shareLeft() + "%";
      for (const one of pair) seat(one, one === yours && duo.clear);

      // Where the window stands: beside the words at first (under them on a phone), then in the middle.
      const W = hero.offsetWidth;
      const H = hero.offsetHeight;
      const top = nav.offsetHeight;
      const wide = W >= 900;
      const pad = parseFloat(getComputedStyle(copy).paddingLeft);
      const middle = { x: (W - room.w) / 2, y: top + Math.max(0, (H - top - rig.offsetHeight) / 2) };
      copy.style.top = wide ? middle.y + (room.h - copy.offsetHeight) / 2 + "px" : "";
      room.home = wide ? { x: (W + Math.min(W, 1120)) / 2 - pad - room.w, y: middle.y } : { x: middle.x, y: Math.max(middle.y, copy.offsetTop + copy.offsetHeight + 32) };
      room.middle = middle;
      const target = pic.getBoundingClientRect();
      box.max = { w: Math.max(room.w, target.width), h: Math.max(room.h, target.height) };
      Object.assign(canvas.style, { width: box.max.w + "px", height: box.max.h + "px" });
    };
    const box = { l: 0, t: 0, w: 2, h: 2, max: { w: 2, h: 2 } };
    film.size = () => box;
    measure();

    function place() {
      const { slot } = room;
      const stay = 1 - out.k;
      let t = (pile.tabs * room.tabs + pile.bar * room.bar + pile.room * (slot.y - room.tabs - room.bar)) * stay;
      let l = pile.room * slot.x * stay;
      let r = pile.room * (room.w - slot.x - slot.w) * stay;
      let b = (pile.buttons * room.buttons + pile.room * (room.h - slot.y - slot.h - room.buttons)) * stay;
      let round = pile.room * room.round * stay;
      rig.style.transform = `translate3d(${lerp(room.home.x, room.middle.x, go.k)}px, ${lerp(room.home.y, room.middle.y, go.k)}px, 0)`;
      if (land.k > 0) {
        const from = call.getBoundingClientRect();
        const to = pic.getBoundingClientRect();
        t = lerp(t, to.top - from.top, land.k);
        l = lerp(l, to.left - from.left, land.k);
        r = lerp(r, from.right - to.right, land.k);
        b = lerp(b, from.bottom - to.bottom, land.k);
        round = lerp(14, parseFloat(getComputedStyle($("#stage")).borderTopLeftRadius), land.k);
      }
      box.w = Math.max(room.w - l - r, 2);
      box.h = Math.max(room.h - t - b, 2);
      const at = `translate3d(${l}px, ${t}px, 0)`;
      screen.style.clipPath = `inset(${t}px ${r}px ${b}px ${l}px round ${round}px)`;
      canvas.style.transform = at;
      if (!Film.ok) for (const still of stills) Object.assign(still.style, { transform: at, width: box.w + "px", height: box.h + "px" });

      // Chrome's bar really does push the tabs down, so it does here.
      const hide = (k, height) => -(height + 2) * (1 - k); // two pixels more, so no edge peeks in
      part.bar.style.transform = `translateY(${hide(pile.bar, room.bar)}px)`;
      part.tabs.style.transform = `translateY(${-room.bar * (1 - pile.bar) + hide(pile.tabs, room.tabs)}px)`;
      part.buttons.style.transform = `translateY(${room.buttons * 1.05 * (1 - pile.buttons)}px)`;
      const away = 1 - pile.room;
      part.faces.style.transform = room.tall ? `translateY(${room.h * 0.6 * away}px)` : `translateX(${room.facesLeft * 1.3 * away}px)`;
      for (const label of labels) label.style.opacity = String(pile.room);
      Film.stir();
    }

    /* ---- The opening: the scene stands up like a page in a pop-up book ---- */

    const headline = SplitText.create("#headline", { type: "lines", mask: "lines", linesClass: "line" });
    gsap.set(headline.lines, { yPercent: 135 });
    gsap.set("[data-intro]", { autoAlpha: 0, y: 12 });
    gsap.set(rig, { autoAlpha: 0 });
    show();
    const opening = gsap.timeline({ onUpdate: () => Film.stir() });
    opening
      .to(headline.lines, { yPercent: 0, duration: 1.2, stagger: 0.08, ease: "expo.out" }, 0.1)
      .to("[data-intro]", { autoAlpha: 1, y: 0, duration: 1.1, stagger: 0.09, ease: "expo.out" }, 0.4);

    // The window follows when the film in it can be drawn. If that takes too long, or never happens, it
    // comes with the still picture, and nothing folds: a finished picture must not fall down again.
    let gone = false;
    const enter = () => {
      const rise = gsap.timeline({ onUpdate: () => Film.stir() });
      rise.to(rig, { autoAlpha: 1, duration: 0.7, ease: "power1.out" }, 0.15);
      if (!Film.ok || scrollY >= innerHeight * 0.5) return;
      const fold = (i) => ({ get v() { return Film.rise[i]; }, set v(value) { Film.rise[i] = value; } });
      Film.rise.fill(1);
      Film.rise.forEach((_, i) => rise.to(fold(i), { v: 0, duration: 1.5 + i * 0.05, ease: i < 2 ? "expo.out" : "back.out(1.2)" }, 0.2 + i * 0.085));
    };
    Promise.race([Film.ready, new Promise((done) => setTimeout(done, 4000))]).then(() => gone || context.add(enter));

    /* ---- The key press: it runs on its own clock, so it always hits as hard ---- */

    const title = SplitText.create("#end-title", { type: "words,chars", mask: "words", wordsClass: "line", charsClass: "char" });
    const loose = knock(call);
    const release = gsap.timeline({ paused: true, onUpdate: place });
    release
      .to(keys, { "--down": 1, duration: 0.08, stagger: 0.05, ease: "power2.in" }, 0)
      .fromTo(Film, { wave: 0 }, { wave: 1, duration: 1.7, ease: "power2.out" }, 0.2)
      .to(keys, { "--down": 0, duration: 0.25, stagger: 0.03 }, 0.3)
      .to(press, { autoAlpha: 0, duration: 0.45, ease: "power1.out" }, 0.6)
      .add(loose.paused(false), 0.2)
      .to(out, { k: 1, duration: 1.1, ease: "expo.inOut" }, 0.3)
      .to(Film, { night: 1, duration: 2.8, ease: "power1.inOut" }, 0.35)
      .fromTo(root, { "--dim": 0 }, { "--dim": 1, duration: 1.5, ease: "power1.inOut" }, 0.35)
      .fromTo(title.chars, { yPercent: 125 }, { yPercent: 0, duration: 1, stagger: 0.022, ease: "expo.out" }, 1.25);

    let pressed = false;
    let forced = false;
    const PRESS = 5.9;
    const HOLD = 8; // the lights stay down, and nothing else happens, until here
    const LANDED = 9.6;
    const LAST = 9.8;
    const BEAT = 0.4; // how much of a screen you scroll for one step of the story
    const depth = (beats) => Math.round(hero.offsetHeight * BEAT * beats);

    /* ---- The scroll: each thing arrives and takes its share of the window ---- */

    let pastHero = false;
    let direction = 1;
    const drawNav = () => {
      nav.classList.toggle("is-hidden", pastHero && direction > 0);
      nav.classList.toggle("is-solid", pastHero);
    };

    // The next section already lies in place under the hero while the film travels to it.
    const lay = () => (lap.style.marginTop = -(hero.offsetHeight + depth(LAST - HOLD)) + "px");
    lay();
    ScrollTrigger.addEventListener("refreshInit", lay);
    choose.classList.add("arriving");

    const story = gsap.timeline({
      defaults: { ease: "none" },
      onUpdate() {
        const now = story.time();
        const want = forced || now >= PRESS;
        if (now >= PRESS) forced = false;
        if (want !== pressed) {
          pressed = want;
          want ? release.timeScale(1).play() : release.timeScale(2).reverse();
        }
        if (land.k > 0.01 && release.progress() < 1) release.timeScale(6);
        const landed = land.k > 0.998;
        hero.classList.toggle("landing", land.k > 0);
        hero.classList.toggle("landed", landed);
        choose.classList.toggle("arriving", !landed);
        film.hidden = landed;
        place();
      },
      scrollTrigger: { trigger: hero, start: "top top", end: () => "+=" + depth(LAST), pin: true, scrub: 0.35, onRefresh: () => (measure(), place()) },
    });

    const say = (index, from, to) => {
      story.fromTo(lines[index], { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: 0.25, ease: "power2.out" }, from).to(lines[index], { autoAlpha: 0, duration: 0.18 }, to);
    };
    const come = (name, at) => story.to(pile, { [name]: 1, duration: 0.7, ease: "power3.inOut" }, at);

    story
      .to(copy, { autoAlpha: 0, x: -24, duration: 0.5, ease: "power1.in" }, 0)
      .to(cue, { opacity: 0, duration: 0.3 }, 0)
      .to(go, { k: 1, duration: 1.1, ease: "power2.inOut" }, 0.1);
    say(0, 1, 1.95);
    say(1, 2.15, 3.7);
    come("tabs", 2.1);
    come("bar", 2.35);
    come("room", 2.65);
    come("buttons", 2.95);
    say(2, 3.85, 4.9);
    story
      .set(lines[3], { visibility: "visible" }, 5.02)
      .fromTo(keys, { autoAlpha: 0, y: 22 }, { autoAlpha: 1, y: 0, duration: 0.4, stagger: 0.08, ease: "back.out(1.5)" }, 5.02)
      .to(lines[4], { opacity: 0, duration: 0.25 }, HOLD - 0.3)
      .to(land, { k: 1, duration: LANDED - HOLD, ease: "power2.inOut" }, HOLD)
      .fromTo(demo, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.7 }, HOLD + 0.5)
      .fromTo("[data-appear]", { autoAlpha: 0, y: 14 }, { autoAlpha: 1, y: 0, duration: 0.6, stagger: 0.1, ease: "power2.out" }, LANDED - 0.8)
      .to({}, { duration: 0.01 }, LAST - 0.01);
    gsap.set(lines[4], { visibility: "visible" });

    ScrollTrigger.create({ trigger: choose, start: "top top", end: () => "+=" + depth(LAST - HOLD), pin: true });

    const landing = () => story.scrollTrigger.start + depth(LAST);
    const toFilm = () => {
      forced = true;
      goTo(story.scrollTrigger.start + depth(PRESS + 1), 1);
      if (!pressed) {
        pressed = true;
        release.timeScale(1).play();
      }
    };
    press.addEventListener("click", toFilm);
    const onKey = (event) => {
      if (!(event.altKey && event.shiftKey && event.key.toLowerCase() === "h")) return;
      if (!story.scrollTrigger.isActive || story.time() > PRESS || event.repeat) return;
      event.preventDefault();
      // From the very top, let everything arrive before it is swept away.
      goTo(story.scrollTrigger.start + depth(PRESS + 1), story.time() < 5 ? 3 : 1);
    };
    addEventListener("keydown", onKey, true);

    // Links within the page. "Your turn" starts where the film has landed, not where its section begins.
    const onLink = (event) => {
      const link = event.target.closest('a[href^="#"]');
      if (!link || event.defaultPrevented) return;
      const target = $(link.getAttribute("href"));
      if (!target) return;
      event.preventDefault();
      const top = target === hero ? 0 : target === choose ? landing() + 2 : target.getBoundingClientRect().top + scrollY;
      goTo(top, 1.8);
      // Coming from a link, you get the menu bar back at the other end.
      gsap.delayedCall(2, () => {
        direction = -1;
        drawNav();
        if (link.classList.contains("skip")) (target.querySelector("button, a") || target).focus({ preventScroll: true });
      });
    };
    addEventListener("click", onLink);

    ScrollTrigger.create({
      start: 0,
      end: "max",
      onUpdate(self) {
        pastHero = self.scroll() > landing() - 4;
        direction = self.direction;
        drawNav();
      },
    });

    /* ---- The smaller reveals ---- */

    for (const heading of $$("[data-lines]")) {
      SplitText.create(heading, {
        type: "lines",
        mask: "lines",
        linesClass: "line",
        autoSplit: true,
        onSplit: (self) => gsap.from(self.lines, { yPercent: 135, duration: 1.4, ease: "expo.out", stagger: 0.1, scrollTrigger: { trigger: heading, start: "top 86%", once: true } }),
      });
    }
    for (const node of $$("[data-reveal]")) {
      gsap.from(node, { y: 28, autoAlpha: 0, duration: 1.4, ease: "expo.out", scrollTrigger: { trigger: node, start: "top 88%", once: true } });
    }

    /* ---- The strip ---- */

    const band = $("#band");
    const strip = { k: 0 };
    let peel = null;
    const lead = SplitText.create(".peel-lead", { type: "words" });
    gsap
      .timeline({ defaults: { ease: "none" }, scrollTrigger: { trigger: "#peel", start: "top top", end: "+=120%", pin: true, scrub: 0.35 } })
      .fromTo(lead.words, { opacity: 0.16 }, { opacity: 1, duration: 0.05, stagger: 0.012 }, 0)
      .to(strip, { k: 1, duration: 0.72, ease: "power1.inOut", onUpdate: () => peel && peel.draw(strip.k) }, 0.14)
      .fromTo(".peel-foot", { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 0.12, ease: "power2.out" }, 0.74)
      .to({}, { duration: 0.08 });
    // After the film, so the graphics card compiles one thing at a time.
    Film.ready.then(() => (gone ? null : Peel($("#peel-canvas"), paintBar))).then((made) => {
      peel = made;
      if (!peel || gone) return;
      const fit = () => {
        peel.resize({ top: band.offsetTop, height: band.offsetHeight });
        peel.draw(strip.k);
      };
      fit();
      ScrollTrigger.addEventListener("refresh", fit);
    });

    /* ---- Two windows ---- */

    duo.fall = knock(yours);
    gsap
      .timeline({ defaults: { ease: "none" }, scrollTrigger: { trigger: "#pair", start: "top 98%", end: "center 60%", scrub: 0.4 } })
      .fromTo("#yours", { rotationY: 16, xPercent: -6, z: -120 }, { rotationY: 0, xPercent: 0, z: 0 }, 0)
      .fromTo("#theirs", { rotationY: -16, xPercent: 6, z: -120 }, { rotationY: 0, xPercent: 0, z: 0 }, 0);
    ScrollTrigger.create({ trigger: "#pair", start: "center 62%", once: true, onEnter: () => gsap.delayedCall(0.5, () => !duo.touched && !duo.clear && clearYours(true)) });

    /* ---- The keys: they come in, and a ripple runs along them ---- */

    const board = [...caps.values()];
    gsap.set(board, { y: 16, autoAlpha: 0 });
    ScrollTrigger.create({
      trigger: "#board",
      start: "top 84%",
      once: true,
      onEnter() {
        gsap.to(board, { y: 0, autoAlpha: 1, duration: 0.9, ease: "expo.out", stagger: 0.05, clearProps: "transform,visibility,opacity" });
        board.forEach((key, i) => gsap.delayedCall(0.9 + i * 0.09, () => strike(key, 420)));
      },
    });

    installSteps();
    cinema();

    ScrollTrigger.refresh();
    place();

    return () => {
      gone = true;
      Film.rise.fill(0);
      ScrollTrigger.removeEventListener("refreshInit", lay);
      press.removeEventListener("click", toFilm);
      removeEventListener("keydown", onKey, true);
      removeEventListener("click", onLink);
      lap.style.marginTop = "";
      choose.classList.remove("arriving");
      for (const node of [screen, canvas, ...stills, rig, copy, ...Object.values(part), ...labels]) node.removeAttribute("style");
    };
  }

  // The front of the strip: Chrome's bar, as large as a billboard.
  function paintBar(ctx, width, height) {
    ctx.fillStyle = "#2d2e30";
    ctx.fillRect(0, 0, width, height);
    const narrow = width < 700;
    const size = Math.min(height * 0.19, width * (narrow ? 0.045 : 0.0175));
    const font = (weight) => `${weight} ${size}px "Google Sans", Roboto, "Segoe UI", system-ui, Arial, sans-serif`;
    const words = narrow ? "Sharing this tab" : "Sharing this tab to meet.google.com";
    ctx.textBaseline = "middle";
    ctx.font = font(500);
    const stop = ctx.measureText("Stop sharing").width + size * 1.9;
    ctx.font = font(400);
    const said = ctx.measureText(words).width;
    const icon = size * 1.4;
    let x = (width - Math.min(width, 1120)) / 2 + parseFloat(getComputedStyle($(".peel-lead")).paddingLeft);
    const y = height / 2;

    ctx.strokeStyle = "#a8c7fa";
    ctx.lineWidth = size * 0.105;
    ctx.lineJoin = ctx.lineCap = "round";
    ctx.beginPath();
    ctx.roundRect(x, y - icon * 0.4, icon, icon * 0.68, icon * 0.07);
    ctx.moveTo(x + icon * 0.5, y + icon * 0.13);
    ctx.lineTo(x + icon * 0.5, y - icon * 0.2);
    ctx.moveTo(x + icon * 0.36, y - icon * 0.07);
    ctx.lineTo(x + icon * 0.5, y - icon * 0.21);
    ctx.lineTo(x + icon * 0.64, y - icon * 0.07);
    ctx.moveTo(x + icon * 0.26, y + icon * 0.46);
    ctx.lineTo(x + icon * 0.74, y + icon * 0.46);
    ctx.stroke();
    x += icon + size * 0.8;
    ctx.fillStyle = "#e3e3e3";
    ctx.fillText(words, x, y + size * 0.05);
    x += said + size * 1.3;
    ctx.fillStyle = "#a8c7fa";
    ctx.beginPath();
    ctx.roundRect(x, y - size, stop, size * 2, size);
    ctx.fill();
    ctx.fillStyle = "#062e6f";
    ctx.font = font(500);
    ctx.fillText("Stop sharing", x + size * 0.95, y + size * 0.05);
  }

  // The three steps, acted out on the bench beside them. Click a step to see it again.
  function installSteps() {
    const bench = $("#bench");
    const steps = $$("#steps li");
    const zip = $("#b-zip");
    const folder = $("#b-folder");
    const pointer = $("#b-pointer");
    const url = $("#b-url");
    const icon = $("#b-icon");
    const address = url.textContent;
    const typed = { n: 0 };
    // Where something on the bench is, for the pointer to go to.
    const spot = (node, dx = 0.5, dy = 0.5) => {
      const from = bench.getBoundingClientRect();
      const to = $(node).getBoundingClientRect();
      const scale = from.width / bench.offsetWidth || 1;
      return { x: (to.left - from.left + to.width * dx) / scale, y: (to.top - from.top + to.height * dy) / scale };
    };
    const unit = () => bench.offsetWidth / 100;
    const step = (index) => () => steps.forEach((node, i) => node.classList.toggle("now", i === index));
    const click = (at) => tl.to(pointer, { scale: 0.8, duration: 0.09, yoyo: true, repeat: 1 }, at);

    const tl = gsap.timeline({ paused: true, defaults: { ease: "power3.inOut", duration: 0.7 } });
    gsap.set(pointer, { x: () => unit() * 96, y: () => unit() * 90 });
    gsap.set(steps, { "--done": 0 });

    // 1. The zip lands, shakes, and a folder springs out of it.
    tl.call(step(0), null, 0.001)
      .set("#b-page", { opacity: 0 }, 0)
      .set(icon, { scale: 0 }, 0)
      .set(typed, { n: 0, onUpdate: null }, 0)
      .call(() => (url.textContent = ""), null, 0.002)
      .set("#b-row", { opacity: 0, y: -10 }, 0)
      .set("#b-card", { opacity: 0 }, 0)
      .fromTo(zip, { autoAlpha: 0, y: () => unit() * -70, rotation: -16, scale: 1 }, { autoAlpha: 1, y: 0, rotation: 0, duration: 0.95, ease: "bounce.out" }, 0.1)
      .to(zip, { rotation: 5, duration: 0.07, repeat: 7, yoyo: true, ease: "sine.inOut" }, 1.25)
      .to(zip, { scale: 0.2, autoAlpha: 0, duration: 0.28, ease: "power2.in" }, 1.85)
      .fromTo(folder, { autoAlpha: 0, scale: 0.2, x: 0, y: 0, rotation: -10 }, { autoAlpha: 1, scale: 1, rotation: 0, duration: 0.9, ease: "elastic.out(1, 0.55)" }, 2.02)
      .to(steps[0], { "--done": 1, duration: 2.6, ease: "none" }, 0.1)
      .addLabel("two", 2.9)
      // 2. The address, then the switch.
      .call(step(1), null, 2.9)
      .to(folder, { x: () => unit() * 33, y: () => unit() * 27, scale: 0.62 }, 2.9)
      .to(typed, { n: address.length, duration: 0.95, ease: "none", onUpdate: () => (url.textContent = address.slice(0, Math.round(typed.n))) }, 3.3)
      .to("#b-page", { opacity: 1, duration: 0.35 }, 4.35)
      .set(pointer, { visibility: "visible" }, 4.4)
      .to(pointer, { x: () => spot("#b-dev", 0.45, 0.5).x, y: () => spot("#b-dev", 0.45, 0.5).y, duration: 0.85 }, 4.4)
      .call(() => $("#b-dev").classList.toggle("on", tl.time() >= 5.3), null, 5.33)
      .to("#b-row", { opacity: 1, y: 0, duration: 0.5, ease: "back.out(2)" }, 5.5)
      .to(steps[1], { "--done": 1, duration: 3, ease: "none" }, 2.9)
      .addLabel("three", 6.2)
      // 3. The folder becomes the extension, and the extension gets its place in the toolbar.
      .call(step(2), null, 6.2)
      .to(pointer, { x: () => spot("#b-load").x, y: () => spot("#b-load").y }, 6.2)
      .to(folder, { x: () => unit() * -24, y: () => unit() * 3, scale: 0.5, rotation: -8, duration: 0.8 }, 7.15)
      .to(folder, { scale: 0.1, autoAlpha: 0, duration: 0.25, ease: "power2.in" }, 7.9)
      .fromTo("#b-card", { scale: 0.7, transformOrigin: "20% 50%" }, { opacity: 1, scale: 1, duration: 0.8, ease: "elastic.out(1, 0.6)" }, 8.05)
      .to(pointer, { x: () => spot(".bw-tools svg").x, y: () => spot(".bw-tools svg").y, duration: 0.8 }, 8.6)
      .to(icon, { scale: 1, duration: 0.9, ease: "elastic.out(1.1, 0.5)" }, 9.55)
      .to(pointer, { autoAlpha: 0, x: "+=60", y: "+=90", duration: 0.6 }, 10.1);
    click(5.24);
    click(6.95);
    click(9.42);
    tl.time(0.01);
    step(0)();

    ScrollTrigger.create({ trigger: bench, start: "top 62%", once: true, onEnter: () => tl.play(0) });
    steps.forEach((node, i) =>
      node.addEventListener("click", (event) => {
        if (event.target.closest("a, button")) return;
        const from = [0, "two", "three"][i];
        $("#b-dev").classList.toggle("on", i === 2);
        tl.play(from);
      })
    );
  }

  // The small stage at the end: the curtains part as it comes into view.
  function cinema() {
    const tl = gsap.timeline({ defaults: { ease: "none" }, scrollTrigger: { trigger: "#cinema", start: "top 88%", end: "bottom 94%", scrub: 0.5 } });
    for (const [side, sign] of [["left", -1], ["right", 1]]) {
      $$(`.drape.${side} i`).forEach((fold, i) => tl.fromTo(fold, { x: 0, scaleX: 1.06 }, { x: () => sign * i * fold.offsetWidth * 0.9, scaleX: 0.34, duration: 0.8, ease: "power2.inOut" }, (4 - i) * 0.03));
    }
    tl.fromTo("#cinema", { "--open": 0 }, { "--open": 1, duration: 0.7 }, 0.2).fromTo(".c-text > *", { y: 18, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.3, stagger: 0.08, ease: "power2.out" }, 0.55);
  }
})();
