import { describe, expect, it } from "vitest";
import { captureDataUrlToBlob } from "./capture-data";

describe("captureDataUrlToBlob", () => {
  it("decodes Chrome screenshot pixels without fetching a data URL", async () => {
    const blob = captureDataUrlToBlob("data:image/jpeg;base64,/9j/2Q==");
    expect(blob.type).toBe("image/jpeg");
    expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual([255, 216, 255, 217]);
  });

  it("rejects non-image and non-base64 data", () => {
    expect(() => captureDataUrlToBlob("data:text/plain;base64,dGVzdA==")).toThrow("unsupported screenshot format");
    expect(() => captureDataUrlToBlob("https://example.com/capture.jpg")).toThrow("unsupported screenshot format");
  });
});
