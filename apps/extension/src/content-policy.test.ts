import { describe, expect, it } from "vitest";
import { eventCameFromOverlay, overlayControlStateForMode, snapshotFeedback } from "./content-policy";
import { controlStateForMode } from "./policy";

describe("recording overlay policy", () => {
  it("recognizes overlay clicks so they are not recorded as page interactions", () => {
    const overlay = {} as EventTarget;
    expect(eventCameFromOverlay([{} as EventTarget, overlay, {} as EventTarget], overlay)).toBe(true);
    expect(eventCameFromOverlay([{} as EventTarget], overlay)).toBe(false);
  });

  it("never describes a skipped safety check as a saved snapshot", () => {
    expect(snapshotFeedback({ status: "captured" }).label).toBe("Saved");
    expect(snapshotFeedback({ status: "skipped", reason: "sensitive_page" })).toEqual({
      label: "Skipped",
      title: "Skipped because the page may contain sensitive form data.",
    });
  });

  it("keeps Pause and Resume synchronized with the popup state", () => {
    for (const mode of ["recording", "paused_user", "paused_backend"] as const) {
      const overlay = overlayControlStateForMode(mode);
      const popup = controlStateForMode(mode);
      expect(overlay.action).toBe(popup.action);
      expect(overlay.snapshotEnabled).toBe(popup.snapshotEnabled);
    }
  });
});
