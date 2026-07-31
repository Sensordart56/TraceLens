import type { MonitoringMode, MonitoringState, OverlayPosition } from "./messages";

export const AUTOMATIC_CAPTURE_INTERVAL_MS = 10_000;
export const MAX_CAPTURES_PER_SESSION = 50;

export interface SessionControlState {
  action: "start" | "pause" | "resume";
  sessionExists: boolean;
  snapshotEnabled: boolean;
  stopVisible: boolean;
}

export function controlStateForMode(mode: MonitoringMode): SessionControlState {
  if (mode === "idle") return { action: "start", sessionExists: false, snapshotEnabled: false, stopVisible: false };
  if (mode === "recording") return { action: "pause", sessionExists: true, snapshotEnabled: true, stopVisible: true };
  return { action: "resume", sessionExists: true, snapshotEnabled: false, stopVisible: true };
}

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

export function stateWithOverlayPosition(
  state: MonitoringState,
  senderTabId: number | undefined,
  position: OverlayPosition,
): MonitoringState {
  if (state.mode === "idle" || !isMessageFromMonitoredTab(state, senderTabId)) return state;
  if (![position.x, position.y].every((value) => Number.isFinite(value) && value >= 0 && value <= 100_000)) return state;
  return { ...state, overlayPosition: { x: Math.round(position.x), y: Math.round(position.y) } };
}
