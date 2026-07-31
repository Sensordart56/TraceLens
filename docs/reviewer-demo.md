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
2. Open TraceLens, review the disclosure, and choose **Start on this tab**.
3. If the indicator covers a page control, drag its status label to a clear spot;
   its position follows this tab for the rest of the session. Visit **Research**
   and scroll beyond 50%.
4. Use **Snapshot** in the top-right recording indicator.
5. Visit **Shop**, click one “Save for later” button, and take another in-page
   snapshot.
6. Visit **Media** and take a third in-page snapshot.
7. Choose **Stop** in the top-right recording indicator.
8. Reopen TraceLens, choose **Open dashboard**, and select the new session.
9. Show the origin/route-shape events, screenshot cards, local CLIP visual
   classifications, and deterministic recap.
10. Delete the session and confirm it disappears.

Automatic page-ready and meaningful-click captures are throttled to one per ten
seconds. In-page Snapshot requests bypass only that timer; they still require the
selected tab to be active, pass the sensitive capture guard, remain below the
session limit, and reach the local API. This makes the demonstration predictable
without weakening its privacy checks. The popup's **Take snapshot** action is a
fallback.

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
