export type Anchor = "menu-bar" | "corner";

export type PillShape = "tab" | "notch" | "capsule";

export type NotchLayout = { width: number; height: number; leftEar: number; rightEar: number };

export type Layout = {
  anchor: Anchor;
  shape: PillShape;
  maxHeight: number;
  notch: NotchLayout | null;
};

export type Placement = { anchor: Anchor; displayId: number | null; displayLabel: string | null };

export type DisplayOption = { id: number; label: string; main: boolean; connected: boolean };
