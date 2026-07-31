import type { ExtensionMessage, ExtensionReply, OverlayPosition } from "./messages";
import { eventCameFromOverlay, overlayControlStateForMode, snapshotFeedback } from "./content-policy";
import { clampOverlayPosition, shouldStartOverlayDrag } from "./overlay-position";

(() => {
  type TraceLensController = { activate: () => void };
  const scope = globalThis as typeof globalThis & { __traceLensController?: TraceLensController };
  if (scope.__traceLensController) {
    scope.__traceLensController.activate();
    return;
  }

  const marker = "data-tracelens-installed";
  document.documentElement.setAttribute(marker, "true");

  const root = document.createElement("div");
  root.dataset.tracelensRoot = "true";
  const shadow = root.attachShadow({ mode: "closed" });
  shadow.innerHTML = `
    <style>
      :host { all: initial; }
      .bar { position: fixed; z-index: 2147483647; top: 12px; right: 12px; display: flex; gap: 6px; align-items: center;
        max-width: calc(100vw - 24px); white-space: nowrap;
        padding: 8px 10px; border-radius: 999px; background: #151a24; color: #fff; border: 1px solid #4b5567;
        box-shadow: 0 8px 24px rgba(0,0,0,.28); font: 600 12px/1.2 system-ui, sans-serif; }
      .status { display: flex; gap: 6px; align-items: center; cursor: grab; touch-action: none; user-select: none; }
      .status.dragging { cursor: grabbing; }
      .dot { width: 8px; height: 8px; border-radius: 50%; background: #ff5c5c; box-shadow: 0 0 0 3px rgba(255,92,92,.2); }
      button { all: unset; cursor: pointer; border-radius: 999px; padding: 4px 8px; background: #2a3242; color: white; }
      button:hover { background: #39455c; }
      button:disabled { cursor: default; opacity: .5; }
      @media (max-width: 480px) { #label { display: none; } }
    </style>
    <div class="bar"><div class="status" id="drag-handle" title="Drag TraceLens controls"><span class="dot"></span><span id="label">TraceLens recording</span></div><button id="pause">Pause</button><button id="snapshot">Snapshot</button><button id="stop">Stop</button></div>
  `;
  document.documentElement.appendChild(root);

  let active = false;
  let snapshotBusy = false;
  let snapshotResetTimer: number | undefined;
  let overlayPosition: OverlayPosition | null = null;
  let clampQueued = false;
  let dragState: { pointerId: number; pointerX: number; pointerY: number; overlayX: number; overlayY: number } | null = null;
  const bar = shadow.querySelector<HTMLDivElement>(".bar");
  const dragHandle = shadow.querySelector<HTMLDivElement>("#drag-handle");
  const pauseButton = shadow.querySelector<HTMLButtonElement>("#pause");
  const snapshotButton = shadow.querySelector<HTMLButtonElement>("#snapshot");
  const stopButton = shadow.querySelector<HTMLButtonElement>("#stop");
  const send = (message: ExtensionMessage): Promise<ExtensionReply | undefined> => chrome.runtime.sendMessage(message).catch(() => undefined);

  const resetOverlayPosition = () => {
    overlayPosition = null;
    if (!bar) return;
    bar.style.removeProperty("left");
    bar.style.removeProperty("bottom");
    bar.style.right = "12px";
    bar.style.top = "12px";
  };

  const placeOverlay = (requested: OverlayPosition, persist: boolean) => {
    if (!bar || !root.isConnected) return;
    const bounds = bar.getBoundingClientRect();
    const next = clampOverlayPosition(
      requested,
      { width: window.innerWidth, height: window.innerHeight },
      { width: bounds.width, height: bounds.height },
    );
    overlayPosition = next;
    bar.style.left = `${next.x}px`;
    bar.style.top = `${next.y}px`;
    bar.style.right = "auto";
    bar.style.bottom = "auto";
    if (persist) void send({ type: "OVERLAY_POSITION", position: next });
  };

  const queueOverlayClamp = () => {
    if (!overlayPosition || clampQueued || !root.isConnected) return;
    clampQueued = true;
    window.queueMicrotask(() => {
      clampQueued = false;
      if (!overlayPosition) return;
      const previous = overlayPosition;
      placeOverlay(previous, false);
      if (overlayPosition && (overlayPosition.x !== previous.x || overlayPosition.y !== previous.y)) {
        void send({ type: "OVERLAY_POSITION", position: overlayPosition });
      }
    });
  };

  const resetSnapshotControl = () => {
    snapshotBusy = false;
    if (!snapshotButton) return;
    snapshotButton.textContent = "Snapshot";
    snapshotButton.title = active ? "Save the current visible tab viewport." : "Resume recording to take a snapshot.";
    snapshotButton.disabled = !active;
    queueOverlayClamp();
  };

  const showSnapshotState = (label: string, title: string) => {
    if (!snapshotButton) return;
    snapshotButton.textContent = label;
    snapshotButton.title = title;
    snapshotButton.disabled = true;
    queueOverlayClamp();
    window.clearTimeout(snapshotResetTimer);
    snapshotResetTimer = window.setTimeout(resetSnapshotControl, 1_200);
  };

  const activate = () => {
    active = true;
    if (!root.isConnected) {
      resetOverlayPosition();
      document.documentElement.appendChild(root);
    }
    const label = shadow.querySelector("#label");
    if (label) label.textContent = "TraceLens recording";
    if (pauseButton) pauseButton.textContent = "Pause";
    resetSnapshotControl();
    void send({ type: "CONTENT_READY", url: location.href }).then((reply) => {
      const storedPosition = reply?.status?.monitoring.overlayPosition ?? null;
      if (storedPosition) placeOverlay(storedPosition, false);
      else resetOverlayPosition();
    });
  };
  scope.__traceLensController = { activate };

  pauseButton?.addEventListener("click", (event) => {
    event.stopPropagation();
    void send(active ? { type: "PAUSE", url: location.href } : { type: "RESUME_FROM_OVERLAY", url: location.href });
  });
  snapshotButton?.addEventListener("click", (event) => {
    event.stopPropagation();
    if (!active || snapshotBusy) return;
    snapshotBusy = true;
    snapshotButton.textContent = "Saving…";
    snapshotButton.title = "Saving the visible viewport locally.";
    snapshotButton.disabled = true;
    queueOverlayClamp();
    void send({ type: "CAPTURE_REQUEST", trigger: "manual", url: location.href }).then((reply) => {
      if (!reply?.ok || !reply.captureResult) {
        showSnapshotState("Failed", reply?.error ?? "Snapshot request failed.");
        return;
      }
      const feedback = snapshotFeedback(reply.captureResult);
      showSnapshotState(feedback.label, feedback.title);
    });
  });
  stopButton?.addEventListener("click", (event) => {
    event.stopPropagation();
    void send({ type: "STOP" });
  });

  dragHandle?.addEventListener("pointerdown", (event) => {
    if (!bar || !shouldStartOverlayDrag({ button: event.button, isPrimary: event.isPrimary, fromHandle: event.currentTarget === dragHandle })) return;
    const bounds = bar.getBoundingClientRect();
    overlayPosition = { x: bounds.left, y: bounds.top };
    dragState = { pointerId: event.pointerId, pointerX: event.clientX, pointerY: event.clientY, overlayX: bounds.left, overlayY: bounds.top };
    dragHandle.setPointerCapture(event.pointerId);
    dragHandle.classList.add("dragging");
    event.preventDefault();
    event.stopPropagation();
  });

  dragHandle?.addEventListener("pointermove", (event) => {
    if (!dragState || event.pointerId !== dragState.pointerId) return;
    placeOverlay({
      x: dragState.overlayX + event.clientX - dragState.pointerX,
      y: dragState.overlayY + event.clientY - dragState.pointerY,
    }, false);
    event.preventDefault();
    event.stopPropagation();
  });

  const finishDrag = (event: PointerEvent) => {
    if (!dragState || event.pointerId !== dragState.pointerId) return;
    if (dragHandle?.hasPointerCapture(event.pointerId)) dragHandle.releasePointerCapture(event.pointerId);
    dragHandle?.classList.remove("dragging");
    dragState = null;
    if (overlayPosition) void send({ type: "OVERLAY_POSITION", position: overlayPosition });
    event.preventDefault();
    event.stopPropagation();
  };
  dragHandle?.addEventListener("pointerup", finishDrag);
  dragHandle?.addEventListener("pointercancel", finishDrag);

  window.addEventListener("resize", queueOverlayClamp);

  const milestones = new Set<number>();

  document.addEventListener(
    "click",
    (event) => {
      if (!active) return;
      const target = event.target instanceof Element ? event.target : null;
      if (!target || eventCameFromOverlay(event.composedPath(), root) || target.closest("[data-tracelens-root]")) return;
      if (target.closest("input, textarea, select, option, label, form, [contenteditable]:not([contenteditable='false'])")) return;
      const link = target.closest("a[href]");
      const button = target.closest("button, [role='button'], [role='tab'], summary");
      if (!link && !button) return;
      send({ type: "ACTIVITY", kind: link ? "link_click" : "button_click", url: location.href });
      if (button) window.setTimeout(() => active && send({ type: "CAPTURE_REQUEST", trigger: "meaningful_click", url: location.href }), 650);
    },
    true,
  );

  let scrollQueued = false;
  document.addEventListener(
    "scroll",
    () => {
      if (!active) return;
      if (scrollQueued) return;
      scrollQueued = true;
      window.requestAnimationFrame(() => {
        scrollQueued = false;
        const available = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        const percent = Math.round((window.scrollY / available) * 100);
        for (const milestone of [25, 50, 75, 100] as const) {
          if (percent >= milestone && !milestones.has(milestone)) {
            milestones.add(milestone);
            send({ type: "ACTIVITY", kind: "scroll_milestone", milestone, url: location.href });
          }
        }
      });
    },
    { passive: true },
  );

  document.addEventListener("visibilitychange", () => {
    if (!active) return;
    send({ type: "ACTIVITY", kind: document.hidden ? "tab_hidden" : "tab_visible", url: location.href });
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "SENSITIVE_CHECK") {
      if (!active) { sendResponse({ safe: false }); return false; }
      const hasPassword = Boolean(document.querySelector("input[type='password']"));
      const focusedElement = document.activeElement;
      const focusedEditable = focusedElement instanceof Element && Boolean(focusedElement.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])"));
      const nonEmptyControl = [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input:not([type='hidden']):not([type='button']):not([type='submit']):not([type='checkbox']):not([type='radio']), textarea")]
        .some((control) => control.value.length > 0);
      const hasEditableRegion = Boolean(document.querySelector("[contenteditable]:not([contenteditable='false'])"));
      sendResponse({ safe: !(hasPassword || focusedEditable || nonEmptyControl || hasEditableRegion) });
      return false;
    }
    if (message?.type === "SET_STATUS") {
      const controls = overlayControlStateForMode(message.mode);
      active = controls.snapshotEnabled;
      const label = shadow.querySelector("#label");
      if (label) label.textContent = message.label;
      if (pauseButton) pauseButton.textContent = controls.action === "resume" ? "Resume" : "Pause";
      resetSnapshotControl();
      sendResponse({ ready: true });
      return false;
    }
    if (message?.type === "DEACTIVATE") {
      active = false;
      window.clearTimeout(snapshotResetTimer);
      root.remove();
      return false;
    }
    return false;
  });

  activate();
})();
