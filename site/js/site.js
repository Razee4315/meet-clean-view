// Clean View website.
//   1. The small Meet window in "Keep the chat" that follows the tiles and keys.
//   2. The hero: a pinned scene where Meet's things pile onto the screen, and one key press clears them.
//   3. Smooth scrolling and the smaller reveals.
// Without the animation libraries, or with reduced motion, the page is still complete: it just stands still.
(() => {
  "use strict";

  const root = document.documentElement;
  const $ = (selector, parent = document) => parent.querySelector(selector);
  const $$ = (selector, parent = document) => [...parent.querySelectorAll(selector)];

  /* ---------- 1. The window that follows your choices ---------- */

  const demo = $("#demo");
  const master = $("#d-on");
  const tiles = $$(".tile[data-key]");
  const caption = $("#d-caption");
  const choice = { on: false, chat: false, people: false, bar: false, full: false, fill: false };

  // Sizes are in hundredths of the window's width, the same unit the CSS uses.
  const WIDTH = 100;
  const HEIGHT = 62.5;
  const BROWSER_BARS = 5.6;
  const CHAT = 28.4;
  const CALL_BUTTONS = 6;

  function drawDemo() {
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

    master.setAttribute("aria-checked", String(choice.on));
    for (const tile of tiles) tile.setAttribute("aria-checked", String(choice[tile.dataset.key]));

    $("#d-on-label").textContent = choice.on ? "Clean View is on" : "Turn on Clean View";
    $("#d-panel").toggleAttribute("data-off", !choice.on);
    const kept = [choice.chat && "chat", choice.people && "people", choice.bar && "call buttons"].filter(Boolean);
    const list = kept.length ? `the screen${kept.length > 1 ? ", " + kept.slice(0, -1).join(", ") : ""} and ${kept[kept.length - 1]}` : "only the screen";
    caption.textContent = choice.on ? `Showing ${list}` : "Meet as usual";
  }

  function flip(key) {
    choice[key] = !choice[key];
    drawDemo();
  }

  master.addEventListener("click", () => flip("on"));
  for (const tile of tiles) tile.addEventListener("click", () => flip(tile.dataset.key));

  // The extension's own keys work here too, while this part of the page is on screen.
  let demoOnScreen = false;
  new IntersectionObserver(([entry]) => (demoOnScreen = entry.isIntersecting), { threshold: 0.35 }).observe(demo);
  const KEYS = { c: "chat", v: "people", b: "bar", f: "full", z: "fill" };
  addEventListener("keydown", (event) => {
    if (!demoOnScreen || event.ctrlKey || event.metaKey || event.repeat) return;
    if (event.target.closest && event.target.closest("input, textarea, select, [contenteditable]")) return;
    const key = event.key.toLowerCase();
    if (event.altKey && event.shiftKey && key === "h") flip("on");
    else if (!event.altKey && KEYS[key]) flip(KEYS[key]);
    else return;
    event.preventDefault();
  });
  drawDemo();

  /* ---------- 2. The hero ---------- */

  const hero = $("#top");
  const copy = $("#hero-copy");
  const captions = $("#captions");
  const pose = $("#call-pose");
  const call = $("#call");
  const screen = $("#screen");
  const slot = $("#slot");
  const nav = $("#nav");

  // Where Meet puts the shared screen: the empty tile in the window.
  function slotBox() {
    let x = 0;
    let y = 0;
    for (let node = slot; node && node !== call; node = node.offsetParent) {
      x += node.offsetLeft;
      y += node.offsetTop;
    }
    return { x, y, w: slot.offsetWidth, h: slot.offsetHeight };
  }
  function placeScreen() {
    const box = slotBox();
    Object.assign(screen.style, { left: box.x + "px", top: box.y + "px", width: box.w + "px", height: box.h + "px" });
    measure();
  }
  // How much of the window Meet leaves for the picture, worked out from the window itself.
  function measure() {
    const box = slotBox();
    const share = Math.round((100 * box.w * box.h) / (call.offsetWidth * call.offsetHeight));
    if (share > 0 && share < 100) $("#share-left").textContent = share + "%";
  }
  const show = () => root.classList.remove("will-move");

  const ready = window.gsap && window.ScrollTrigger && window.SplitText;
  if (!ready) {
    show();
    placeScreen();
    addEventListener("resize", placeScreen);
    return;
  }

  gsap.registerPlugin(ScrollTrigger, SplitText);
  ScrollTrigger.config({ ignoreMobileResize: true });
  const media = gsap.matchMedia();
  let lenis = null;

  media.add("(prefers-reduced-motion: reduce)", () => {
    show();
    placeScreen();
    addEventListener("resize", placeScreen);
    return () => removeEventListener("resize", placeScreen);
  });

  media.add("(prefers-reduced-motion: no-preference)", (context) => {
    root.classList.add("motion");
    placeScreen();

    /* Smooth scrolling, on devices with a mouse. One loop drives both libraries. */
    let tick = null;
    if (window.Lenis && matchMedia("(hover: hover) and (pointer: fine)").matches) {
      lenis = new Lenis({ anchors: true });
      lenis.on("scroll", ScrollTrigger.update);
      tick = (time) => lenis.raf(time * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);
    }

    let stopped = false;
    const fonts = Promise.race([document.fonts.ready, new Promise((done) => setTimeout(done, 2500))]);
    fonts.then(() => !stopped && context.add(build));

    return () => {
      stopped = true;
      if (tick) gsap.ticker.remove(tick);
      if (lenis) lenis.destroy();
      lenis = null;
      root.classList.remove("motion");
      root.style.removeProperty("--dim");
      nav.classList.remove("is-hidden", "is-solid");
      show();
    };
  });

  function build() {
    const pieces = (name) => $$(`.piece[data-piece="${name}"]`, call);
    const lines = $$(".cap > span", captions);
    const keys = $$(".cap-keys kbd", captions);
    const picture = $("img", screen);
    const end = $("#hero-end");
    measure();

    // The window's two resting places: under the headline, and under the lines of the story.
    const poses = () => {
      const width = hero.offsetWidth;
      const height = hero.offsetHeight;
      const wide = width >= 900;
      const top = captions.offsetTop + captions.offsetHeight + (wide ? 30 : 20);
      const room = height - top - (wide ? 36 : 24);
      const scale = Math.min(wide ? 0.66 : 0.78, room / height);
      const story = { scale, y: top + Math.max(0, (room - scale * height) / 2) };
      const peek = { scale: wide ? 0.6 : 0.8, y: Math.max(copy.offsetTop + copy.offsetHeight + (wide ? 56 : 36), height * 0.3) };
      return { peek, story };
    };
    const full = { left: 0, top: 0, width: () => call.offsetWidth, height: () => call.offsetHeight };
    const tile = { left: () => slotBox().x, top: () => slotBox().y, width: () => slotBox().w, height: () => slotBox().h };

    /* The opening: the headline rises, and the screen follows. Nothing else moves. */
    const headline = SplitText.create("#headline", { type: "lines", mask: "lines", linesClass: "line" });
    gsap.set(headline.lines, { yPercent: 135 });
    gsap.set("[data-intro]", { autoAlpha: 0, y: 14 });
    gsap.set(call, { autoAlpha: 0, y: 70 });
    show();
    gsap
      .timeline({ defaults: { ease: "expo.out" } })
      .to(headline.lines, { yPercent: 0, duration: 1.5, stagger: 0.12 }, 0.15)
      .to("[data-intro]", { autoAlpha: 1, y: 0, duration: 1.4, stagger: 0.1 }, 0.55)
      .to(call, { autoAlpha: 1, y: 0, duration: 1.8 }, 0.5);

    /* The scroll: Meet's things arrive one by one, then one key press sends them all away. */
    let progress = 0;
    let pastHero = false;
    let direction = 1;
    const FILM_FROM = 0.72; // from here on the screen has the whole view to itself
    const drawNav = () => {
      const filmShowing = progress > FILM_FROM && !pastHero;
      nav.classList.toggle("is-hidden", filmShowing || (pastHero && direction > 0));
      nav.classList.toggle("is-solid", pastHero);
    };

    const story = gsap.timeline({
      id: "story",
      defaults: { ease: "none" },
      scrollTrigger: {
        trigger: hero,
        start: "top top",
        end: "+=380%",
        pin: true,
        scrub: 0.7,
        invalidateOnRefresh: true,
        onRefresh: measure,
        onUpdate(self) {
          progress = self.progress;
          drawNav();
        },
      },
    });
    const say = (index, from, to) => {
      story.fromTo(lines[index], { yPercent: 135 }, { yPercent: 0, duration: 0.6, ease: "power3.out" }, from);
      if (to) story.to(lines[index], { yPercent: -135, duration: 0.45, ease: "power2.in" }, to);
    };
    const arrive = (name, from, at) => story.fromTo(pieces(name), from, { x: 0, y: 0, xPercent: 0, yPercent: 0, autoAlpha: 1, duration: 0.8, ease: "power3.out" }, at);

    story
      .to(copy, { y: -40, autoAlpha: 0, duration: 0.8, ease: "power2.in" }, 0)
      .to("#cue", { autoAlpha: 0, y: 10, duration: 0.4 }, 0)
      .fromTo(pose, { x: 0, y: () => poses().peek.y, scale: () => poses().peek.scale }, { y: () => poses().story.y, scale: () => poses().story.scale, duration: 1.4, ease: "power2.inOut" }, 0)
      .fromTo("#skip-story", { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4 }, 0.8)
      .fromTo(screen, full, { ...tile, borderRadius: () => call.offsetWidth * 0.009, duration: 1.2, ease: "power2.inOut" }, 2.7);

    // 1. What you wanted.
    say(0, 0.7, 2.1);

    // 2. What Meet gives you: each thing lands with its name on it.
    say(1, 2.5, 4.7);
    arrive("sharebar", { yPercent: -100 }, 2.5);
    arrive("chrome", { yPercent: -160 }, 2.65);
    arrive("tiles", { autoAlpha: 0, xPercent: 18 }, 2.95);
    arrive("chip", { autoAlpha: 0, y: 10 }, 3.2);
    arrive("controls", { yPercent: 105 }, 3.3);

    // 3. What is left for the video.
    say(2, 5.1, 6.6);
    story
      .to($$(".tag", call), { autoAlpha: 0, duration: 0.4 }, 5.0)
      .fromTo("#ring", { autoAlpha: 0, scale: 1.03 }, { autoAlpha: 1, scale: 1, duration: 0.7, ease: "power3.out" }, 5.2);

    // 4. The key press. Three keys go down together; everything that was added lets go at once.
    say(3, 7.0);
    story
      .to(keys, { y: 5, scale: 0.96, duration: 0.18, stagger: 0.07, ease: "power2.in" }, 8.0)
      .to(keys, { y: 0, scale: 1, duration: 0.3, stagger: 0.07, ease: "power2.out" }, 8.3)
      .to([...$$(".piece", call), "#ring"], { autoAlpha: 0, duration: 0.6, ease: "power2.out" }, 8.3)
      .to(root, { "--dim": 1, duration: 1.2, ease: "power2.inOut" }, 8.3)
      .to(screen, { ...full, borderRadius: 0, duration: 1.3, ease: "power3.inOut" }, 8.4)
      .to(lines[3], { yPercent: -135, duration: 0.45, ease: "power2.in" }, 9.0)
      .to(["#skip-story", "#progress"], { autoAlpha: 0, duration: 0.4 }, 9.0)
      .to(pose, { y: 0, scale: 1, duration: 1.8, ease: "power3.inOut" }, 9.0)
      .to(call, { borderRadius: 0, duration: 1.8 }, 9.0)
      .fromTo(picture, { scale: 1.08 }, { scale: 1, duration: 3 }, 9.0)
      .fromTo($$(".mask > span", end), { yPercent: 135 }, { yPercent: 0, duration: 0.8, ease: "power3.out" }, 10.6)
      .fromTo($(".end-sub", end), { autoAlpha: 0 }, { autoAlpha: 0.78, duration: 0.6 }, 11.2)
      .to({}, { duration: 0.6 })
      .fromTo("#progress", { scaleX: 0 }, { scaleX: 1, duration: 9 }, 0);
    gsap.set(captions, { visibility: "visible" });

    // The keys are real: click them, or press Alt Shift H, and the page plays the rest for you.
    const playToFilm = () => {
      const trigger = story.scrollTrigger;
      const target = trigger.start + (trigger.end - trigger.start) * 0.985;
      if (lenis) lenis.scrollTo(target, { duration: 2.4 });
      else window.scrollTo({ top: target, behavior: "smooth" });
    };
    $("#press").addEventListener("click", playToFilm);
    addEventListener("keydown", (event) => {
      if (!(event.altKey && event.shiftKey && event.key.toLowerCase() === "h")) return;
      if (!story.scrollTrigger.isActive || progress > FILM_FROM) return;
      event.preventDefault();
      playToFilm();
    });

    // As the film scrolls away it lags behind a little, and its caption goes first.
    gsap
      .timeline({ defaults: { ease: "none" }, scrollTrigger: { trigger: "#choose", start: "top bottom", end: "top top", scrub: true } })
      .to(pose, { yPercent: 20 }, 0)
      .to(end, { y: -60, autoAlpha: 0 }, 0);

    ScrollTrigger.create({
      trigger: "#choose",
      start: "top 45%",
      end: "max",
      onToggle(self) {
        pastHero = self.isActive;
        drawNav();
      },
      onUpdate(self) {
        direction = self.direction;
        drawNav();
      },
    });

    /* ---------- 3. The smaller reveals ---------- */

    for (const heading of $$("[data-lines]")) {
      SplitText.create(heading, {
        type: "lines",
        mask: "lines",
        linesClass: "line",
        autoSplit: true,
        onSplit: (self) =>
          gsap.from(self.lines, {
            yPercent: 135,
            duration: 1.4,
            ease: "expo.out",
            stagger: 0.1,
            scrollTrigger: { trigger: heading, start: "top 86%", once: true },
          }),
      });
    }

    for (const node of $$("[data-reveal]")) {
      gsap.from(node, { y: 28, autoAlpha: 0, duration: 1.4, ease: "expo.out", scrollTrigger: { trigger: node, start: "top 88%", once: true } });
    }

    for (const group of [".fact", ".steps li"]) {
      gsap.set(group, { y: 30, autoAlpha: 0 });
      ScrollTrigger.batch(group, {
        start: "top 88%",
        once: true,
        onEnter: (nodes) => gsap.to(nodes, { y: 0, autoAlpha: 1, duration: 1.4, ease: "expo.out", stagger: 0.12 }),
      });
    }

    // The paper pieces drift a little as they pass, slower than the page.
    for (const art of $$(".fact-art")) {
      gsap.fromTo(art, { yPercent: 14 }, { yPercent: -14, ease: "none", scrollTrigger: { trigger: art.parentElement, start: "top bottom", end: "bottom top", scrub: true } });
    }
    gsap.fromTo(".facts-bg", { yPercent: -6 }, { yPercent: 6, ease: "none", scrollTrigger: { trigger: ".facts", start: "top bottom", end: "bottom top", scrub: true } });

    // Walking into the cinema.
    gsap.fromTo("#cinema-in", { scale: 1.14 }, { scale: 1, ease: "none", scrollTrigger: { trigger: ".cinema", start: "top bottom", end: "bottom bottom", scrub: true } });

    ScrollTrigger.refresh();
  }
})();
