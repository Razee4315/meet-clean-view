# Clean View for Google Meet

A Chrome extension. One click hides every Google Meet control and leaves only the shared screen. Click again and Meet comes back exactly as it was.

| Meet as usual | Clean view |
| --- | --- |
| ![A Meet call with its top bar, tiles and buttons](docs/before.png) | ![Only the shared screen, with a small floating control bar](docs/clean-view.png) |

The control bar fades away a couple of seconds after the mouse stops, so most of the time you see only the screen:

![The shared screen filling the window with nothing on top](docs/clean-view-idle.png)

## Install

1. Open `chrome://extensions` in Chrome.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the **`extension`** folder inside this project.
4. Click the puzzle-piece icon in the Chrome toolbar and pin **Clean View**.

After changing any file in `extension`, press the reload arrow on the extension's card in `chrome://extensions`.

## Use

In a Google Meet call, click the **Clean View** button in the toolbar, or press **Alt+Shift+H**. Do the same to turn it off.

While clean view is on:

| Key | What it does |
| --- | --- |
| `F` or double-click | Full screen |
| `Z` | Fill the screen, or fit the whole picture |
| `N` | Next video (only when there is more than one) |
| `P` | Pop the screen out into a small floating window |
| `Esc` | Back to Meet |

Move the mouse to bring back the control bar, which has a button for each of these.

Meet's own shortcuts still work while clean view is on, for example `Ctrl+D` to mute and `Ctrl+E` for the camera.

On a tab that is not Google Meet, the button opens a short help card instead:

<img src="docs/popup.png" width="300" alt="The help popup with a button to open Google Meet and a list of keys" />

## Good to know

- **The "Sharing this tab" bar at the top of Chrome.** That bar belongs to Chrome, not to Meet, and no extension is allowed to remove it. Full screen (`F`) hides it along with the address bar.
- **It follows the screen by itself.** Clean view shows the largest video on the page, which is normally the shared screen. If sharing stops, restarts, or starts after you turned clean view on, it switches by itself. With nothing shared it waits:

  ![A dark screen that says: Waiting for a screen share](docs/waiting.png)

- **Sharpness.** Meet sends a sharper picture to large tiles than to small ones. For the best picture, keep the shared screen as the main tile in Meet (pin it) before turning clean view on.
- **Nothing in the call changes.** Clean view is a layer on top of the page. It never clicks, moves or removes anything in Meet, and other people in the call see no difference.
- **Privacy.** The extension only runs on `meet.google.com`. It sends nothing anywhere. The one thing it stores is your fit/fill choice, on your own computer.

## How it works

`content.js` puts a full-window black layer over the Meet page and plays a muted copy of the shared screen's video stream in it. Meet keeps playing the sound. The layer lives in its own shadow DOM so Meet's styles and the extension's styles cannot affect each other.

```
extension/        the extension itself (this is the folder you load in Chrome)
  manifest.json
  background.js   toolbar button, icon state, popup routing
  content.js      clean view and its controls
  popup/          help card for tabs that are not Meet
  icons/  fonts/
tests/            automated tests and the fake Meet page they run against
scripts/          icon and screenshot generators
docs/             README pictures
```

## Tests

```
npm install
npx playwright install chromium
npm test
```

The tests load the real extension into Chromium and open a stand-in Meet page that is served at `https://meet.google.com/` with a strict content policy. They cover turning clean view on and off, following the shared screen as it starts, restarts and ends, every control and key, and the toolbar popup.

They do not join a real Google Meet call, because that needs a signed-in Google account and a second person.

Other scripts: `npm run icons` redraws the toolbar icons, `npm run shots` retakes the pictures in `docs`.

## Credits

Text is set in [Bricolage Grotesque](https://github.com/ateliertriay/bricolage) by Mathieu Triay, used under the SIL Open Font License (`extension/fonts/LICENSE.txt`).
