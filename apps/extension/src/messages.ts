export type MonitoringMode = "idle" | "recording" | "paused_user" | "paused_permission" | "paused_backend";

export interface OverlayPosition {
  x: number;
  y: number;
}

export interface MonitoringState {
  mode: MonitoringMode;
  sessionId: string | null;
  tabId: number | null;
  windowId: number | null;
  origin: string | null;
  captureCount: number;
  lastCaptureAt: number;
  overlayPosition: OverlayPosition | null;
}

export interface PopupStatus {
  monitoring: MonitoringState;
  backend: "ready" | "offline";
  message?: string;
}

export type CaptureSkipReason =
  | "sensitive_page"
  | "inactive_tab"
  | "unsupported_page"
  | "rate_limit"
  | "capture_limit"
  | "capture_failed"
  | "not_recording";

export type CaptureResult =
  | { status: "captured" }
  | { status: "skipped"; reason: CaptureSkipReason };

export interface ExtensionReply {
  ok: boolean;
  status?: PopupStatus;
  captureResult?: CaptureResult;
  error?: string;
}

export type ExtensionMessage =
  | { type: "GET_STATUS" }
  | { type: "START"; tabId: number; windowId: number; url: string }
  | { type: "PAUSE"; url?: string }
  | { type: "RESUME"; tabId: number; windowId: number; url: string }
  | { type: "RESUME_FROM_OVERLAY"; url: string }
  | { type: "STOP" }
  | { type: "OVERLAY_POSITION"; position: OverlayPosition }
  | { type: "MANUAL_CAPTURE"; url: string }
  | { type: "CAPTURE_REQUEST"; url: string; trigger: "meaningful_click" | "manual" }
  | { type: "CONTENT_READY"; url: string }
  | { type: "ACTIVITY"; kind: "link_click" | "button_click" | "scroll_milestone" | "tab_hidden" | "tab_visible"; url: string; milestone?: 25 | 50 | 75 | 100 };
