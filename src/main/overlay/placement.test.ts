import { describe, expect, it } from "vitest";
import { PILL_WINDOW, pillBounds, topCentreBounds } from "./placement";

describe("pillBounds", () => {
  it("centers the pill on a wide display at the origin", () => {
    expect(pillBounds({ bounds: { x: 0, y: 0, width: 5120, height: 1440 } })).toEqual({
      x: 2462,
      y: 0,
      width: 196,
      height: 34,
    });
  });

  it("uses the display origin for a display placed left and above", () => {
    expect(pillBounds({ bounds: { x: -1512, y: -982, width: 1512, height: 982 } })).toEqual({
      x: -854,
      y: -982,
      width: 196,
      height: 34,
    });
  });

  it("rounds an odd width", () => {
    expect(pillBounds({ bounds: { x: 0, y: 0, width: 1513, height: 900 } }).x).toBe(659);
  });

  it("exports the window size", () => {
    expect(PILL_WINDOW).toEqual({ width: 196, height: 34 });
  });
});

describe("topCentreBounds", () => {
  it("centres any size at the top of the display", () => {
    expect(
      topCentreBounds(
        { bounds: { x: 0, y: 0, width: 5120, height: 1440 } },
        { width: 420, height: 300 },
      ),
    ).toEqual({ x: 2350, y: 0, width: 420, height: 300 });
  });
});
