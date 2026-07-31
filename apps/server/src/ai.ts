import { env, pipeline, RawImage } from "@huggingface/transformers";
import type { VisualLabel } from "@tracelens/contracts";
import { TraceLensStore } from "./store.js";

export const MODEL_ID = "Xenova/clip-vit-base-patch32";

const PROMPTS = new Map([
  ["software development", "a browser screen showing source code or software development tools"],
  ["documentation and research", "a browser screen showing documentation, articles, or research"],
  ["communication", "a browser screen showing email, messaging, or communication"],
  ["productivity and business", "a browser screen showing office productivity or business software"],
  ["shopping", "a browser screen showing online shopping or product browsing"],
  ["social media", "a browser screen showing a social media feed"],
  ["news", "a browser screen showing a news website"],
  ["video and entertainment", "a browser screen showing video, music, or entertainment"],
]);

type Classifier = (image: RawImage, labels: string[]) => Promise<Array<{ label: string; score: number }>>;
export type ModelState = "uninitialized" | "loading" | "ready" | "unavailable";

export interface ModelStatus {
  state: ModelState;
  modelId: string;
  message: string | null;
}

export interface VisualClassifier {
  readonly modelId: string;
  initialize(): Promise<void>;
  classify(bytes: Buffer, mimeType: string): Promise<VisualLabel[]>;
}

export class ClipVisualClassifier implements VisualClassifier {
  readonly modelId = MODEL_ID;
  private classifier: Classifier | null = null;

  constructor(
    private readonly cacheDirectory: string,
    private readonly allowDownload = false,
  ) {}

  async initialize(): Promise<void> {
    if (this.classifier) return;
    env.cacheDir = this.cacheDirectory;
    env.allowRemoteModels = this.allowDownload;
    this.classifier = (await pipeline("zero-shot-image-classification", this.modelId, { dtype: "q8" })) as unknown as Classifier;
  }

  async classify(bytes: Buffer, mimeType: string): Promise<VisualLabel[]> {
    await this.initialize();
    const image = await RawImage.fromBlob(new Blob([new Uint8Array(bytes)], { type: mimeType }));
    const prompts = [...PROMPTS.values()];
    const predictions = await this.classifier!(image, prompts);
    const promptToLabel = new Map([...PROMPTS.entries()].map(([label, prompt]) => [prompt, label]));
    return predictions.slice(0, 3).map((prediction) => ({
      label: promptToLabel.get(prediction.label) ?? prediction.label,
      score: Math.round(prediction.score * 10_000) / 10_000,
    }));
  }
}

export interface AnalysisService {
  getStatus(): ModelStatus;
  enqueue(captureId: string): void;
  retry(captureId: string): boolean;
}

export class AnalysisCoordinator implements AnalysisService {
  private state: ModelState = "uninitialized";
  private message: string | null = null;
  private initialization: Promise<void> | null = null;
  private queue: string[] = [];
  private queued = new Set<string>();
  private draining: Promise<void> | null = null;

  constructor(
    private readonly store: TraceLensStore,
    private readonly classifier: VisualClassifier,
  ) {}

  getStatus(): ModelStatus {
    return { state: this.state, modelId: this.classifier.modelId, message: this.message };
  }

  recover(): void {
    for (const id of this.store.getPendingCaptureIds()) this.enqueue(id);
  }

  enqueue(captureId: string): void {
    if (this.queued.has(captureId)) return;
    this.queued.add(captureId);
    this.queue.push(captureId);
    this.draining ??= this.drain().finally(() => {
      this.draining = null;
      if (this.queue.length > 0) this.enqueueDrain();
    });
  }

  retry(captureId: string): boolean {
    if (!this.store.queueCaptureAnalysis(captureId)) return false;
    this.state = "uninitialized";
    this.message = null;
    this.initialization = null;
    this.enqueue(captureId);
    return true;
  }

  async whenIdle(): Promise<void> {
    while (this.draining) await this.draining;
  }

  private enqueueDrain(): void {
    this.draining = this.drain().finally(() => {
      this.draining = null;
      if (this.queue.length > 0) this.enqueueDrain();
    });
  }

  private async ensureReady(): Promise<void> {
    if (this.state === "ready") return;
    if (this.state === "unavailable" && !this.initialization) throw new Error(this.message ?? "Local visual model is unavailable");
    if (!this.initialization) {
      this.state = "loading";
      this.initialization = this.classifier
        .initialize()
        .then(() => {
          this.state = "ready";
          this.message = null;
        })
        .catch((error: unknown) => {
          this.state = "unavailable";
          this.message = "Local model files are missing. Run npm run model:prepare.";
          throw error;
        })
        .finally(() => {
          this.initialization = null;
        });
    }
    await this.initialization;
  }

  private async drain(): Promise<void> {
    while (this.queue.length > 0) {
      const captureId = this.queue.shift()!;
      this.queued.delete(captureId);
      this.store.updateCaptureAnalysis(captureId, "processing", [], this.classifier.modelId);
      try {
        await this.ensureReady();
        const image = this.store.getImage(captureId);
        if (!image) throw new Error("Capture image no longer exists");
        const labels = await this.classifier.classify(image.bytes, image.mimeType);
        this.store.updateCaptureAnalysis(captureId, "complete", labels, this.classifier.modelId);
      } catch (error) {
        const detail = this.state === "unavailable" && this.message
          ? this.message
          : error instanceof Error
            ? error.message
            : "Visual analysis failed";
        this.store.updateCaptureAnalysis(captureId, "failed", [], this.classifier.modelId, detail);
      }
    }
  }
}
