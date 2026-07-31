import { z } from "zod";

export const PageContextSchema = z
  .object({
    origin: z.string().url().max(300),
    routePattern: z.string().max(160),
  })
  .strict();

const emptyMetadata = z.object({}).strict();

export const ActivityEventInputSchema = z.discriminatedUnion("kind", [
  z
    .object({ kind: z.literal("page_view"), page: PageContextSchema, metadata: emptyMetadata })
    .strict(),
  z
    .object({ kind: z.literal("link_click"), page: PageContextSchema, metadata: emptyMetadata })
    .strict(),
  z
    .object({ kind: z.literal("button_click"), page: PageContextSchema, metadata: emptyMetadata })
    .strict(),
  z
    .object({
      kind: z.literal("scroll_milestone"),
      page: PageContextSchema,
      metadata: z.object({ milestone: z.union([z.literal(25), z.literal(50), z.literal(75), z.literal(100)]) }).strict(),
    })
    .strict(),
  z
    .object({ kind: z.literal("tab_hidden"), page: PageContextSchema, metadata: emptyMetadata })
    .strict(),
  z
    .object({ kind: z.literal("tab_visible"), page: PageContextSchema, metadata: emptyMetadata })
    .strict(),
  z
    .object({
      kind: z.literal("monitoring_paused"),
      page: PageContextSchema,
      metadata: z.object({ reason: z.enum(["user", "permission", "backend"]) }).strict(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("monitoring_resumed"),
      page: PageContextSchema,
      metadata: z.object({ reason: z.enum(["user", "permission"]) }).strict(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("capture_skipped"),
      page: PageContextSchema,
      metadata: z
        .object({
          reason: z.enum(["sensitive_page", "inactive_tab", "unsupported_page", "rate_limit", "capture_limit", "capture_failed"]),
        })
        .strict(),
    })
    .strict(),
]);

export const CreateSessionInputSchema = z
  .object({
    page: PageContextSchema,
    extensionVersion: z.string().min(1).max(30),
  })
  .strict();

export const FinishSessionInputSchema = z
  .object({ status: z.enum(["completed", "interrupted"]) })
  .strict();

export const CaptureMetadataSchema = z
  .object({
    page: PageContextSchema,
    trigger: z.enum(["session_start", "page_view", "meaningful_click", "manual"]),
  })
  .strict();

export type PageContext = z.infer<typeof PageContextSchema>;
export type ActivityEventInput = z.infer<typeof ActivityEventInputSchema>;
export type CreateSessionInput = z.infer<typeof CreateSessionInputSchema>;
export type CaptureMetadata = z.infer<typeof CaptureMetadataSchema>;

export type SessionStatus = "active" | "completed" | "interrupted";
export type AnalysisStatus = "unavailable" | "queued" | "processing" | "complete" | "failed";

export interface VisualLabel {
  label: string;
  score: number;
}

export interface CaptureRecord {
  id: string;
  trigger: CaptureMetadata["trigger"];
  recordedAt: string;
  page: PageContext;
  analysisStatus: AnalysisStatus;
  labels: VisualLabel[];
  modelId: string | null;
  error: string | null;
}

export type EventRecord = ActivityEventInput & {
  id: string;
  recordedAt: string;
};

export interface SessionSummary {
  id: string;
  startedAt: string;
  endedAt: string | null;
  startedOrigin: string;
  status: SessionStatus;
  eventCount: number;
  captureCount: number;
  dominantLabel: string | null;
}

export interface SessionDetail extends SessionSummary {
  events: EventRecord[];
  captures: CaptureRecord[];
}

export function sanitizePageUrl(rawUrl: string): PageContext | null {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    const depth = url.pathname.split("/").filter(Boolean).length;
    const visibleDepth = Math.min(depth, 8);
    return {
      origin: url.origin,
      routePattern: visibleDepth === 0 ? "/" : `/${Array.from({ length: visibleDepth }, () => ":segment").join("/")}`,
    };
  } catch {
    return null;
  }
}
