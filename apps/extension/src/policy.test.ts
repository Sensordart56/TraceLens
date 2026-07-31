import { describe, expect, it } from "vitest";
import type { MonitoringState } from "./messages";
import { automaticCaptureBlockReason, isMessageFromMonitoredTab, manualCaptureBlockReason } from "./policy";

const state: MonitoringState = {
  mode: "recording",
  sessionId: "session",
  tabId: 7,
  windowId: 2,
  origin: "https://example.com",
  captureCount: 2,
  lastCaptureAt: 1_000,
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
});
