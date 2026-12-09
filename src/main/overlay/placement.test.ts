import { describe, expect, it } from "vitest";
import type { Layout } from "../../shared/layout";
import {
  anchoredBounds,
  buildGeometries,
  collapsedLayout,
  listDisplays,
  resolveDisplay,
  PILL_WINDOW,
  pillBounds,
} from "./placement";
import type { DisplayGeometry } from "./placement";

const ultrawide: DisplayGeometry = {
  id: 1,
  label: "LG",
  bounds: { x: 0, y: 0, width: 5120, height: 1440 },
  workArea: { x: 0, y: 25, width: 5120, height: 1415 },
  notch: null,
};

const builtIn: DisplayGeometry = {
  id: 2,
  label: "Built-in",
  bounds: { x: 0, y: 0, width: 1512, height: 982 },
  workArea: { x: 0, y: 38, width: 1512, height: 944 },
  notch: { left: 663, right: 848, height: 32 },
};

const leftAbove: DisplayGeometry = {
  id: 3,
  label: "Left",
  bounds: { x: -1512, y: -982, width: 1512, height: 982 },
  workArea: { x: -1512, y: -957, width: 1512, height: 957 },
  notch: null,
};

const tabLayout: Layout = { anchor: "menu-bar", shape: "tab", maxHeight: 864, notch: null };
const cornerLayout: Layout = { anchor: "corner", shape: "capsule", maxHeight: 944, notch: null };
const notchLayout: Layout = {
  anchor: "menu-bar",
  shape: "notch",
  maxHeight: 589,
  notch: { width: 185, height: 32, chin: 26 },
};

describe("resolveDisplay", () => {
  it("resolves the preferred display, else the main one", () => {
    expect(resolveDisplay([ultrawide, builtIn], 1, 2).id).toBe(2);
    expect(resolveDisplay([ultrawide, builtIn], 1, 9).id).toBe(1);
    expect(resolveDisplay([builtIn], 1, null).id).toBe(2);
  });

  it("resolveDisplay falls back to the first display when the primary is missing", () => {
    expect(resolveDisplay([builtIn, leftAbove], 99, null).id).toBe(2);
  });

  it("resolveDisplay throws on an empty list", () => {
    expect(() => resolveDisplay([], 1, null)).toThrow("no displays");
  });
});

describe("collapsedLayout", () => {
  it("menu bar on a display without a notch is a tab", () => {
    expect(collapsedLayout(ultrawide, "menu-bar")).toEqual(tabLayout);
  });

  it("the notch layout is the notch's width with a chin below the housing", () => {
    expect(collapsedLayout(builtIn, "menu-bar")).toEqual(notchLayout);
  });

  it("corner is a capsule as tall as the work area", () => {
    expect(collapsedLayout(builtIn, "corner")).toEqual({
      anchor: "corner",
      shape: "capsule",
      maxHeight: 944,
      notch: null,
    });
  });
});

