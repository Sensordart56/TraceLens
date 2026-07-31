import { describe, expect, it } from "vitest";
import type { SessionDetail } from "@tracelens/contracts";
import { buildSessionRecap } from "./dashboard-utils";

describe("buildSessionRecap", () => {
  it("describes the classifier output as a deterministic match", () => {
    const session = {
      id: "1", startedAt: "2026-01-01", endedAt: null, startedOrigin: "https://example.com", status: "active",
      eventCount: 3, captureCount: 2, dominantLabel: "documentation and research", events: [], captures: [],
    } satisfies SessionDetail;
    expect(buildSessionRecap(session)).toContain("most often matched");
    expect(buildSessionRecap(session)).not.toContain("understood");
  });
});
