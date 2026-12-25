<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/banner-dark.webp" />
    <img src="docs/readme/banner-light.webp" width="880" alt="Clean View for Google Meet. Lights down, screen up." />
  </picture>
</p>

<br />

A Chrome extension that hides Google Meet's controls and leaves the shared screen, plus the parts of Meet you choose to keep, such as chat. It can also share a tab to your call without Chrome's "Sharing this tab" bar.

<br />

<p align="center">
  <img src="docs/readme/before.webp" width="49%" alt="A Meet call with its top bar, tiles, chat and buttons" />
  <img src="docs/readme/clean-view-chat.webp" width="49%" alt="The shared screen with Meet's chat beside it and a small control bar" />
</p>
<p align="center"><sub>Meet as usual, and clean view with chat</sub></p>

With chat switched off, and after the control bar fades, only the screen is left:

<p align="center">
  <img src="docs/readme/clean-view.webp" width="880" alt="The shared screen filling the window with nothing on top" />
</p>

<sub>The pictures on this page show the stand-in Meet page that the tests use, not a real call.</sub>

<br />

## Install

<img src="docs/readme/spot-install.webp" align="right" width="24%" alt="" />

1. Open `chrome://extensions` in Chrome.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the **`extension`** folder inside this project.
4. Click the puzzle-piece icon in the Chrome toolbar and pin **Clean View**.

A short guide opens in a new tab the first time, with these steps and the keys. You can open it again from **How it works** in the menu.

After changing or updating any file in `extension`, press the reload arrow on the extension's card in `chrome://extensions`, then reload your Meet tab.

<br clear="right" />

## The menu

Click the **Clean View** icon while you are on your Meet call:

<p align="center">
  <img src="docs/readme/menu.webp" width="360" alt="The menu: a large main switch at the top, a small picture of the window showing what will be on screen, and five tiles for chat, people, call buttons, full screen and fill" />
</p>

Press **Turn on clean view**. The small picture shows what each choice does before you make it, and the line under it says what is on screen.

| Switch | What it does |
| --- | --- |
| **Turn on clean view** | Turns the whole thing on or off. Same as `Alt+Shift+H`. |
| **Chat** | Keeps Meet's chat panel on screen, beside the shared screen. It is the real chat, so you read, type and scroll as usual. Clean view opens Meet's chat for you. If you close the chat in Meet, this switches off with it. |
| **People** | Shows the other people in the call as small round pictures beside the shared screen, never on top of it: their camera when it is on, their picture or the first letter of their name when it is off. They sit in the black above the picture or to its right; when there is none, the picture gives up a thin strip. |
| **Call buttons** | Keeps Meet's row of buttons (mic, camera, leave) along the bottom. |
| **Full screen** | Puts the whole browser window in full screen: no tabs, no address bar. |
| **Fill the screen** | Crops the edges of the picture instead of leaving black bars. |

Your choices are remembered. With everything on it looks like this:

<p align="center">
  <img src="docs/readme/clean-view-all.webp" width="880" alt="The shared screen with a small round picture of the other person above it, chat on the right and Meet's buttons along the bottom" />
</p>

### Keys while clean view is on

| Key | What it does |
| --- | --- |
| `F` or double-click | Full screen |
| `C` | Show or hide chat |
| `V` | Show or hide the people in the call |
| `B` | Show or hide the call buttons |
| `Z` | Fill the screen, or fit the whole picture |
| `+` and `-` | Zoom in and out, to read small text. `0` shows the whole picture again |
| `N` | Next video (only when there is more than one) |
| `P` | Pop the screen out into a small floating window |
| `Esc` | Back to Meet |

You can also zoom with `Ctrl` and the mouse wheel, or by pinching on a touchpad: the spot under the mouse stays where it is. Drag the zoomed picture, or use the arrow keys, to look around.

Move the mouse over the screen to bring back the control bar, which has a button for each of these. It fades again once the mouse is still, and stays up while nothing is being shared. The first few times you turn clean view on, a line at the top reminds you of this and of `Esc`. Meet's own shortcuts still work, for example `Ctrl+D` to mute.

