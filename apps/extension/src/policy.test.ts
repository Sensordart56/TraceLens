import { describe, expect, it } from "vitest";
import type { MonitoringState } from "./messages";
import { automaticCaptureBlockReason, controlStateForMode, isMessageFromMonitoredTab, manualCaptureBlockReason, stateWithOverlayPosition } from "./policy";

const state: MonitoringState = {
  mode: "recording",
  sessionId: "session",
  tabId: 7,
  windowId: 2,
  origin: "https://example.com",
  captureCount: 2,
  lastCaptureAt: 1_000,
  overlayPosition: null,
};

describe("monitoring policy", () => {
  it("accepts events only from the selected tab", () => {
    expect(isMessageFromMonitoredTab(state, 7)).toBe(true);
    expect(isMessageFromMonitoredTab(state, 8)).toBe(false);
    expect(isMessageFromMonitoredTab(state, undefined)).toBe(false);
  });

  it("rate-limits automatic captures and enforces the cap", () => {
    expect(automaticCaptureBlockReason(state, 5_000)).toBe("rate_limit");
    expect(automaticCaptureBlockReason(state, 12_000)).toBeNull();
    expect(automaticCaptureBlockReason({ ...state, captureCount: 50 }, 12_000)).toBe("capture_limit");
  });

  it("lets manual snapshots bypass the automatic timer but not the session cap", () => {
    expect(manualCaptureBlockReason(state)).toBeNull();
    expect(manualCaptureBlockReason({ ...state, captureCount: 50 })).toBe("capture_limit");
  });

  it("keeps popup and overlay controls synchronized with the session mode", () => {
    expect(controlStateForMode("recording")).toEqual({ action: "pause", sessionExists: true, snapshotEnabled: true, stopVisible: true });
    expect(controlStateForMode("paused_user")).toEqual({ action: "resume", sessionExists: true, snapshotEnabled: false, stopVisible: true });
    expect(controlStateForMode("idle")).toEqual({ action: "start", sessionExists: false, snapshotEnabled: false, stopVisible: false });
  });

  it("stores a selected-tab position for the session and preserves it across navigation state", () => {
    const positioned = stateWithOverlayPosition(state, 7, { x: 125.4, y: 81.8 });
    expect(positioned.overlayPosition).toEqual({ x: 125, y: 82 });
    expect({ ...positioned, origin: "https://example.org" }.overlayPosition).toEqual({ x: 125, y: 82 });
    expect(stateWithOverlayPosition(state, 8, { x: 10, y: 10 })).toBe(state);
    expect(stateWithOverlayPosition(state, 7, { x: Number.NaN, y: 10 })).toBe(state);
  });
});
