import type { Anchor, DisplayOption, Layout, Placement } from "../../shared/layout";

export const FRAME_WIDTH = 480;
export const CHIN = 26;

const MENU_BAR_HEIGHT_RATIO = 0.6;

export type Rect = { x: number; y: number; width: number; height: number };

export type DisplayGeometry = {
  id: number;
  label: string;
  bounds: Rect;
  workArea: Rect;
  notch: { left: number; right: number; height: number } | null;
};

export function buildGeometries(
  displays: { id: number; label: string; bounds: Rect; workArea: Rect }[],
  native: { id: number; safeAreaTop: number; notch: { left: number; right: number } | null }[],
): DisplayGeometry[] {
  return displays.map((display) => {
    const match = native.find((entry) => entry.id === display.id);
    return {
      id: display.id,
      label: display.label,
      bounds: display.bounds,
      workArea: display.workArea,
      notch: match?.notch ? { ...match.notch, height: match.safeAreaTop } : null,
    };
  });
}

export function resolveDisplay<D extends { id: number }>(
  displays: D[],
  primaryId: number,
  preferredId: number | null,
): D {
  const preferred = displays.find((display) => display.id === preferredId);
  if (preferred) return preferred;
  const primary = displays.find((display) => display.id === primaryId);
  if (primary) return primary;
  const [first] = displays;
  if (!first) throw new Error("no displays");
  return first;
}

export function collapsedLayout(geometry: DisplayGeometry, anchor: Anchor): Layout {
  if (anchor === "corner") {
    return { anchor, shape: "capsule", maxHeight: geometry.workArea.height, notch: null };
  }
  const maxHeight = Math.round(geometry.bounds.height * MENU_BAR_HEIGHT_RATIO);
  if (!geometry.notch) return { anchor, shape: "tab", maxHeight, notch: null };
  return {
    anchor,
    shape: "notch",
    maxHeight,
    notch: {
      width: geometry.notch.right - geometry.notch.left,
      height: geometry.notch.height,
      chin: CHIN,
    },
  };
}

export function frameBounds(geometry: DisplayGeometry, layout: Layout): Rect {
  const { bounds, workArea } = geometry;
  if (layout.anchor === "corner") {
    return {
      x: workArea.x + workArea.width - FRAME_WIDTH,
      y: workArea.y,
      width: FRAME_WIDTH,
      height: workArea.height,
    };
  }
  const centreX = geometry.notch
    ? (geometry.notch.left + geometry.notch.right) / 2
    : bounds.x + bounds.width / 2;
  const x = Math.max(
    bounds.x,
    Math.min(Math.round(centreX - FRAME_WIDTH / 2), bounds.x + bounds.width - FRAME_WIDTH),
  );
  return { x, y: bounds.y, width: FRAME_WIDTH, height: layout.maxHeight };
}

export function listDisplays(
  displays: { id: number; label: string }[],
  primaryId: number,
  placement: Placement,
): DisplayOption[] {
  const options = displays.map((display): DisplayOption => ({
    id: display.id,
    label: display.label,
    main: display.id === primaryId,
    connected: true,
  }));
  const saved = placement.displayId;
  if (saved !== null && !displays.some((display) => display.id === saved)) {
    options.push({
      id: saved,
      label: placement.displayLabel ?? "Display",
      main: false,
      connected: false,
    });
  }
  return options;
}
