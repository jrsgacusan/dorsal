export const PILL_WINDOW = { width: 196, height: 34 } as const;

type Rect = { x: number; y: number; width: number; height: number };

export function pillBounds(display: { bounds: Rect }): Rect {
  const { bounds } = display;
  return {
    x: bounds.x + Math.round((bounds.width - PILL_WINDOW.width) / 2),
    y: bounds.y,
    width: PILL_WINDOW.width,
    height: PILL_WINDOW.height,
  };
}
