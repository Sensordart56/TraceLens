import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { TraceLensStore } from "./store.js";

describe("TraceLens API", () => {
  let directory: string;
  let store: TraceLensStore;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "tracelens-test-"));
    store = new TraceLensStore(join(directory, "test.sqlite"));
  });

  afterEach(() => {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  });

  it("creates, populates, finishes, loads, and deletes a session", async () => {
    const app = createApp(store);
    const sessionResponse = await request(app)
      .post("/api/sessions")
      .send({ page: { origin: "https://example.com", routePattern: "/:segment" }, extensionVersion: "0.1.0" })
      .expect(201);
    const id = sessionResponse.body.id as string;

    await request(app)
      .post(`/api/sessions/${id}/events`)
      .send({ kind: "scroll_milestone", page: { origin: "https://example.com", routePattern: "/:segment" }, metadata: { milestone: 25 } })
      .expect(201);
    await request(app)
      .post(`/api/sessions/${id}/captures`)
      .field("metadata", JSON.stringify({ page: { origin: "https://example.com", routePattern: "/:segment" }, trigger: "manual" }))
      .attach("image", Buffer.from([0xff, 0xd8, 0xff, 0xd9]), { filename: "capture.jpg", contentType: "image/jpeg" })
      .expect(202);
    await request(app).post(`/api/sessions/${id}/finish`).send({ status: "completed" }).expect(204);

    const detail = await request(app).get(`/api/sessions/${id}`).expect(200);
    expect(detail.body).toMatchObject({ id, status: "completed", eventCount: 1, captureCount: 1 });
    expect(detail.body.events[0].metadata).toEqual({ milestone: 25 });

    await request(app).delete(`/api/sessions/${id}`).expect(204);
    await request(app).get(`/api/sessions/${id}`).expect(404);
  });

  it("rejects extra event metadata so sensitive values cannot be stored", async () => {
    const app = createApp(store);
    const session = store.createSession({ origin: "https://example.com", extensionVersion: "0.1.0" });
    await request(app)
      .post(`/api/sessions/${session.id}/events`)
      .send({
        kind: "button_click",
        page: { origin: "https://example.com", routePattern: "/" },
        metadata: { value: "secret", selector: "#password" },
      })
      .expect(400);
    expect(store.getSession(session.id)?.eventCount).toBe(0);
  });

  it("serves the deterministic reviewer demo", async () => {
    const response = await request(createApp(store)).get("/demo/").expect(200);
    expect(response.text).toContain("Safe reviewer workspace");
  });
});
