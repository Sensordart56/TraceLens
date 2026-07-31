import { describe, expect, it } from "vitest";
import { clampOverlayPosition, shouldStartOverlayDrag } from "./overlay-position";

describe("recording overlay dragging", () => {
  it("starts only from the intended primary-pointer handle", () => {
    expect(shouldStartOverlayDrag({ button: 0, isPrimary: true, fromHandle: true })).toBe(true);
    expect(shouldStartOverlayDrag({ button: 0, isPrimary: true, fromHandle: false })).toBe(false);
    expect(shouldStartOverlayDrag({ button: 1, isPrimary: true, fromHandle: true })).toBe(false);
    expect(shouldStartOverlayDrag({ button: 0, isPrimary: false, fromHandle: true })).toBe(false);
  });

  it("keeps the full overlay inside the visible viewport", () => {
    expect(clampOverlayPosition({ x: 500, y: -20 }, { width: 320, height: 240 }, { width: 100, height: 50 }))
      .toEqual({ x: 220, y: 0 });
    expect(clampOverlayPosition({ x: 40, y: 40 }, { width: 80, height: 30 }, { width: 100, height: 50 }))
      .toEqual({ x: 0, y: 0 });
  });
});
