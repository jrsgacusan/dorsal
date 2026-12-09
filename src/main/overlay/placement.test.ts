import { describe, expect, it } from "vitest";
import type { Layout } from "../../shared/layout";
import {
  frameBounds,
  buildGeometries,
  collapsedLayout,
  listDisplays,
  resolveDisplay,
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

describe("frameBounds", () => {
  it("a tab centres on the display at full frame width", () => {
    expect(frameBounds(ultrawide, tabLayout)).toEqual({ x: 2320, y: 0, width: 480, height: 864 });
  });

  it("a notch centres on the notch", () => {
    const notched: DisplayGeometry = {
      ...builtIn,
      notch: { left: 664, right: 848, height: 32 },
    };
    expect(frameBounds(notched, notchLayout)).toEqual({ x: 516, y: 0, width: 480, height: 589 });
  });

  it("a corner pins the top right of the work area and spans its height", () => {
    expect(frameBounds(builtIn, cornerLayout)).toEqual({
      x: 1032,
      y: 38,
      width: 480,
      height: 944,
    });
  });

  it("x is clamped into a display barely wider than the frame", () => {
    const narrow: DisplayGeometry = {
      id: 5,
      label: "Narrow",
      bounds: { x: 100, y: 0, width: 450, height: 900 },
      workArea: { x: 100, y: 38, width: 450, height: 862 },
      notch: { left: 100, right: 285, height: 32 },
    };
    expect(frameBounds(narrow, notchLayout).x).toBe(100);
  });

  it("follows a display's negative origin", () => {
    const leftTab: Layout = { anchor: "menu-bar", shape: "tab", maxHeight: 589, notch: null };
    const leftCorner: Layout = { anchor: "corner", shape: "capsule", maxHeight: 957, notch: null };
    expect(frameBounds(leftAbove, leftTab)).toEqual({
      x: -996,
      y: -982,
      width: 480,
      height: 589,
    });
    expect(frameBounds(leftAbove, leftCorner)).toEqual({
      x: -480,
      y: -957,
      width: 480,
      height: 957,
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