While you are typing in the chat, letters go to the chat and not to these shortcuts. `Esc` takes the cursor out of the chat, and a second `Esc` goes back to Meet. The keys go by their place on the keyboard when it is set to another alphabet, such as Urdu, Arabic or Russian. `Tab` moves through the control bar and the parts of Meet you kept, never through Meet's hidden buttons. On a touch screen, a tap brings the control bar up.

<br />

## Sharing a tab without Chrome's bar

<img src="docs/readme/spot-share.webp" align="right" width="24%" alt="" />

When Meet shares a tab the normal way, Chrome puts a "Sharing … to this tab" bar on top of every tab. **That bar stays in full screen**, and no web page or extension can remove it once it is there.

A tab that is captured by an extension does not get that bar. Chrome shows a small icon on the tab instead. So Clean View can do the sharing for Meet:

<br clear="right" />

1. Join your Meet call. If Meet is already sharing something, stop that first.
2. Go to the tab you want to share (the video, the slides).
3. Click the **Clean View** icon on that tab and press **Share this tab to Meet**.
4. Your Meet call comes to the front and sharing starts. If it has not started by itself, click **Share screen** in Meet: no picker appears, the tab is shared straight away.

<p align="center">
  <img src="docs/readme/menu-share.webp" width="360" alt="The menu on another tab: a button that says Share this tab to Meet" />
</p>

Now there is no bar in Meet, none on the shared tab, and none in full screen. Stop sharing from Meet as usual.

Things to know about this way of sharing:

- You start it from the tab you want to share, because Chrome only lets an extension capture the tab its icon was clicked on.
- The shared tab's sound is sent to the call, and played to you through the Meet tab.
- It shares one tab. For a window or the whole screen, use Meet's own sharing (with Chrome's bar).

<br />

## Good to know

- **It follows the screen by itself.** Clean view shows the largest video on the page, which is normally the shared screen. If sharing stops, restarts, or starts after you turned clean view on, it switches by itself. With nothing shared it waits:

  <p align="center"><img src="docs/readme/waiting.webp" width="560" alt="A dark screen that says: Waiting for a screen share" /></p>

- **It ends with the call.** When you hang up, or the call is ended for everyone, clean view switches off by itself and shows what Meet has to say.
- **The display stays on.** While clean view is on and its tab is in front, the display does not go dark, so you can watch without touching the mouse.
- **Sharpness.** Meet sends a sharper picture to large tiles than to small ones. For the best picture, keep the shared screen as the main tile in Meet (pin it) before turning clean view on.
- **Nothing in Meet is changed.** Clean view is a black cover laid over the page, around the parts you keep. The one thing it does in Meet is open the chat for you when chat is switched on. The cursor stays out of the chat until you click in it, so the keys above keep working. Other people in the call see no difference.
- **Privacy.** The extension only runs on `meet.google.com`. It sends nothing anywhere. It stores only your menu choices and how many times it has shown the first-use tip, on your own computer.

<br />

## What has and has not been tested

<img src="docs/readme/spot-tested.webp" align="right" width="24%" alt="" />

The automated tests load the real extension into Chromium and open a stand-in Meet page served at `https://meet.google.com/`. They cover turning clean view on and off, following the shared screen, chat and call buttons showing through and working, typing and scrolling in chat, the end of a call, an update in the middle of one, the people bubbles, zooming and moving the picture, keeping the display on, every key and control, the menu, the guide, and bar-free sharing end to end. One test measures the page height to confirm that normal sharing adds Chrome's bar and keeps it in full screen, and that sharing through the extension adds none. GitHub runs them for every pull request and every push to `main`.

<br clear="right" />

They do **not** join a real Google Meet call, because that needs a signed-in Google account and a second person. These parts depend on the real Meet page and are the ones to check in a real call:

