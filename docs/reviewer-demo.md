# Reviewer demonstration

## Setup

```powershell
npm ci
npm run model:prepare
npm run build
npm start
```

Load `apps/extension/dist` as an unpacked extension at `chrome://extensions` and
pin TraceLens. Use `127.0.0.1`, not `localhost`, because the manifest deliberately
grants only the exact loopback host used by the server.

## Two-minute product flow

1. Open `http://127.0.0.1:4318/demo/`.
2. Click TraceLens and review the disclosure. Start on this tab.
3. Confirm the red `REC` badge and in-page indicator.
4. Open Research, scroll beyond 50%, and follow its Shop link.
5. Click one “Save for later” button, then visit Media.
6. Stop the session from the popup or indicator.
7. Open the dashboard and select the new session.
8. Point out the origin/route-shape timeline, screenshot cards, model identifier,
   relative visual matches, and deterministic recap.
9. Delete the session and confirm it disappears.

## Privacy checks

- Navigate to another origin during recording: the session pauses and requires an
  explicit resume on that same tab.
- Focus or populate a form control on a test page, then request a screenshot: a
  generic `capture_skipped` event is stored instead of pixels.
- Switch to another tab: that tab is never captured.

## Graceful no-model flow

To demonstrate the fallback on a fresh checkout, skip `npm run model:prepare`.
The session and screenshots still appear; analysis is marked failed with the
exact preparation command. Downloaded weights can be removed by deleting the
ignored `.trace-lens/models` directory while the server is stopped.
