export const PILL_WINDOW = { width: 196, height: 34 } as const;

type Rect = { x: number; y: number; width: number; height: number };

export function topCentreBounds(
  display: { bounds: Rect },
  size: { width: number; height: number },
): Rect {
  const { bounds } = display;
  return {
    x: bounds.x + Math.round((bounds.width - size.width) / 2),
    y: bounds.y,
    width: size.width,
    height: size.height,
  };
}

export function pillBounds(display: { bounds: Rect }): Rect {
  return topCentreBounds(display, PILL_WINDOW);
}
