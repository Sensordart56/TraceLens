import type { OverlayPosition } from "./messages";

interface Dimensions {
  width: number;
  height: number;
}

interface DragStartInput {
  button: number;
  isPrimary: boolean;
  fromHandle: boolean;
}

export function shouldStartOverlayDrag(input: DragStartInput): boolean {
  return input.fromHandle && input.isPrimary && input.button === 0;
}

export function clampOverlayPosition(
  position: OverlayPosition,
  viewport: Dimensions,
  overlay: Dimensions,
): OverlayPosition {
  const maxX = Math.max(0, viewport.width - overlay.width);
  const maxY = Math.max(0, viewport.height - overlay.height);
  return {
    x: Math.min(Math.max(0, position.x), maxX),
    y: Math.min(Math.max(0, position.y), maxY),
  };
}
