import { sanitizePageUrl } from "@tracelens/contracts";
import type { ActivityEventInput, CaptureMetadata, SessionSummary } from "@tracelens/contracts";
import { captureDataUrlToBlob } from "./capture-data";
import type { CaptureResult, CaptureSkipReason, ExtensionMessage, MonitoringMode, MonitoringState, PopupStatus } from "./messages";
import { automaticCaptureBlockReason, isMessageFromMonitoredTab, manualCaptureBlockReason, stateWithOverlayPosition } from "./policy";

const API_BASE = "http://127.0.0.1:4318/api";
const STORAGE_KEY = "monitoringState";
const IDLE_STATE: MonitoringState = {
  mode: "idle",
  sessionId: null,
  tabId: null,
  windowId: null,
  origin: null,
  captureCount: 0,
  lastCaptureAt: 0,
  overlayPosition: null,
};

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, init);
  if (!response.ok) throw new Error(`TraceLens API returned ${response.status}`);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

async function backendReady(): Promise<boolean> {
  try {
    const health = await api<{ ok: boolean }>("/health", { signal: AbortSignal.timeout(1_500) });
    return health.ok;
  } catch {
    return false;
  }
}

async function getState(): Promise<MonitoringState> {
  const stored = await chrome.storage.session.get(STORAGE_KEY);
  const state = stored[STORAGE_KEY] as MonitoringState | undefined;
  return state ? { ...IDLE_STATE, ...state, overlayPosition: state.overlayPosition ?? null } : { ...IDLE_STATE };
}

async function setState(state: MonitoringState): Promise<void> {
  await chrome.storage.session.set({ [STORAGE_KEY]: state });
}

async function setBadge(state: MonitoringState): Promise<void> {
  if (state.tabId === null) return;
  const recording = state.mode === "recording";
  await chrome.action.setBadgeBackgroundColor({ tabId: state.tabId, color: recording ? "#d83b3b" : "#9a6700" });
  await chrome.action.setBadgeText({ tabId: state.tabId, text: recording ? "REC" : state.mode === "idle" ? "" : "II" });
}

async function clearBadge(tabId: number | null): Promise<void> {
  if (tabId !== null) await chrome.action.setBadgeText({ tabId, text: "" }).catch(() => undefined);
}

async function injectContent(tabId: number): Promise<void> {
  await chrome.scripting.executeScript({ target: { tabId }, files: ["content-script.js"] });
}

async function setContentStatus(tabId: number, label: string, mode: MonitoringMode): Promise<boolean> {
  try {
    const reply = await chrome.tabs.sendMessage(tabId, { type: "SET_STATUS", label, mode }) as { ready?: boolean } | undefined;
    return reply?.ready === true;
  } catch {
    return false;
  }
}

