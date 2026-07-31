export type MonitoringMode = "idle" | "recording" | "paused_user" | "paused_permission" | "paused_backend";

export interface MonitoringState {
  mode: MonitoringMode;
  sessionId: string | null;
  tabId: number | null;
  windowId: number | null;
  origin: string | null;
  captureCount: number;
  lastCaptureAt: number;
}

export interface PopupStatus {
  monitoring: MonitoringState;
  backend: "ready" | "offline";
  message?: string;
}

export type ExtensionMessage =
  | { type: "GET_STATUS" }
  | { type: "START"; tabId: number; windowId: number; url: string }
  | { type: "PAUSE"; url?: string }
  | { type: "RESUME"; tabId: number; windowId: number; url: string }
  | { type: "STOP" }
  | { type: "MANUAL_CAPTURE"; url: string }
  | { type: "CAPTURE_REQUEST"; url: string; trigger: "meaningful_click" }
  | { type: "CONTENT_READY"; url: string }
  | { type: "ACTIVITY"; kind: "link_click" | "button_click" | "scroll_milestone" | "tab_hidden" | "tab_visible"; url: string; milestone?: 25 | 50 | 75 | 100 };