describe("anchoredBounds", () => {
  it("menu-bar bounds centre on the display", () => {
    expect(anchoredBounds(ultrawide, tabLayout, { width: 196, height: 34 })).toEqual({
      x: 2462,
      y: 0,
      width: 196,
      height: 34,
    });
  });

  it("collapsed notch bounds cover only the camera housing in the menu bar", () => {
    expect(anchoredBounds(builtIn, notchLayout, { width: 185, height: 58 })).toEqual({
      x: 663,
      y: 0,
      width: 185,
      height: 58,
    });
  });

  it("an expanded list centres on the notch", () => {
    expect(anchoredBounds(builtIn, notchLayout, { width: 420, height: 589 })).toEqual({
      x: 546,
      y: 0,
      width: 420,
      height: 589,
    });
  });

  it("x is clamped into the display when the window nearly fills it", () => {
    const narrow: DisplayGeometry = {
      id: 5,
      label: "Narrow",
      bounds: { x: 100, y: 0, width: 450, height: 900 },
      workArea: { x: 100, y: 38, width: 450, height: 862 },
      notch: { left: 100, right: 285, height: 32 },
    };
    const bounds = anchoredBounds(narrow, notchLayout, { width: 440, height: 300 });
    expect(bounds.x).toBe(100);
    expect(bounds.x).toBeGreaterThanOrEqual(narrow.bounds.x);
  });

  it("a notch layout clamps height to maxHeight", () => {
    expect(anchoredBounds(builtIn, notchLayout, { width: 420, height: 5000 }).height).toBe(589);
  });

  it("corner bounds pin the top-right of the work area and grow down-left", () => {
    expect(anchoredBounds(builtIn, cornerLayout, { width: 196, height: 50 })).toEqual({
      x: 1316,
      y: 38,
      width: 196,
      height: 50,
    });
    expect(anchoredBounds(builtIn, cornerLayout, { width: 416, height: 600 })).toEqual({
      x: 1096,
      y: 38,
      width: 416,
      height: 600,
    });
  });

  it("heights clamp to the layout's maxHeight", () => {
    expect(anchoredBounds(builtIn, cornerLayout, { width: 416, height: 5000 }).height).toBe(944);
    expect(anchoredBounds(ultrawide, tabLayout, { width: 440, height: 5000 }).height).toBe(864);
  });

  it("bounds follow a display's negative origin", () => {
    const leftTab: Layout = { anchor: "menu-bar", shape: "tab", maxHeight: 589, notch: null };
    const leftCorner: Layout = { anchor: "corner", shape: "capsule", maxHeight: 957, notch: null };
    expect(anchoredBounds(leftAbove, leftTab, { width: 196, height: 34 })).toEqual({
      x: -854,
      y: -982,
      width: 196,
      height: 34,
    });
    expect(anchoredBounds(leftAbove, leftCorner, { width: 196, height: 34 })).toEqual({
      x: -196,
      y: -957,
      width: 196,
      height: 34,
    });
  });
});

describe("buildGeometries", () => {
  const displays = [
    {
      id: 1,
      label: "LG",
      bounds: ultrawide.bounds,
      workArea: ultrawide.workArea,
    },
    {
      id: 2,
      label: "Built-in",
      bounds: builtIn.bounds,
      workArea: builtIn.workArea,
    },
  ];

  it("joins native notch data by id", () => {
    const geometries = buildGeometries(displays, [
      { id: 2, safeAreaTop: 32, notch: { left: 663, right: 848 } },
    ]);
    expect(geometries[1]?.notch).toEqual({ left: 663, right: 848, height: 32 });
    expect(geometries[0]?.notch).toBeNull();
  });

  it("without native data gives no notch", () => {
    expect(buildGeometries(displays, []).map((geometry) => geometry.notch)).toEqual([null, null]);
  });
});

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

describe("listDisplays", () => {
  const displays = [
    { id: 1, label: "LG" },
    { id: 2, label: "Built-in" },
  ];

  it("marks the main display and lists every connected display", () => {
    expect(
      listDisplays(displays, 2, { anchor: "menu-bar", displayId: null, displayLabel: null }),
    ).toEqual([
      { id: 1, label: "LG", main: false, connected: true },
      { id: 2, label: "Built-in", main: true, connected: true },
    ]);
  });

  it("lists the saved display as not connected when it is unplugged", () => {
    expect(
      listDisplays(displays, 2, { anchor: "corner", displayId: 9, displayLabel: "Office" }),
    ).toEqual([
      { id: 1, label: "LG", main: false, connected: true },
      { id: 2, label: "Built-in", main: true, connected: true },
      { id: 9, label: "Office", main: false, connected: false },
    ]);
  });

  it("does not repeat a saved display that is connected", () => {
    expect(
      listDisplays(displays, 2, { anchor: "corner", displayId: 1, displayLabel: "LG" }),
    ).toHaveLength(2);
  });
});
