// The website: what search engines read, and that the page works with and without its motion.
import { test, expect } from "@playwright/test";
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inflateRawSync } from "node:zlib";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = path.join(root, "site");
const LIVE = "https://razee4315.github.io/meet-clean-view/";
const HOME = "http://localhost/meet-clean-view/"; // never leaves the machine: every request is answered below
const PAGES = ["", "hide-google-meet-controls/", "remove-sharing-this-tab-bar/", "google-meet-full-screen/"];
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2" };

test.use({ channel: "chromium", viewport: { width: 1280, height: 720 } });

let problems;
test.beforeEach(async ({ page }) => {
  problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
  await page.route("**/*", async (route) => {
    const url = route.request().url();
    if (!url.startsWith(HOME)) {
      problems.push("asked another server for " + url);
      return route.abort();
    }
    let file = path.join(SITE, decodeURIComponent(new URL(url).pathname.replace("/meet-clean-view/", "")));
    if (url.endsWith("/")) file = path.join(file, "index.html");
    if (!existsSync(file)) {
      problems.push("missing " + url);
      return route.fulfill({ status: 404 });
    }
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: await readFile(file) });
  });
});
test.afterEach(() => expect(problems).toEqual([]));

// What makes the page wider than the window: nothing, or the parts that do (a failed test then names them).
const tooWide = (page) =>
  page.evaluate(() => {
    const by = document.documentElement.scrollWidth - innerWidth;
    if (by <= 0) return [];
    const parts = [...document.querySelectorAll("body *")].filter((node) => {
      if (node.getBoundingClientRect().right <= innerWidth + 1) return false;
      for (let up = node.parentElement; up && up !== document.body; up = up.parentElement) if (getComputedStyle(up).overflowX !== "visible") return false;
      return true;
    });
    return [`${by}px too wide at ${innerWidth}`, ...parts.map((node) => `${node.tagName}#${node.id}.${node.getAttribute("class")} up to ${Math.round(node.getBoundingClientRect().right)}`)];
  });

test.describe("what search engines read", () => {
  for (const name of PAGES) {
    test(name || "the front page", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(HOME + name);
      const found = await page.evaluate(() => {
        const content = (selector) => document.querySelector(selector)?.getAttribute("content") || "";
        return {
          title: document.title,
          description: content('meta[name="description"]'),
          canonical: document.querySelector('link[rel="canonical"]').href,
          ogUrl: content('meta[property="og:url"]'),
          image: content('meta[property="og:image"]'),
          headings: document.querySelectorAll("h1").length,
          noAlt: [...document.images].filter((image) => !image.hasAttribute("alt")).length,
          data: [...document.querySelectorAll('script[type="application/ld+json"]')].map((node) => JSON.parse(node.textContent)),
          links: [...document.querySelectorAll("a[href]")].map((link) => link.href),
          ids: [...document.querySelectorAll("[id]")].map((node) => node.id),
        };
      });
      expect(found.title.length).toBeLessThanOrEqual(60);
      expect(found.title).toMatch(/Meet|meet\.google\.com/);
      expect(found.description.length).toBeGreaterThan(70);
      expect(found.description.length).toBeLessThanOrEqual(160);
      expect(found.canonical).toBe(LIVE + name);
      expect(found.ogUrl).toBe(LIVE + name);
      expect(existsSync(path.join(SITE, found.image.replace(LIVE, "")))).toBe(true);
      expect(found.headings).toBe(1);
      expect(found.noAlt).toBe(0);
      expect(found.data).toHaveLength(1);
      expect(new Set(found.ids).size).toBe(found.ids.length);

      for (const link of found.links.filter((l) => l.startsWith(HOME))) {
        const [address, part] = link.replace(HOME, "").split("#");
        const file = path.join(SITE, address, address === "" || address.endsWith("/") ? "index.html" : "");
        expect(existsSync(file), link).toBe(true);
        if (part) expect(await readFile(file, "utf8"), link).toContain(`id="${part}"`);
      }
      await page.setViewportSize({ width: 360, height: 740 }); // and it fits a small phone
      // Chrome takes a moment to lay the page out for the new width. What stays too wide still fails.
      await expect.poll(() => tooWide(page)).toEqual([]);
      expect(await readFile(path.join(SITE, "sitemap.xml"), "utf8")).toContain(`<loc>${LIVE + name}</loc>`);
    });
  }

  test("the version is the extension's", async () => {
    const { version } = JSON.parse(await readFile(path.join(root, "extension", "manifest.json"), "utf8"));
    const html = await readFile(path.join(SITE, "index.html"), "utf8");
    expect(html).toContain(`"softwareVersion": "${version}"`);
    expect(html).toContain(`Clean View for Google Meet <span>${version}</span>`);
  });
});

test("the download holds the extension as it is now (npm run site:zip)", async () => {
  const zip = await readFile(path.join(SITE, "clean-view.zip"));
  const packed = new Map();
  for (let at = zip.readUInt32LE(zip.length - 6); zip.readUInt32LE(at) === 0x02014b50; ) {
    const [size, name, local] = [zip.readUInt32LE(at + 20), zip.readUInt16LE(at + 28), zip.readUInt32LE(at + 42)];
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    packed.set(zip.toString("utf8", at + 46, at + 46 + name), inflateRawSync(zip.subarray(start, start + size)));
    at += 46 + name;
  }
  const source = path.join(root, "extension");
  const files = (await readdir(source, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath, entry.name));
  expect(packed.size).toBe(files.length);
  for (const file of files) {
    const name = "clean-view/" + path.relative(source, file).replaceAll("\\", "/");
    expect(packed.get(name)?.equals(await readFile(file)), name).toBe(true);
  }
});

