import type { MonitoringState } from "./messages";

export const AUTOMATIC_CAPTURE_INTERVAL_MS = 10_000;
export const MAX_CAPTURES_PER_SESSION = 50;

export function isMessageFromMonitoredTab(state: MonitoringState, senderTabId: number | undefined): boolean {
  return state.tabId !== null && senderTabId === state.tabId;
}

export function automaticCaptureBlockReason(state: MonitoringState, now: number): "capture_limit" | "rate_limit" | null {
  if (state.captureCount >= MAX_CAPTURES_PER_SESSION) return "capture_limit";
  if (now - state.lastCaptureAt < AUTOMATIC_CAPTURE_INTERVAL_MS) return "rate_limit";
  return null;
}

export function manualCaptureBlockReason(state: MonitoringState): "capture_limit" | null {
  return state.captureCount >= MAX_CAPTURES_PER_SESSION ? "capture_limit" : null;
}
