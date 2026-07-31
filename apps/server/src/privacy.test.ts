import { describe, expect, it } from "vitest";
import { sanitizePageUrl } from "./privacy.js";

describe("sanitizePageUrl", () => {
  it("keeps only the origin and path shape", () => {
    expect(sanitizePageUrl("https://example.com/users/alice@example.com/orders/secret?token=abc#card")).toEqual({
      origin: "https://example.com",
      routePattern: "/:segment/:segment/:segment/:segment",
    });
  });

  it("rejects unsupported and invalid URLs", () => {
    expect(sanitizePageUrl("chrome://settings")).toBeNull();
    expect(sanitizePageUrl("not a url")).toBeNull();
  });
});
