import type { CaptureResult, MonitoringMode } from "./messages";

export interface SnapshotFeedback {
  label: "Saved" | "Skipped";
  title: string;
}

const skipDescriptions: Record<Extract<CaptureResult, { status: "skipped" }>['reason'], string> = {
  sensitive_page: "Skipped because the page may contain sensitive form data.",
  inactive_tab: "Skipped because the monitored tab is not active.",
  unsupported_page: "Skipped because this page cannot be captured.",
  rate_limit: "Skipped because automatic capture is temporarily throttled.",
  capture_limit: "Skipped because this session reached its snapshot limit.",
  capture_failed: "Skipped because the screenshot or local API request failed.",
  not_recording: "Skipped because TraceLens is not recording.",
};

export function eventCameFromOverlay(path: EventTarget[], overlayRoot: EventTarget): boolean {
  return path.includes(overlayRoot);
}

export function overlayControlStateForMode(mode: MonitoringMode): { action: "pause" | "resume"; snapshotEnabled: boolean } {
  return mode === "recording"
    ? { action: "pause", snapshotEnabled: true }
    : { action: "resume", snapshotEnabled: false };
}

export function snapshotFeedback(result: CaptureResult): SnapshotFeedback {
  return result.status === "captured"
    ? { label: "Saved", title: "Snapshot saved locally." }
    : { label: "Skipped", title: skipDescriptions[result.reason] };
}
