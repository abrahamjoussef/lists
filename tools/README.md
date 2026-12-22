# Demo video, slides and browser tests

Everything on the site's About pages is made from the real app, so it can be re-made after any change.
All of it runs against a local server with in-memory data:

```bash
cd server && dotnet run            # http://localhost:5080 (restart it before each run below for clean data)
```

| What | Command | Writes |
|---|---|---|
| Demo video, English | `node tools/demo-video/record-video.js en` | `about/demo.mp4`, `about/poster.jpg`, `tools/demo-video/narration-times-en.json` |
| Demo video, Arabic | `node tools/demo-video/record-video.js ar` | `about/demo-ar.mp4`, `about/poster-ar.jpg`, `tools/demo-video/narration-times-ar.json` |
| Slide screenshots | `node tools/slides/take-screenshots.js en` and `... ar` | `tools/slides/shots/<lang>/` (not committed) |
| Logo and app icons | `node tools/make-icons.js` (colours from `scripts/themes.js`) | `icons/theme-*.svg`, `icons/icon.svg`, `icons/icon-maskable.svg`, the PNG icons |
| Slides | `node tools/slides/render-slides.js` | `about/slides/slide-NN.jpg`, `about/slides/ar/slide-NN.jpg` |
| Website phone screens | `node tools/slides/site-shots.js` (after the slide screenshots) | `about/shots/<lang>/*.jpg` |
| Server tests | `dotnet test tests/SharedLists.Tests` (add `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080` with `npx firebase emulators:start --only firestore --project demo-lists` running to check the Firestore store too) | — |
| Test cases list | `node tools/test-cases.js` (after adding or renaming a browser test; `npm test` checks it) | `tests/TEST-CASES.md` |
| Browser tests | `npm run test:e2e` (server started with `Auth__AttemptsPerMinute=1000 Admin__Emails=admin@example.com Email__Host=127.0.0.1 Email__Port=2525 Email__Tls=false`; the tests catch the emails themselves) | — |

- **What the video says** (captions and narration, both languages) is in `tools/demo-video/video-script.js`; what it does on screen is in `record-video.js`.
  After recording, copy the times from `tools/demo-video/narration-times-*.json` into `CUE_SETS` in `about/index.html` (the site speaks the narration with the visitor's own voice).
- **What the slides say** is in `tools/slides/slide-content.js`; the numbers on the Quality slide come from `tools/slides/test-counts.json`.
- Needs Node 22, `npm ci` (Playwright), Chromium (`npx playwright install chromium`) and ffmpeg.
- Without internet access to cdnjs and Google Fonts, set `SIGNALR_JS` and `FONTS_DIR` (see `tools/demo-video/app-harness.js`).
- The video frames the app in an iframe; the app normally refuses that (`X-Frame-Options: DENY`), so `record-video.js` lifts it for its own local browser only.
