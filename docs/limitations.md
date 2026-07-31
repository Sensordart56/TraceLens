# Known limitations

- Only one explicitly selected tab can be monitored at a time.
- Only the active visible viewport is captured; full-page stitching, background
  tabs, browser chrome, other applications, audio, and video are out of scope.
- Cross-origin navigation pauses until the popup is opened and Resume is chosen.
- Chrome restart or extension reload during a session can leave the database row
  marked active. The row remains visible and deletable; automatic recovery was
  intentionally deferred.
- The sensitive capture guard skips common form-risk situations but cannot prove
  that every visible pixel outside a form is non-sensitive.
- CLIP provides fixed-label relative visual similarity. Browser interfaces are a
  difficult input and labels may be imperfect; no caption or intent claim is made.
- Initial model setup requires an internet download. No model weights are kept in
  Git. Without them, all non-AI functionality remains available.
- `node:sqlite` may print an experimental-feature warning on Node 22. The pinned
  runtime and tests cover the APIs used by this MVP.
- As of this submission, `npm audit --omit=dev` reports advisories inherited
  through Transformers.js for Sharp (`GHSA-f88m-g3jw-g9cj`) and ONNX Runtime's
  install-time ZIP helper (`GHSA-xcpc-8h2w-3j85`). Risk is reduced by the loopback
  boundary, Chrome-generated JPEG/PNG inputs, strict MIME checks, and a 5 MB limit,
  but these dependencies must be upgraded before treating the server as production.
- The explicit `@img/colour`, `detect-libc`, `global-agent`, and `adm-zip`
  dependencies, plus optional Windows Sharp runtime package, work around npm 10
  omitting transitive install/runtime helpers in the tested Windows workspace.
  Other platforms use Sharp's normal platform-specific optional dependency.
- There is no authentication, encryption at rest, multi-user isolation, cloud
  synchronization, Web Store packaging, or production deployment.
