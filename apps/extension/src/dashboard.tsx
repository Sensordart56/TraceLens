import { useCallback, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import type { CaptureRecord, EventRecord, SessionDetail, SessionSummary } from "@tracelens/contracts";
import { buildSessionRecap, formatEventKind } from "./dashboard-utils";
import "./dashboard.css";

const API_BASE = "http://127.0.0.1:4318/api";

interface Health {
  ok: boolean;
  ai: { state: "uninitialized" | "loading" | "ready" | "unavailable"; modelId: string | null; message: string | null };
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, init);
  if (!response.ok) throw new Error(`Local API returned ${response.status}`);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

function Dashboard() {
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadSessions = useCallback(async () => {
    const [nextSessions, nextHealth] = await Promise.all([api<SessionSummary[]>("/sessions"), api<Health>("/health")]);
    setSessions(nextSessions);
    setHealth(nextHealth);
    setSelectedId((current) => current ?? nextSessions[0]?.id ?? null);
  }, []);

  const loadDetail = useCallback(async (id: string) => {
    setDetail(await api<SessionDetail>(`/sessions/${id}`));
  }, []);

  useEffect(() => {
    loadSessions().catch(() => setError("TraceLens cannot reach the local server. Run npm start, then reload this page.")).finally(() => setLoading(false));
  }, [loadSessions]);

  useEffect(() => {
    if (!selectedId) { setDetail(null); return; }
    loadDetail(selectedId).catch(() => setError("Could not load this session."));
  }, [selectedId, loadDetail]);

  useEffect(() => {
    if (!detail?.captures.some((capture) => capture.analysisStatus === "queued" || capture.analysisStatus === "processing")) return;
    const timer = window.setTimeout(() => {
      void Promise.all([loadDetail(detail.id), loadSessions()]);
    }, 2_000);
    return () => window.clearTimeout(timer);
  }, [detail, loadDetail, loadSessions]);

  const timeline = useMemo(() => {
    if (!detail) return [];
    const events = detail.events.map((item) => ({ type: "event" as const, at: item.recordedAt, item }));
    const captures = detail.captures.map((item) => ({ type: "capture" as const, at: item.recordedAt, item }));
    return [...events, ...captures].sort((a, b) => a.at.localeCompare(b.at));
  }, [detail]);

  async function deleteSession(id: string) {
    if (!window.confirm("Delete this session and all of its stored screenshots?")) return;
    await api(`/sessions/${id}`, { method: "DELETE" });
    setDetail(null);
    setSelectedId(null);
    await loadSessions();
  }

  async function deleteAll() {
    if (!window.confirm("Delete every TraceLens session and screenshot from the local database?")) return;
    await api("/data", { method: "DELETE" });
    setDetail(null);
    setSelectedId(null);
    await loadSessions();
  }

  async function retryCapture(id: string) {
    await api(`/captures/${id}/retry`, { method: "POST" });
    if (selectedId) await loadDetail(selectedId);
  }

  return (
    <div className="dashboard-shell">
      <aside className="session-rail">
        <div className="dashboard-brand"><span>TL</span><div><strong>TraceLens</strong><small>Private local dashboard</small></div></div>
        <button className="demo-button" onClick={() => chrome.tabs.create({ url: "http://127.0.0.1:4318/demo/" })}>Open safe demo</button>
        <div className="rail-heading"><span>Sessions</span><em>{sessions.length}</em></div>
        <div className="session-list">
          {sessions.map((session) => <button key={session.id} className={`session-item ${session.id === selectedId ? "selected" : ""}`} onClick={() => setSelectedId(session.id)}><strong>{session.startedOrigin}</strong><span>{new Date(session.startedAt).toLocaleString()}</span><small>{session.captureCount} captures · {session.eventCount} events</small></button>)}
          {!loading && sessions.length === 0 && <p className="empty-rail">No sessions yet. Open the safe demo to record one.</p>}
        </div>
        {sessions.length > 0 && <button className="delete-all" onClick={() => void deleteAll()}>Delete all local data</button>}
      </aside>

      <main className="dashboard-main">
        <header className="dashboard-header"><div><p className="kicker">LOCAL VISUAL JOURNAL</p><h1>Activity timeline</h1></div><div className={`model-chip ${health?.ai.state ?? "offline"}`}><span />{health ? `AI ${health.ai.state}` : "Server offline"}</div></header>
        {error && <div className="dashboard-error">{error}</div>}
        {!detail && !loading && <section className="empty-state"><div className="empty-icon">◎</div><h2>Nothing selected</h2><p>Record the safe demo or select a session from the left.</p></section>}
        {detail && <>
          <section className="summary-card"><div><p className="kicker">DETERMINISTIC RECAP</p><h2>{detail.startedOrigin}</h2><p>{buildSessionRecap(detail)}</p></div><div className="summary-stats"><div><strong>{detail.captureCount}</strong><span>captures</span></div><div><strong>{detail.eventCount}</strong><span>events</span></div><div><strong>{detail.status}</strong><span>status</span></div></div><button className="delete-session" onClick={() => void deleteSession(detail.id)}>Delete session</button></section>
          {health?.ai.message && <p className="model-note">{health.ai.message}</p>}
          <section className="timeline">
            {timeline.map((entry) => entry.type === "event" ? <EventCard key={`e-${entry.item.id}`} event={entry.item} /> : <CaptureCard key={`c-${entry.item.id}`} capture={entry.item} onRetry={retryCapture} />)}
          </section>
        </>}
      </main>
    </div>
  );
}

function EventCard({ event }: { event: EventRecord }) {
  const milestone = event.kind === "scroll_milestone" ? ` · ${event.metadata.milestone}%` : "";
  return <article className="timeline-row"><div className="timeline-dot event-dot" /><div className="event-card"><div><strong>{formatEventKind(event.kind)}{milestone}</strong><span>{event.page.origin} · {event.page.routePattern}</span></div><time>{new Date(event.recordedAt).toLocaleTimeString()}</time></div></article>;
}

function CaptureCard({ capture, onRetry }: { capture: CaptureRecord; onRetry: (id: string) => Promise<void> }) {
  return <article className="timeline-row"><div className="timeline-dot capture-dot" /><div className="capture-card"><img src={`${API_BASE}/captures/${capture.id}/image`} alt={`Captured browser viewport at ${new Date(capture.recordedAt).toLocaleTimeString()}`} /><div className="capture-copy"><div className="capture-title"><div><span className="trigger">{capture.trigger.replaceAll("_", " ")}</span><strong>Visual snapshot</strong></div><time>{new Date(capture.recordedAt).toLocaleTimeString()}</time></div>{capture.labels.length > 0 && <div className="labels">{capture.labels.map((label) => <span key={label.label}><strong>{label.label}</strong>{Math.round(label.score * 100)}% relative match</span>)}</div>}{capture.analysisStatus === "failed" && <div className="analysis-error"><span>{capture.error ?? "Visual analysis failed."}</span><button onClick={() => void onRetry(capture.id)}>Retry</button></div>}{(capture.analysisStatus === "queued" || capture.analysisStatus === "processing") && <p className="analysis-pending">Local visual analysis {capture.analysisStatus}…</p>}</div></div></article>;
}

createRoot(document.getElementById("root")!).render(<Dashboard />);
