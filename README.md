<p align="center">
  <img src="assets/social-preview.png" alt="SnapCraft Chrome Screenshot Extension" width="100%" />
</p>

# SnapCraft

**Capture any page, mark it up, and share it. All on your own computer.**

SnapCraft is a Chrome extension that takes screenshots of what you see, of a whole scrolling page, or of any area you drag. You can then annotate, hide private details, style the image, and save it as PNG, JPG, WebP or PDF. Nothing is uploaded anywhere.

Install it by loading it in Chrome (see [Getting started](#getting-started)). It is not on the Chrome Web Store yet. A [publishing guide](docs/CHROME_STORE_PUBLISHING_GUIDE.md) is included.

> **Good to know:** Chrome does not let any extension capture `chrome://` pages, other extensions' pages or the Chrome Web Store. SnapCraft tells you when this happens.

---

## What you can do

### Capture the way you want
- **Visible screen:** grab exactly what you see in the tab.
- **Full page:** SnapCraft scrolls the page for you and stitches it into one tall image. Sticky headers are hidden after the first section so they do not repeat, and a progress box with a Cancel button shows while it works.
- **Inner scrolling panels:** in web apps where only a panel scrolls (mail, dashboards), SnapCraft finds that panel and captures all of it.
- **Any area:** drag a box, resize it from any edge, or click a small element to snap to it. Even tiny areas work.
- **Capture delay:** pick Off, 3s or 5s in the popup (10s in Settings). A countdown shows on the page, so you can open a menu or hover first.
- **Keyboard shortcuts:** `Alt + Shift + V` (visible), `Alt + Shift + F` (full page), `Alt + Shift + A` (area). Change them any time at `chrome://extensions/shortcuts`.

### Edit and annotate
- Crop, rectangle, circle, arrow, line, pen, highlighter, text and numbered step badges.
- **Spotlight:** dim everything except the area you drag.
- **Hide sensitive info:** pixelate or blur any area, or press **Auto-redact** to hide emails, card numbers, phone numbers and password fields that SnapCraft found on the page while capturing.
- Undo, redo, zoom and Fit Screen.
- **Paste or drop** any image into the editor to edit it too.

### Make it look good
- **Style panel:** gradient or white background, padding, rounded corners, shadow and an optional browser-window frame. You see it live, and it is applied when you copy, download or make a PDF.

### Save and share
- **Copy** to the clipboard in one click.
- **Download** as PNG, JPG or WebP, with a quality setting.
- **PDF:** very tall pages are split across pages. An untouched huge page is rebuilt at full quality.
- **Auto-copy / auto-save:** skip the editor, copy to the clipboard or save a file straight to Downloads (optionally into a subfolder, with your own file-name template).
- **History:** recent captures are kept on your computer. Open, download or delete them from the popup or Settings.

---

## How it works

```mermaid
flowchart LR
  User([You]) -->|popup, shortcut| BG[Background service worker]
  BG -->|inject + messages| CS[Content script on the page]
  CS -->|area box, scroll plan, sensitive text| BG
  BG -->|captureVisibleTab| Chrome[(Chrome tab capture)]
  BG -->|stitch slices| ST[Stitcher: OffscreenCanvas]
  ST --> DB[(IndexedDB history)]
  BG -->|copy, download| OUT[Clipboard / Downloads]
  DB --> ED[Editor page: canvas, style, PDF]
  ED --> OUT
  SET[(chrome.storage settings)] --- BG
  SET --- ED
```

1. **Visible:** the background worker waits out any delay, notes where sensitive text sits, captures the tab, saves it and then copies, downloads or opens the editor as your settings say.
2. **Area:** the content script draws the selection box. After you confirm, it removes the box, waits for the page to repaint, captures the tab and crops it to your box.
3. **Full page:** the content script scrolls step by step (or scrolls the inner panel). For each step the background captures one slice. It then stitches the slices into one image. Pages too big for one canvas are kept as slices so exports stay sharp.
4. **Editor:** the image opens in `editor.html` on two stacked canvases (picture and live preview). Exports are drawn from the canvas with the Style options applied.

---

## Tech stack

| Area | What |
|---|---|
| Extension framework | [WXT](https://wxt.dev) on Vite, Chrome Manifest V3 |
| UI | [React 18](https://react.dev) and TypeScript |
| Styling and icons | [Tailwind CSS 3](https://tailwindcss.com) and [Lucide](https://lucide.dev) |
| Image work | HTML5 Canvas and OffscreenCanvas (no image libraries) |
| PDF | A small built-in PDF writer (`services/pdf.ts`) |
| Storage | IndexedDB for images, `chrome.storage.sync` for settings |
| Tests | Node's built-in test runner |

---

## Getting started

### Requirements
- Node.js 18 or newer
- Google Chrome or another Chromium browser (Edge, Brave, Arc)

### Run it

```bash
git clone https://github.com/Opitien/Snapcraft.git
cd Snapcraft
npm install
npm run build
```

Then load it in Chrome:

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose the `.output/chrome-mv3` folder.
3. Pin **SnapCraft** to your toolbar.
4. After you reload the extension, refresh any tab you want to capture.

### Environment variables

None. SnapCraft has no server, no API keys and no `.env` file.

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Starts WXT with live reload in a test Chrome |
| `npm run build` | Builds the extension into `.output/chrome-mv3` |
| `npm run zip` | Builds and zips it for the Chrome Web Store |
| `npm run compile` | Type-checks the code |
| `npm test` | Runs the unit tests (restricted URLs, scroll steps, crop math) |

---

## Project structure

```text
entrypoints/
  background.ts      # Service worker: shortcuts, capture flow, copy/download, history
  content.ts         # Injected into pages: area box, scroll capture, countdown, toasts
  popup/             # Toolbar popup
  editor/            # Editor page
  settings/          # Settings and history page
components/
  popup/             # Popup pieces
  editor/            # Toolbar and canvas
features/
  visible-capture/   # Viewport capture, restricted-page check
  area-capture/      # Selection overlay and crop
  full-page/         # Scroll controller and stitcher
  editor/            # Canvas engine and Style (beautify) rendering
  redact/            # Finds emails, cards, phones, passwords on the page
services/
  db.ts              # IndexedDB history and thumbnails
  storage.ts         # Settings
  downloads.ts       # Download and clipboard helpers
  filename.ts        # File-name templates, formats, subfolders
  pdf.ts             # PDF writer
types/               # Shared types and message definitions
test/                # Unit tests
docs/                # Chrome Web Store publishing guide
```

---

## Deployment

- Build with `npm run zip` and upload the zip from `.output/` to the Chrome Web Store.
- Follow [docs/CHROME_STORE_PUBLISHING_GUIDE.md](docs/CHROME_STORE_PUBLISHING_GUIDE.md) for listing text, images and review tips.
- The privacy policy is in [PRIVACY_POLICY.md](PRIVACY_POLICY.md).

---

## Status and limits

- Chrome cannot capture `chrome://` pages, other extensions' pages or the Web Store.
- Content inside cross-origin iframes that scroll on their own cannot be scrolled by the extension.
- Browsers limit one canvas to about 32,767px per side. Taller pages are shown downscaled in the editor. PDF export of an untouched tall page keeps full quality.
- Pages over about 80 million pixels are stitched in the editor, not in the background, so Auto-copy and Auto-save are skipped for them.
- Auto-redact only knows about text visible at the moment of capture, and only for emails, card numbers (checked with the Luhn test), phone numbers and password fields. Always check the result before sharing.
- Pages that move elements with scroll scripts (parallax) can show visual seams in full-page captures.
- Clipboard copy after capture needs the page to have focus. A few pages may block it.

---

## Security

- **Everything stays on your computer.** There are no network requests, accounts, analytics or uploads.
- Permissions are kept small:
  - `activeTab` and host access: to capture the tab you choose.
  - `scripting`: to add the area box and scroll capture to a page on demand.
  - `storage`: to remember your settings.
  - `downloads`: to save files to your Downloads folder.
  - `clipboardWrite`: to copy a capture to your clipboard.
- No secrets live in this repo. Never commit a `.env` file.
