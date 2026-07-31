# Architecture

## Components

TraceLens is an npm-workspace TypeScript project with three boundaries:

- `apps/extension`: Manifest V3 service worker, guarded page observer, popup,
  and dashboard.
- `apps/server`: loopback Express API, Node SQLite store, local analysis queue,
  and deterministic demo pages.
- `packages/contracts`: strict Zod request schemas and shared response types.

The local server binds to `127.0.0.1:4318`; it is not reachable on the LAN. The
extension is the only intended API client. The demo site is ordinary static HTML
served from the same loopback process.

## Monitoring flow

1. Clicking the extension grants Chrome's temporary `activeTab` access.
2. Start creates a database session and programmatically injects the observer
   into that tab only.
3. The observer shows the indicator and emits only whitelisted event shapes.
4. The service worker confirms the sender tab ID before accepting any event.
5. Dragging the indicator stores a viewport position in the existing
   `chrome.storage.session` monitoring state. It follows same-tab navigation,
   is re-clamped on resize, and resets when a new recording starts.
6. A screenshot is considered on page ready, meaningful button click, or manual
   request from either Snapshot control. Automatic capture is limited to once per
   10 seconds. Manual requests bypass that timer, while every route shares the
   50-capture session limit and the same safety pipeline.
7. The worker verifies that the monitored tab is active and asks the page's
   sensitive capture guard before calling `captureVisibleTab`.
8. The JPEG/PNG and strict metadata are uploaded as multipart data.

Cross-origin navigation revokes `activeTab`; failed reinjection moves TraceLens
to `paused_permission`. The user must open the popup on the same monitored tab
and explicitly resume.

## Persistence and API

Node 22's built-in `node:sqlite` stores three tables:

- `sessions`: lifecycle, initial origin, and extension version.
- `events`: server timestamp, whitelisted kind, origin, route shape, and strict
  metadata JSON.
- `captures`: screenshot BLOB, hash, trigger, analysis state, model identifier,
  labels, and bounded error text.

Foreign-key cascades make session deletion remove every event and screenshot in
one database operation. SQLite WAL mode is enabled.

Main API endpoints:

```text
GET    /api/health
POST   /api/sessions
POST   /api/sessions/:id/events
POST   /api/sessions/:id/captures
POST   /api/sessions/:id/finish
GET    /api/sessions
GET    /api/sessions/:id
GET    /api/captures/:id/image
POST   /api/captures/:id/retry
DELETE /api/sessions/:id
DELETE /api/data
```

## Visual classification

`Xenova/clip-vit-base-patch32` runs through Transformers.js and quantized ONNX
weights. The classifier receives the stored screenshot bytes and compares them
with eight fixed visual-context prompts. Only the top three label/score pairs
are stored.

Inference runs through a single-concurrency in-process queue so upload does not
wait for model initialization. A missing model changes only the capture's
analysis state to `failed`; session recording and dashboard access continue.

The dashboard recap is deterministic aggregation over counts and the most common
top visual label. It is not generated text and makes no claim about user intent.

## Deliberate engineering choices

- Event-driven `captureVisibleTab` was chosen over `tabCapture` to avoid a video
  stream and offscreen-document lifecycle.
- Temporary `activeTab` was chosen over `<all_urls>` for a meaningful permission
  boundary.
- Origins and route shapes such as `/:segment/:segment` are stored instead of
  path text, queries, fragments, titles, or referrers.
- The feature is called a **sensitive capture guard**, not redaction, because
  unsafe screenshots are skipped rather than pixel-modified.
- Local SQLite and CLIP were chosen over hosted storage and paid APIs to keep the
  reviewer flow reproducible and private.
