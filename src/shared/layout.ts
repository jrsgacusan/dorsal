export const ANCHORS = ["menu-bar", "corner"] as const;

export type Anchor = (typeof ANCHORS)[number];

export type PillShape = "tab" | "notch" | "capsule";

export type NotchLayout = { width: number; height: number; chin: number };

export type Layout = {
  anchor: Anchor;
  shape: PillShape;
  maxHeight: number;
  notch: NotchLayout | null;
};

export function expandedNotchInset(layout: Layout): number {
  return layout.shape === "notch" ? (layout.notch?.height ?? 0) : 0;
}

export type Placement = { anchor: Anchor; displayId: number | null; displayLabel: string | null };

export type DisplayOption = { id: number; label: string; main: boolean; connected: boolean };
