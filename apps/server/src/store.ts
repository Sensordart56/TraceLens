import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import type {
  ActivityEventInput,
  AnalysisStatus,
  CaptureMetadata,
  CaptureRecord,
  EventRecord,
  SessionDetail,
  SessionStatus,
  SessionSummary,
  VisualLabel,
} from "@tracelens/contracts";

type Row = Record<string, unknown>;

export interface StoredImage {
  bytes: Buffer;
  mimeType: string;
}

export class TraceLensStore {
  readonly database: DatabaseSync;

  constructor(databasePath: string) {
    if (databasePath !== ":memory:") mkdirSync(dirname(databasePath), { recursive: true });
    this.database = new DatabaseSync(databasePath);
    this.database.exec("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;");
    this.migrate();
  }

  private migrate(): void {
    this.database.exec(`
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        started_at TEXT NOT NULL,
        ended_at TEXT,
        started_origin TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('active', 'completed', 'interrupted')),
        extension_version TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS events (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
        recorded_at TEXT NOT NULL,
        kind TEXT NOT NULL,
        page_origin TEXT NOT NULL,
        route_pattern TEXT NOT NULL,
        metadata_json TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS captures (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
        recorded_at TEXT NOT NULL,
        trigger TEXT NOT NULL,
        page_origin TEXT NOT NULL,
        route_pattern TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        image_blob BLOB NOT NULL,
        sha256 TEXT NOT NULL,
        analysis_status TEXT NOT NULL,
        labels_json TEXT NOT NULL DEFAULT '[]',
        model_id TEXT,
        error TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_events_session_time ON events(session_id, recorded_at);
      CREATE INDEX IF NOT EXISTS idx_captures_session_time ON captures(session_id, recorded_at);
    `);
  }

  close(): void {
    this.database.close();
  }

  createSession(input: { origin: string; extensionVersion: string }): SessionSummary {
    const id = randomUUID();
    const startedAt = new Date().toISOString();
    this.database
      .prepare("INSERT INTO sessions (id, started_at, started_origin, status, extension_version) VALUES (?, ?, ?, 'active', ?)")
      .run(id, startedAt, input.origin, input.extensionVersion);
    return { id, startedAt, endedAt: null, startedOrigin: input.origin, status: "active", eventCount: 0, captureCount: 0, dominantLabel: null };
  }

