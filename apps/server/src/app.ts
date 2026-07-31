import { createHash } from "node:crypto";
import { resolve } from "node:path";
import express, { type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import {
  ActivityEventInputSchema,
  CaptureMetadataSchema,
  CreateSessionInputSchema,
  FinishSessionInputSchema,
} from "@tracelens/contracts";
import { TraceLensStore } from "./store.js";
import type { AnalysisService } from "./ai.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 2 },
  fileFilter: (_request, file, callback) => callback(null, file.mimetype === "image/jpeg" || file.mimetype === "image/png"),
});

export function createApp(store: TraceLensStore, analysis?: AnalysisService) {
  const app = express();
  app.disable("x-powered-by");
  app.use("/demo", express.static(resolve(import.meta.dirname, "../public/demo"), { extensions: ["html"] }));
  app.get("/", (_request, response) => response.redirect("/demo/"));
  app.use(express.json({ limit: "64kb", type: "application/json" }));
  app.use((request, response, next) => {
    const origin = request.get("origin");
    if (origin?.startsWith("chrome-extension://")) {
      response.setHeader("Access-Control-Allow-Origin", origin);
      response.setHeader("Vary", "Origin");
      response.setHeader("Access-Control-Allow-Headers", "Content-Type");
      response.setHeader("Access-Control-Allow-Methods", "GET,POST,DELETE,OPTIONS");
    }
    if (request.method === "OPTIONS") return response.sendStatus(origin?.startsWith("chrome-extension://") ? 204 : 403);
    next();
  });

  app.get("/api/health", (_request, response) => {
    response.json({
      ok: true,
      database: "ready",
      ai: analysis?.getStatus() ?? { state: "unavailable", modelId: null, message: "Local analyzer is not configured." },
      version: "0.1.0",
    });
  });

  app.post("/api/sessions", (request, response) => {
    const parsed = CreateSessionInputSchema.safeParse(request.body);
    if (!parsed.success) return response.status(400).json({ error: "Invalid session payload" });
    return response.status(201).json(store.createSession({ origin: parsed.data.page.origin, extensionVersion: parsed.data.extensionVersion }));
  });

  app.post("/api/sessions/:id/events", (request, response) => {
    const parsed = ActivityEventInputSchema.safeParse(request.body);
    if (!parsed.success) return response.status(400).json({ error: "Invalid event payload" });
    const event = store.addEvent(request.params.id, parsed.data);
    return event ? response.status(201).json(event) : response.status(404).json({ error: "Active session not found" });
  });

  app.post("/api/sessions/:id/captures", upload.single("image"), (request, response) => {
    if (!request.file || (request.file.mimetype !== "image/jpeg" && request.file.mimetype !== "image/png")) {
      return response.status(400).json({ error: "A JPEG or PNG image is required" });
    }
    let rawMetadata: unknown;
    try {
      rawMetadata = JSON.parse(String(request.body.metadata));
    } catch {
      return response.status(400).json({ error: "Invalid capture metadata" });
    }
    const parsed = CaptureMetadataSchema.safeParse(rawMetadata);
    if (!parsed.success) return response.status(400).json({ error: "Invalid capture metadata" });
    const sha256 = createHash("sha256").update(request.file.buffer).digest("hex");
    const capture = store.addCapture(
      String(request.params.id),
      parsed.data,
      { bytes: request.file.buffer, mimeType: request.file.mimetype },
      sha256,
      analysis ? "queued" : "unavailable",
    );
    if (capture && analysis) analysis.enqueue(capture.id);
    return capture ? response.status(202).json(capture) : response.status(404).json({ error: "Active session not found" });
  });

  app.post("/api/sessions/:id/finish", (request, response) => {
    const parsed = FinishSessionInputSchema.safeParse(request.body);
    if (!parsed.success) return response.status(400).json({ error: "Invalid finish payload" });
    return store.finishSession(request.params.id, parsed.data.status)
      ? response.sendStatus(204)
      : response.status(404).json({ error: "Active session not found" });
  });

  app.get("/api/sessions", (_request, response) => response.json(store.listSessions()));

  app.get("/api/sessions/:id", (request, response) => {
    const session = store.getSession(request.params.id);
    return session ? response.json(session) : response.status(404).json({ error: "Session not found" });
  });

  app.get("/api/captures/:id/image", (request, response) => {
    const image = store.getImage(request.params.id);
    if (!image) return response.status(404).json({ error: "Capture not found" });
    response.setHeader("Content-Type", image.mimeType);
    response.setHeader("Cache-Control", "private, max-age=300");
    return response.send(image.bytes);
  });

  app.post("/api/captures/:id/retry", (request, response) => {
    if (!analysis) return response.status(503).json({ error: "Local analyzer is not configured" });
    return analysis.retry(String(request.params.id))
      ? response.status(202).json({ status: "queued" })
      : response.status(404).json({ error: "Capture not found" });
  });

  app.delete("/api/sessions/:id", (request, response) =>
    store.deleteSession(request.params.id) ? response.sendStatus(204) : response.status(404).json({ error: "Session not found" }),
  );
  app.delete("/api/data", (_request, response) => response.json({ deletedSessions: store.deleteAll() }));

  app.use((error: unknown, _request: Request, response: Response, _next: NextFunction) => {
    if (error instanceof multer.MulterError) return response.status(400).json({ error: error.code === "LIMIT_FILE_SIZE" ? "Image exceeds 5 MB" : "Invalid upload" });
    console.error(error);
    return response.status(500).json({ error: "Unexpected server error" });
  });

  return app;
}
