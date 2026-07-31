import type { SessionDetail } from "@tracelens/contracts";

export function buildSessionRecap(session: SessionDetail): string {
  const visual = session.dominantLabel
    ? `The local visual classifier most often matched “${session.dominantLabel}”.`
    : session.captureCount > 0
      ? "Visual analysis has not produced a dominant category yet."
      : "No screenshots were stored for this session.";
  return `${visual} TraceLens recorded ${session.eventCount} sanitized events and ${session.captureCount} screenshots.`;
}

export function formatEventKind(kind: string): string {
  return kind.replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase());
}