test.describe("standing still, for people who asked for less motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("the headline shows, and the keys clear the call", async ({ page }) => {
    await page.goto(HOME);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("#share-left")).toHaveText(/^\d\d%$/);
    await page.locator("#press").click();
    await expect(page.locator('#call .piece[data-piece="bar"]')).toBeHidden();
  });

  test("the window you can try follows the buttons and the keys", async ({ page }) => {
    await page.goto(HOME);
    await page.locator("#demo").scrollIntoViewIfNeeded();
    await page.locator("#d-on").click();
    await expect(page.locator("#d-caption")).toHaveText("Showing only the screen");
    await page.keyboard.press("c");
    await page.keyboard.press("b");
    await expect(page.locator("#d-caption")).toHaveText("Showing the screen, chat and call buttons");
    await page.keyboard.press("Escape");
    await expect(page.locator("#d-caption")).toHaveText("Meet as usual");
  });
});

test.describe("in motion", () => {
  const settled = (page) => page.waitForFunction(() => window.ScrollTrigger && ScrollTrigger.getAll().length > 5);
  const scrollTo = async (page, share) => {
    await page.evaluate((s) => scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * s), share);
    await page.waitForTimeout(500);
  };

  test("everything piles up, one key press clears it, and scrolling back undoes that", async ({ page }) => {
    await page.goto(HOME);
    await settled(page);
    const barAt = () => page.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector('#call [data-piece="bar"]')).transform).f);
    expect(await barAt()).toBeLessThan(-10); // Chrome's bar waits above the window
    await page.evaluate(() => scrollTo(0, innerHeight * 1.7));
    await expect.poll(barAt).toBe(0);
    await expect(page.locator(".say-still")).toBeVisible();
    await page.keyboard.press("Alt+Shift+H");
    await expect.poll(() => page.evaluate(() => Film.night), { timeout: 20_000 }).toBeGreaterThan(0.9);
    await expect(page.locator('#call [data-piece="bar"] .piece-in')).toBeHidden();
    await page.evaluate(() => scrollTo(0, 0));
    await expect.poll(() => page.evaluate(() => Film.night), { timeout: 20_000 }).toBe(0);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("the film lands in the window you can try", async ({ page }) => {
    await page.goto(HOME);
    await settled(page);
    await page.getByRole("link", { name: "Try it" }).click();
    await expect(page.locator("#top")).toHaveClass(/landed/, { timeout: 20_000 });
    await page.locator("#d-on").click();
    await expect(page.locator("#d-caption")).toHaveText("Showing only the screen");
  });

  test("nothing sticks out sideways, and the headline and button fit a short window", async ({ page }) => {
    for (const [width, height] of [[1536, 682], [820, 1180], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await page.goto(HOME);
      await settled(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), String(await tooWide(page))).toBe(0);
      await expect(page.getByRole("heading", { level: 1 })).toBeInViewport({ ratio: 1 });
      await expect(page.locator(".hero-actions .btn")).toBeInViewport({ ratio: 1 });
    }
  });

  test("the whole page can be scrolled through", async ({ page }) => {
    await page.goto(HOME);
    await settled(page);
    for (const share of [0.2, 0.4, 0.5, 0.65, 0.75, 0.85, 1]) await scrollTo(page, share);
    await expect(page.locator(".c-text .btn")).toBeVisible();
    await expect(page.locator(".foot")).toBeInViewport();
    await expect(page.locator("#nav")).toHaveClass(/is-solid/); // up to the very last pixel
  });

  test("without WebGL there are still pictures instead of the film", async ({ page }) => {
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
        return kind.startsWith("webgl") ? null : get.call(this, kind, ...rest);
      };
    });
    await page.goto(HOME);
    await settled(page);
    await expect(page.locator("html")).not.toHaveClass(/film-on/);
    await expect(page.locator("#screen .still").first()).toBeVisible();
    await scrollTo(page, 1);
    await expect(page.locator("#c-screen .still")).toBeVisible();
  });

  test("the words don't wait for the film, and the window comes with it", async ({ page }) => {
    // The film can't start without its paper, so hold that back. That works the same on fast and slow machines.
    let release;
    const held = new Promise((done) => (release = done));
    await page.route("**/assets/paper.webp", async (route) => {
      await held;
      await route.fallback();
    });
    await page.goto(HOME, { waitUntil: "commit" });
    const now = () =>
      page.evaluate(() => {
        const shown = (id) => getComputedStyle(document.getElementById(id)).visibility === "visible";
        return { headline: shown("headline"), window: shown("rig"), film: document.documentElement.classList.contains("film-on") };
      });
    await page.waitForSelector("#rig", { state: "attached" });
    await expect.poll(now).toEqual({ headline: true, window: false, film: false });
    release();
    await expect.poll(now, { timeout: 20_000 }).toEqual({ headline: true, window: true, film: true });
  });
});

test("every page gets by with the small font file", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const fonts = new Set();
  page.on("request", (request) => request.url().endsWith(".woff2") && fonts.add(path.basename(request.url())));
  for (const name of [...PAGES, "404.html"]) {
    fonts.clear();
    await page.goto(HOME + name);
    // Hidden words count too. One character outside the small file makes every visitor fetch the whole font as well.
    await page.evaluate(() => document.fonts.load("16px Bricolage", document.body.textContent));
    expect([...fonts], name || "the front page").toEqual(["bricolage.woff2"]);
  }
});
