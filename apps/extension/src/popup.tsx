import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { ExtensionMessage, ExtensionReply, PopupStatus } from "./messages";
import { controlStateForMode } from "./policy";
import "./styles.css";

function App() {
  const [status, setStatus] = useState<PopupStatus | null>(null);
  const [tab, setTab] = useState<chrome.tabs.Tab | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    setTab(activeTab ?? null);
    const reply = (await chrome.runtime.sendMessage({ type: "GET_STATUS" } satisfies ExtensionMessage)) as ExtensionReply;
    if (reply.ok && reply.status) setStatus(reply.status);
  }

  useEffect(() => {
    void refresh().catch(() => setError("Could not read TraceLens status."));
  }, []);

  async function act(message: ExtensionMessage) {
    setBusy(true);
    setError(null);
    try {
      const reply = (await chrome.runtime.sendMessage(message)) as ExtensionReply;
      if (!reply.ok) throw new Error(reply.error ?? "Request failed");
      if (reply.status) setStatus(reply.status);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }

  const monitoring = status?.monitoring;
  const controls = controlStateForMode(monitoring?.mode ?? "idle");
  const isSelectedTab = monitoring?.tabId !== null && monitoring?.tabId === tab?.id;
  const canUseTab = tab?.id !== undefined && tab.windowId !== undefined && typeof tab.url === "string";

  return (
    <main className="popup">
      <header className="brand"><span className="brand-mark">TL</span><div><h1>TraceLens</h1><p>Local visual activity journal</p></div></header>
      <section className={`status-card ${monitoring?.mode === "recording" ? "recording" : ""}`}>
        <span className="status-dot" />
        <div><strong>{monitoring?.mode === "recording" ? "Recording this tab" : monitoring?.mode?.startsWith("paused") ? "Session paused" : "Not recording"}</strong>
        <small>Backend: {status?.backend ?? "checking…"}</small></div>
      </section>

      {monitoring?.mode === "idle" && (
        <div className="disclosure">
          <strong>Before you start</strong>
          <p>TraceLens records sanitized clicks, scroll milestones, page origins, and occasional visible-tab screenshots. It never records typing, form values, cookies, or clipboard data.</p>
        </div>
      )}

      {error && <p className="error">{error}</p>}

      <div className="actions">
        {monitoring && controls.action === "start" && <button className="primary" disabled={busy || !canUseTab || status?.backend !== "ready"} onClick={() => canUseTab && act({ type: "START", tabId: tab.id!, windowId: tab.windowId, url: tab.url! })}>Start on this tab</button>}
        {monitoring && controls.action === "pause" && <button disabled={busy} onClick={() => act(tab?.url ? { type: "PAUSE", url: tab.url } : { type: "PAUSE" })}>Pause</button>}
        {monitoring && controls.action === "resume" && <button className="primary" disabled={busy || !canUseTab || !isSelectedTab} onClick={() => canUseTab && act({ type: "RESUME", tabId: tab.id!, windowId: tab.windowId, url: tab.url! })}>Resume on this tab</button>}
        {monitoring && controls.sessionExists && <button disabled={busy || !controls.snapshotEnabled || !isSelectedTab || !tab?.url} onClick={() => tab?.url && act({ type: "MANUAL_CAPTURE", url: tab.url })}>Take snapshot</button>}
        {monitoring && controls.stopVisible && <button className="danger" disabled={busy} onClick={() => act({ type: "STOP" })}>Stop session</button>}
        <button className="quiet" onClick={() => chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html") })}>Open dashboard</button>
      </div>
      <footer>Only the tab you explicitly start is monitored.</footer>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