async function postEvent(state: MonitoringState, event: ActivityEventInput): Promise<boolean> {
  if (!state.sessionId) return false;
  try {
    await api(`/sessions/${state.sessionId}/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(event),
    });
    return true;
  } catch {
    return false;
  }
}

function eventFor(message: Extract<ExtensionMessage, { type: "ACTIVITY" }>): ActivityEventInput | null {
  const page = sanitizePageUrl(message.url);
  if (!page) return null;
  if (message.kind === "scroll_milestone") {
    if (!message.milestone) return null;
    return { kind: message.kind, page, metadata: { milestone: message.milestone } };
  }
  return { kind: message.kind, page, metadata: {} };
}

async function markPausedForBackend(state: MonitoringState): Promise<void> {
  const next = { ...state, mode: "paused_backend" as const };
  await setState(next);
  await setBadge(next);
  if (next.tabId !== null) {
    await setContentStatus(next.tabId, "TraceLens paused: backend offline", next.mode);
  }
}

type RecordedSkipReason = Exclude<CaptureSkipReason, "not_recording">;

async function recordSkip(state: MonitoringState, url: string, reason: RecordedSkipReason): Promise<void> {
  const page = sanitizePageUrl(url);
  if (page) await postEvent(state, { kind: "capture_skipped", page, metadata: { reason } });
}

async function capture(state: MonitoringState, rawUrl: string, trigger: CaptureMetadata["trigger"]): Promise<CaptureResult> {
  if (state.mode !== "recording" || state.tabId === null || state.windowId === null || !state.sessionId) {
    return { status: "skipped", reason: "not_recording" };
  }
  const page = sanitizePageUrl(rawUrl);
  if (!page) {
    await recordSkip(state, rawUrl, "unsupported_page");
    return { status: "skipped", reason: "unsupported_page" };
  }

  const now = Date.now();
  const blocked = trigger === "manual"
    ? manualCaptureBlockReason(state)
    : automaticCaptureBlockReason(state, now);
  if (blocked) {
    if (trigger === "manual") await recordSkip(state, rawUrl, blocked);
    return { status: "skipped", reason: blocked };
  }

  const [activeTab] = await chrome.tabs.query({ active: true, windowId: state.windowId });
  if (activeTab?.id !== state.tabId) {
    await recordSkip(state, rawUrl, "inactive_tab");
    return { status: "skipped", reason: "inactive_tab" };
  }

  let safety: { safe: boolean };
  try {
    safety = (await chrome.tabs.sendMessage(state.tabId, { type: "SENSITIVE_CHECK" })) as { safe: boolean };
  } catch {
    await recordSkip(state, rawUrl, "capture_failed");
    return { status: "skipped", reason: "capture_failed" };
  }
  if (!safety.safe) {
    await recordSkip(state, rawUrl, "sensitive_page");
    return { status: "skipped", reason: "sensitive_page" };
  }

  try {
    const dataUrl = await chrome.tabs.captureVisibleTab(state.windowId, { format: "jpeg", quality: 80 });
    const image = captureDataUrlToBlob(dataUrl);
    const form = new FormData();
    form.append("metadata", JSON.stringify({ page, trigger } satisfies CaptureMetadata));
    form.append("image", image, "capture.jpg");
    await api(`/sessions/${state.sessionId}/captures`, { method: "POST", body: form });
    const current = await getState();
    if (current.sessionId === state.sessionId) {
      await setState({ ...current, captureCount: current.captureCount + 1, lastCaptureAt: now });
    }
    return { status: "captured" };
  } catch {
    await recordSkip(state, rawUrl, "capture_failed");
    if (!(await backendReady())) await markPausedForBackend(await getState());
    return { status: "skipped", reason: "capture_failed" };
  }
}

async function start(message: Extract<ExtensionMessage, { type: "START" }>): Promise<void> {
  const page = sanitizePageUrl(message.url);
  if (!page) throw new Error("TraceLens only records regular HTTP or HTTPS pages.");
  if (!(await backendReady())) throw new Error("Start the local TraceLens server first.");
  const existing = await getState();
  if (existing.mode !== "idle") throw new Error("Stop the current session before starting another.");

  const session = await api<SessionSummary>("/sessions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ page, extensionVersion: chrome.runtime.getManifest().version }),
  });
  const state: MonitoringState = {
    mode: "recording",
    sessionId: session.id,
    tabId: message.tabId,
    windowId: message.windowId,
    origin: page.origin,
    captureCount: 0,
    lastCaptureAt: 0,
    overlayPosition: null,
  };
  await setState(state);
  await setBadge(state);
  try {
    await injectContent(message.tabId);
  } catch (error) {
    await api(`/sessions/${session.id}/finish`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "interrupted" }),
    }).catch(() => undefined);
    await setState({ ...IDLE_STATE });
    await clearBadge(message.tabId);
    throw new Error(error instanceof Error ? error.message : "This page does not allow monitoring.");
  }
}

async function pause(rawUrl?: string): Promise<void> {
  const state = await getState();
  if (state.mode !== "recording") return;
  const page = sanitizePageUrl(rawUrl ?? state.origin ?? "");
  if (page) await postEvent(state, { kind: "monitoring_paused", page, metadata: { reason: "user" } });
  const next = { ...state, mode: "paused_user" as const };
  await setState(next);
  await setBadge(next);
  if (next.tabId !== null) await setContentStatus(next.tabId, "TraceLens paused", next.mode);
}

async function resume(message: Extract<ExtensionMessage, { type: "RESUME" }>): Promise<void> {
  const state = await getState();
  if (state.mode === "idle" || state.tabId !== message.tabId) throw new Error("Return to the monitored tab to resume.");
  const page = sanitizePageUrl(message.url);
  if (!page) throw new Error("TraceLens only records regular HTTP or HTTPS pages.");
  if (!(await backendReady())) throw new Error("The local TraceLens server is offline.");
  const next = { ...state, mode: "recording" as const, windowId: message.windowId, origin: page.origin };
  await setState(next);
  await setBadge(next);
  try {
    const contentReady = await setContentStatus(message.tabId, "TraceLens recording", next.mode);
    if (!contentReady) {
      await injectContent(message.tabId);
      if (!(await setContentStatus(message.tabId, "TraceLens recording", next.mode))) {
        throw new Error("TraceLens could not update the monitored page.");
      }
    }
  } catch {
    const paused = { ...next, mode: "paused_permission" as const };
    await setState(paused);
    await setBadge(paused);
    throw new Error("Chrome did not grant access to this page.");
  }
  await postEvent(next, { kind: "monitoring_resumed", page, metadata: { reason: state.mode === "paused_permission" ? "permission" : "user" } });
}

async function stop(status: "completed" | "interrupted" = "completed"): Promise<void> {
  const state = await getState();
  if (state.sessionId) {
    await api(`/sessions/${state.sessionId}/finish`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    }).catch(() => undefined);
  }
  await setState({ ...IDLE_STATE });
  await clearBadge(state.tabId);
  if (state.tabId !== null) await chrome.tabs.sendMessage(state.tabId, { type: "DEACTIVATE" }).catch(() => undefined);
}

async function status(): Promise<PopupStatus> {
  return { monitoring: await getState(), backend: (await backendReady()) ? "ready" : "offline" };
}

interface HandleMessageResult {
  status: PopupStatus;
  captureResult?: CaptureResult;
}

async function response(captureResult?: CaptureResult): Promise<HandleMessageResult> {
  return { status: await status(), ...(captureResult ? { captureResult } : {}) };
}

async function handleMessage(message: ExtensionMessage, sender: chrome.runtime.MessageSender): Promise<HandleMessageResult> {
  switch (message.type) {
    case "GET_STATUS":
      return response();
    case "START":
      await start(message);
      return response();
    case "PAUSE":
      await pause(message.url);
      return response();
    case "RESUME":
      await resume(message);
      return response();
    case "RESUME_FROM_OVERLAY": {
      if (sender.tab?.id === undefined || sender.tab.windowId === undefined) throw new Error("Resume is available only from the monitored tab.");
      await resume({ type: "RESUME", tabId: sender.tab.id, windowId: sender.tab.windowId, url: message.url });
      return response();
    }
    case "STOP":
      await stop();
      return response();
    case "OVERLAY_POSITION": {
      const state = await getState();
      const next = stateWithOverlayPosition(state, sender.tab?.id, message.position);
      if (next !== state) await setState(next);
      return response();
    }
    case "MANUAL_CAPTURE": {
      const state = await getState();
      return response(await capture(state, message.url, "manual"));
    }
    case "CAPTURE_REQUEST": {
      const state = await getState();
      if (state.mode === "recording" && isMessageFromMonitoredTab(state, sender.tab?.id)) {
        return response(await capture(state, message.url, message.trigger));
      }
      return response({ status: "skipped", reason: state.mode === "recording" ? "inactive_tab" : "not_recording" });
    }
    case "CONTENT_READY": {
      const state = await getState();
      if (state.mode !== "recording" || !isMessageFromMonitoredTab(state, sender.tab?.id)) return response();
      const page = sanitizePageUrl(message.url);
      if (page) {
        if (!(await postEvent(state, { kind: "page_view", page, metadata: {} }))) await markPausedForBackend(state);
        else await capture(state, message.url, state.captureCount === 0 ? "session_start" : "page_view");
      }
      return response();
    }
    case "ACTIVITY": {
      const state = await getState();
      if (state.mode !== "recording" || !isMessageFromMonitoredTab(state, sender.tab?.id)) return response();
      const event = eventFor(message);
      if (event && !(await postEvent(state, event))) await markPausedForBackend(state);
      return response();
    }
  }
}

chrome.runtime.onMessage.addListener((message: ExtensionMessage, sender, sendResponse) => {
  handleMessage(message, sender)
    .then((result) => sendResponse({ ok: true, ...result }))
    .catch((error: unknown) => sendResponse({ ok: false, error: error instanceof Error ? error.message : "TraceLens request failed" }));
  return true;
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status !== "complete") return;
  void (async () => {
    const state = await getState();
    if (state.mode !== "recording" || state.tabId !== tabId) return;
    try {
      await injectContent(tabId);
    } catch {
      const next = { ...state, mode: "paused_permission" as const };
      await setState(next);
      await setBadge(next);
    }
  })();
});

chrome.tabs.onRemoved.addListener((tabId) => {
  void getState().then((state) => {
    if (state.tabId === tabId) return stop("interrupted");
  });
});