  addEvent(sessionId: string, event: ActivityEventInput): EventRecord | null {
    if (!this.isActiveSession(sessionId)) return null;
    const id = randomUUID();
    const recordedAt = new Date().toISOString();
    this.database
      .prepare("INSERT INTO events (id, session_id, recorded_at, kind, page_origin, route_pattern, metadata_json) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(id, sessionId, recordedAt, event.kind, event.page.origin, event.page.routePattern, JSON.stringify(event.metadata));
    return { ...event, id, recordedAt } as EventRecord;
  }

  addCapture(
    sessionId: string,
    metadata: CaptureMetadata,
    image: StoredImage,
    sha256: string,
    analysisStatus: AnalysisStatus,
  ): CaptureRecord | null {
    if (!this.isActiveSession(sessionId)) return null;
    const id = randomUUID();
    const recordedAt = new Date().toISOString();
    this.database
      .prepare(`INSERT INTO captures
        (id, session_id, recorded_at, trigger, page_origin, route_pattern, mime_type, image_blob, sha256, analysis_status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, sessionId, recordedAt, metadata.trigger, metadata.page.origin, metadata.page.routePattern, image.mimeType, image.bytes, sha256, analysisStatus);
    return { id, trigger: metadata.trigger, recordedAt, page: metadata.page, analysisStatus, labels: [], modelId: null, error: null };
  }

  finishSession(id: string, status: Exclude<SessionStatus, "active">): boolean {
    const result = this.database
      .prepare("UPDATE sessions SET status = ?, ended_at = ? WHERE id = ? AND status = 'active'")
      .run(status, new Date().toISOString(), id);
    return result.changes === 1;
  }

  listSessions(): SessionSummary[] {
    const rows = this.database.prepare(`
      SELECT s.*,
        (SELECT COUNT(*) FROM events e WHERE e.session_id = s.id) event_count,
        (SELECT COUNT(*) FROM captures c WHERE c.session_id = s.id) capture_count
      FROM sessions s ORDER BY s.started_at DESC
    `).all() as Row[];
    return rows.map((row) => mapSession(row));
  }

  getSession(id: string): SessionDetail | null {
    const row = this.database.prepare(`
      SELECT s.*,
        (SELECT COUNT(*) FROM events e WHERE e.session_id = s.id) event_count,
        (SELECT COUNT(*) FROM captures c WHERE c.session_id = s.id) capture_count
      FROM sessions s WHERE s.id = ?
    `).get(id) as Row | undefined;
    if (!row) return null;

    const eventRows = this.database.prepare("SELECT * FROM events WHERE session_id = ? ORDER BY recorded_at").all(id) as Row[];
    const captureRows = this.database
      .prepare("SELECT id, recorded_at, trigger, page_origin, route_pattern, analysis_status, labels_json, model_id, error FROM captures WHERE session_id = ? ORDER BY recorded_at")
      .all(id) as Row[];
    const captures = captureRows.map(mapCapture);
    return { ...mapSession(row, captures), events: eventRows.map(mapEvent), captures };
  }

  getImage(id: string): StoredImage | null {
    const row = this.database.prepare("SELECT image_blob, mime_type FROM captures WHERE id = ?").get(id) as Row | undefined;
    if (!row) return null;
    return { bytes: Buffer.from(row.image_blob as Uint8Array), mimeType: String(row.mime_type) };
  }

  getPendingCaptureIds(): string[] {
    const rows = this.database
      .prepare("SELECT id FROM captures WHERE analysis_status IN ('queued', 'processing') ORDER BY recorded_at")
      .all() as Row[];
    return rows.map((row) => String(row.id));
  }

  queueCaptureAnalysis(id: string): boolean {
    return this.database
      .prepare("UPDATE captures SET analysis_status = 'queued', error = NULL WHERE id = ?")
      .run(id).changes === 1;
  }

  updateCaptureAnalysis(
    id: string,
    status: AnalysisStatus,
    labels: VisualLabel[] = [],
    modelId: string | null = null,
    error: string | null = null,
  ): boolean {
    return this.database
      .prepare("UPDATE captures SET analysis_status = ?, labels_json = ?, model_id = ?, error = ? WHERE id = ?")
      .run(status, JSON.stringify(labels), modelId, error?.slice(0, 240) ?? null, id).changes === 1;
  }

  deleteSession(id: string): boolean {
    return this.database.prepare("DELETE FROM sessions WHERE id = ?").run(id).changes === 1;
  }

  deleteAll(): number {
    return Number(this.database.prepare("DELETE FROM sessions").run().changes);
  }

  private isActiveSession(id: string): boolean {
    return Boolean(this.database.prepare("SELECT 1 FROM sessions WHERE id = ? AND status = 'active'").get(id));
  }
}

function mapSession(row: Row, captures: CaptureRecord[] = []): SessionSummary {
  const labelCounts = new Map<string, number>();
  for (const capture of captures) {
    const top = capture.labels[0]?.label;
    if (top) labelCounts.set(top, (labelCounts.get(top) ?? 0) + 1);
  }
  const dominantLabel = [...labelCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  return {
    id: String(row.id),
    startedAt: String(row.started_at),
    endedAt: row.ended_at === null ? null : String(row.ended_at),
    startedOrigin: String(row.started_origin),
    status: String(row.status) as SessionStatus,
    eventCount: Number(row.event_count),
    captureCount: Number(row.capture_count),
    dominantLabel,
  };
}

function mapEvent(row: Row): EventRecord {
  return {
    id: String(row.id),
    recordedAt: String(row.recorded_at),
    kind: String(row.kind),
    page: { origin: String(row.page_origin), routePattern: String(row.route_pattern) },
    metadata: JSON.parse(String(row.metadata_json)) as Record<string, unknown>,
  } as EventRecord;
}

function mapCapture(row: Row): CaptureRecord {
  return {
    id: String(row.id),
    trigger: String(row.trigger) as CaptureRecord["trigger"],
    recordedAt: String(row.recorded_at),
    page: { origin: String(row.page_origin), routePattern: String(row.route_pattern) },
    analysisStatus: String(row.analysis_status) as AnalysisStatus,
    labels: JSON.parse(String(row.labels_json)) as VisualLabel[],
    modelId: row.model_id === null ? null : String(row.model_id),
    error: row.error === null ? null : String(row.error),
  };
}
