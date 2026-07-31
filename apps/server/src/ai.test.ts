import { afterEach, describe, expect, it } from "vitest";
import type { VisualClassifier } from "./ai.js";
import { AnalysisCoordinator } from "./ai.js";
import { TraceLensStore } from "./store.js";

class FakeVisualClassifier implements VisualClassifier {
  readonly modelId = "fake/pixel-classifier";
  receivedBytes = 0;

  async initialize(): Promise<void> {}

  async classify(bytes: Buffer) {
    this.receivedBytes = bytes.length;
    return [{ label: "documentation and research", score: 0.91 }];
  }
}

class MissingVisualClassifier implements VisualClassifier {
  readonly modelId = "missing/local-model";
  async initialize(): Promise<void> { throw new Error("weights not found"); }
  async classify(): Promise<never> { throw new Error("unreachable"); }
}

describe("AnalysisCoordinator", () => {
  const stores: TraceLensStore[] = [];
  afterEach(() => stores.splice(0).forEach((store) => store.close()));

  it("passes stored screenshot bytes to the classifier and persists its labels", async () => {
    const store = new TraceLensStore(":memory:");
    stores.push(store);
    const session = store.createSession({ origin: "https://example.com", extensionVersion: "0.1.0" });
    const capture = store.addCapture(
      session.id,
      { page: { origin: "https://example.com", routePattern: "/" }, trigger: "manual" },
      { bytes: Buffer.from([1, 2, 3, 4]), mimeType: "image/jpeg" },
      "hash",
      "queued",
    )!;
    const classifier = new FakeVisualClassifier();
    const coordinator = new AnalysisCoordinator(store, classifier);
    coordinator.enqueue(capture.id);
    await coordinator.whenIdle();

    const analyzed = store.getSession(session.id)!.captures[0]!;
    expect(classifier.receivedBytes).toBe(4);
    expect(analyzed.analysisStatus).toBe("complete");
    expect(analyzed.labels).toEqual([{ label: "documentation and research", score: 0.91 }]);
    expect(store.getSession(session.id)!.dominantLabel).toBe("documentation and research");
  });

  it("marks only analysis as failed when local model files are absent", async () => {
    const store = new TraceLensStore(":memory:");
    stores.push(store);
    const session = store.createSession({ origin: "https://example.com", extensionVersion: "0.1.0" });
    const capture = store.addCapture(
      session.id,
      { page: { origin: "https://example.com", routePattern: "/" }, trigger: "manual" },
      { bytes: Buffer.from([1, 2, 3]), mimeType: "image/jpeg" },
      "hash",
      "queued",
    )!;
    const coordinator = new AnalysisCoordinator(store, new MissingVisualClassifier());
    coordinator.enqueue(capture.id);
    await coordinator.whenIdle();

    expect(store.getSession(session.id)).toMatchObject({ status: "active" });
    expect(store.getSession(session.id)!.captures[0]).toMatchObject({
      analysisStatus: "failed",
      error: "Local model files are missing. Run npm run model:prepare.",
    });
  });
});
