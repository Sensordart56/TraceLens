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
- As of this submission, `npm audit --omit=dev` reports the current Sharp advisory
  inherited through Transformers.js (`GHSA-f88m-g3jw-g9cj`). The upstream package
  pins Sharp 0.34.x. Risk is reduced by the loopback boundary, Chrome-generated
  JPEG/PNG inputs, strict MIME checks, and a 5 MB limit, but this dependency must
  be upgraded before treating the server as a production service.
- The explicit `@img/colour` and `detect-libc` dependencies, plus optional Windows
  Sharp runtime package, work around npm 10 omitting Sharp's declared support
  packages in the tested Windows workspace. Other platforms use Sharp's normal
  platform-specific optional dependency resolution.
- There is no authentication, encryption at rest, multi-user isolation, cloud
  synchronization, Web Store packaging, or production deployment.
