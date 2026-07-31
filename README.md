# TraceLens

TraceLens is a transparent, local-first Chrome extension that records a small,
sanitized activity timeline for one explicitly selected tab. Event-driven
screenshots are stored through a loopback API in SQLite and classified locally
from their pixels with CLIP.

It is deliberately a visual activity journal, not a surveillance product: no
typing, form values, cookies, tokens, clipboard data, network payloads, or
continuous video are collected.

## What the MVP demonstrates

- Manifest V3 extension with explicit Start, Pause, Resume, Snapshot, and Stop.
- A draggable in-page status handle with Pause/Resume, Snapshot, and Stop while
  a session is active. Its position lasts only for that recording session.
- A persistent `REC` badge and in-page monitoring indicator.
- Page views, generic link/button clicks, scroll milestones, and tab visibility.
- Event-driven screenshots with a sensitive capture guard and strict throttling.
- Loopback-only Express API and SQLite persistence, including screenshot BLOBs.
- Local CLIP fixed-label visual classification with top-three relative matches,
  using `Xenova/clip-vit-base-patch32`.
- Extension dashboard with deterministic recap, timeline, images, AI status,
  retry, per-session deletion, and delete-all.
- A deterministic local demo site that avoids personal browsing data.

## Genuine local demo

![TraceLens recording the deterministic Research page with Snapshot, Pause, and Stop controls](docs/assets/recording-controls.png)

*The unpacked extension recording the privacy-safe Research page. Snapshot uses
the same guarded capture pipeline as automatic captures.*

![TraceLens dashboard showing the recorded timeline and local CLIP visual matches](docs/assets/dashboard-analysis.png)

*The completed local session with its deterministic recap, stored screenshot,
and fixed-label CLIP results. No mock data or cloud AI service is used.*

## Prerequisites

- Node.js 22.x and npm 10+
- Current desktop Google Chrome
- Internet only for `npm ci` and the one-time model download

No API key, paid cloud service, Python, Docker, or Chrome Web Store account is
required.

## Quick start

From the repository root:

```powershell
npm ci
npm run model:prepare
npm run build
npm start
```

`model:prepare` downloads the free quantized CLIP weights into the ignored
`.trace-lens/models` directory. It may be skipped: recording, storage, deletion,
and the dashboard still work, while captures clearly show analysis as unavailable.

Load the extension:

1. In Chrome, enter `chrome://extensions` in the address bar.
2. Turn on **Developer mode** in the top-right corner.
3. Choose **Load unpacked**.
4. Select the `apps/extension/dist` folder inside this repository.
5. Pin TraceLens from Chrome's Extensions menu so its recording badge remains
   visible.

The server is available only at `http://127.0.0.1:4318`. Runtime data is stored
in `.trace-lens/tracelens.sqlite` and is excluded from Git.

## Safe reviewer demo

1. Open `http://127.0.0.1:4318/demo/`.
2. Open TraceLens, read the disclosure, and choose **Start on this tab**.
3. Visit **Research**, scroll beyond 50%, and use the top-right **Snapshot**
   button.
4. Visit **Shop**, click a safe “Save for later” button, and take another
   in-page snapshot.
5. Visit **Media** and take a third in-page snapshot.
6. Choose **Stop** in the top-right controls.
7. Reopen TraceLens and choose **Open dashboard**.
8. Show the sanitized events, screenshots, local visual classifications, and
   deterministic recap.
9. Delete the session to demonstrate local data control.

Automatic captures are intentionally limited to one per ten seconds. The
in-page Snapshot button uses the same safety pipeline but bypasses that automatic
timer, making the reviewer demonstration predictable. The popup's **Take
snapshot** button remains available as a fallback.

The demo pages make no external requests and contain no forms or user data. A
more detailed checklist is in [docs/reviewer-demo.md](docs/reviewer-demo.md).

## Permissions

| Permission | Why it is needed |
| --- | --- |
| `activeTab` | Temporary access after an explicit extension click; revoked when the tab changes origin. |
| `scripting` | Injects the indicator and sanitized event observer into only the selected tab. |
| `storage` | Keeps the active session state across service-worker suspension. |
| `http://127.0.0.1:4318/*` | Sends data to and reads data from the local TraceLens API. |

There is no `<all_urls>`, `tabs`, history, clipboard, cookies, web request,
desktop capture, microphone, or camera permission.

## Commands

```text
npm run dev             Start the server from TypeScript with reload
npm run model:prepare   Download/verify the local CLIP model
npm run build           Build contracts, server, popup, worker, and dashboard
npm start               Start the already-built loopback server
npm test                Run focused unit and API integration tests
npm run typecheck       Type-check every workspace
npm run verify          Type-check, test, build, and validate the manifest
```

After changing extension code, run `npm run build` and click Reload on the
extension card in `chrome://extensions`.

## Architecture and privacy

The data path is:

```text
popup / selected-page indicator
              ↓
Manifest V3 service worker
              ↓
127.0.0.1 API → SQLite → local CLIP queue
              ↑
      extension dashboard
```

- [Architecture and API](docs/architecture.md)
- [Privacy model](docs/privacy.md)
- [Known limitations](docs/limitations.md)

CLIP performs fixed-label visual classification. It does not generate captions
or infer intent. Scores shown in the dashboard are relative similarities across
the configured labels, not calibrated confidence.

## Verification and Git history

CI runs `npm ci` and `npm run verify` on Node 22 without downloading model
weights. Real model preparation and a Chrome-rendered demo screenshot were also
verified locally.

Development uses meaningful feature branches merged with non-fast-forward merge
commits. No feature history is squashed. Inspect it with:

```powershell
git log --graph --oneline --decorate --all
```

## License

MIT