- Finding Meet's chat panel and button row. Clean view looks for their shape (a tall panel on the right with a text field; a wide row at the bottom with the hang-up button) because Meet's internal names change. If the row is not found, a strip of fixed height is kept instead. In languages written from right to left, where Meet is mirrored, the chat is looked for on the left.
- Noticing that the call is over. Clean view looks for Meet's hang-up button by its icon. Once it has seen the button, and then finds neither the button nor any video for three seconds, it switches off. If it never finds the button, it stays on until you press `Esc`.
- Opening Meet's chat. Clean view clicks Meet's chat button, which it finds by its English label ("Chat with everyone") or, in other languages, by its icon. If it finds neither, it tells you to open the chat with `Ctrl+Alt+C`.
- People with the camera off. Clean view looks for the mark Meet puts on each person's tile (`data-participant-id`) and for Google profile pictures outside the chat, and reads the name written beside them. A tile Meet has hidden still counts. If it finds nobody, the browser's console gets one line saying what the page held (counts only).
- Meet accepting a tab handed over by the extension when you click **Share screen**.
- Starting the share automatically. Clean view finds Meet's button by its English label ("Share screen" or "Present now") or, in other languages, by its icon. If it finds neither, you click the button yourself.

## How it works

```
extension/        the extension itself (this is the folder you load in Chrome)
  manifest.json
  background.js   toolbar icon, shortcut, full screen, passing a captured tab to Meet
  content.js      clean view, its controls, and the space left for chat and call buttons
  hook.js         runs inside the Meet page: gives Meet the captured tab when it asks for a screen
  popup/          the menu
  welcome/        the guide that opens after installing
  shared.css      the look the menu and the guide share
  icons/  fonts/
tests/            automated tests for the extension and the website, and the fake Meet page they run against
scripts/          icon, screenshot and website picture generators
docs/readme/      README pictures
site/             the website (plain HTML, CSS and JavaScript, no build step)
```

`content.js` covers the Meet page in black and plays a muted copy of the shared screen's video stream on top; Meet keeps playing the sound. It all lives in its own shadow DOM so Meet's styles and the extension's cannot affect each other.

The black is made of separate pieces placed around the chat and the call buttons, not one layer with holes cut in it. Chrome decides what a mouse wheel scrolls from the outlines of layers and ignores such holes, so with one layer the chat could be clicked and typed in but not scrolled.

## Tests

```
npm install
npx playwright install chromium
npm test
```

Other scripts: `npm run icons` redraws the toolbar icons, `npm run shots` retakes the screenshots in `docs/readme`.

## Website

The `site` folder is the website for the extension, live at <https://razee4315.github.io/meet-clean-view/>. Every push to `main` that touches the site or the extension publishes it again through the Website workflow. It needs no build step: any static file server can show it.

```
npm run site        serves it at http://localhost:4173 (uses Python's built-in server)
npm run site:zip    packs the extension folder into site/clean-view.zip, the file the Download button gives out
```

Run `npm run site:zip` again after changing anything in `extension`, so the download stays current.

The night scene on the site is not a video. `site/js/film.js` draws it live with WebGL, as sheets of cut paper, once for every screen on the page. `npm run site:pictures` draws the still versions of it (`day.webp`, `night.webp`) and the preview picture for shared links (`share.jpg`). GSAP and Lenis, which move the rest, are in `site/js/vendor`, so the page loads nothing from other servers. Without WebGL the still pictures show, and with reduced motion switched on the page has the same content standing still.

Three guides (`hide-google-meet-controls`, `remove-sharing-this-tab-bar`, `google-meet-full-screen`) answer what people search for. When you add or change a page, update `site/sitemap.xml` too. When the extension's version changes, change it in `site/index.html` as well: once in the structured data and once in the footer.

## Credits

The extension's text is set in [Bricolage Grotesque](https://github.com/ateliertriay/bricolage) by Mathieu Triay, used under the SIL Open Font License (`extension/fonts/LICENSE.txt`).

The banner and the small cut-paper illustrations on this page were made with an AI image generator. The night scene used as the shared screen is drawn by the website's own code. The screenshots themselves are real.

The website's animation uses [GSAP](https://gsap.com) (its own standard licence) and [Lenis](https://github.com/darkroomengineering/lenis) (MIT).
