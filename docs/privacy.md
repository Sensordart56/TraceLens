# Privacy model

TraceLens is designed for explicit, visible, short-lived observation of one tab.
It is not designed for employee monitoring, parental surveillance, background
analytics, or continuous browser history collection.

## What is collected

- Session start/end timestamps and status.
- The page origin and a route shape such as `/:segment/:segment`.
- Generic page-view, link/button, scroll-milestone, tab-visibility, pause/resume,
  and skipped-capture events.
- Event-driven visible-viewport screenshots that pass the capture guard.
- Local visual labels and relative similarity scores from screenshot pixels.

## What is never collected

- Keystrokes or keyboard events.
- Input, textarea, select, content-editable, or form values.
- Clicked text, CSS selectors, element attributes, or coordinates.
- Query strings, URL fragments, page titles, referrers, or readable path segments.
- Cookies, tokens, local/session storage, clipboard data, network bodies, audio,
  video streams, desktop pixels, or background-tab screenshots.

## Sensitive capture guard

Before every screenshot, the page checks locally for a password field, focused
editable control, non-empty input/textarea, or content-editable region. It sends
only a safe/unsafe boolean. Unsafe captures are skipped and the stored reason is
generic.

This is not pixel redaction. TraceLens does not inspect or blur regions in a
screenshot. Visible information outside form controls can still appear, which is
why recording is explicit, limited to one tab, visibly indicated, and deletable.

## Permission boundary

TraceLens uses `activeTab`, so access begins with an extension click and survives
only same-origin navigation. Cross-origin navigation pauses recording until the
user explicitly resumes. The manifest has no persistent all-sites or broad tabs
permission.

## Local data control

The API listens only on loopback. Screenshots are SQLite BLOBs rather than loose
files. The dashboard can delete a session or the entire database contents. No
telemetry or cloud fallback exists.

The server's CORS policy permits Chrome extension origins, limits request content
types and upload size, and returns no credential material. This is suitable for a
single-user local MVP, not a hardened multi-user service.
