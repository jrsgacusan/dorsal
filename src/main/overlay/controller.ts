import { EventEmitter } from "node:events";
import type { BrowserWindow } from "electron";
import type { Anchor, Layout } from "../../shared/layout";
import type { PanelResult } from "../panel";
import { PILL_WINDOW, anchoredBounds, collapsedLayout } from "./placement";
import type { DisplayGeometry, Rect } from "./placement";

export type OverlayWindow = Pick<
  BrowserWindow,
  "setBounds" | "setFocusable" | "blur" | "getNativeWindowHandle" | "isDestroyed"
>;

export type PlacementSource = () => {
  geometry: DisplayGeometry;
  anchor: Anchor;
  statusItems: Rect[];
};

export type OverlayControllerDeps = {
  placement: PlacementSource;
  makeKey: (handle: Buffer) => PanelResult;
};

const MIN_WIDTH = 196;
const MAX_WIDTH = 440;
const MIN_HEIGHT = 34;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function sameLayout(a: Layout, b: Layout): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function createOverlayController(win: OverlayWindow, deps: OverlayControllerDeps) {
  const events = new EventEmitter();
  let lastSize: { width: number; height: number } = { ...PILL_WINDOW };

  function resolve() {
    const { geometry, anchor, statusItems } = deps.placement();
    return { geometry, layout: collapsedLayout(geometry, anchor, statusItems) };
  }

  let current = resolve().layout;

  return {
    events,
    layout(): Layout {
      return current;
    },
    setSize(size: { width: number; height: number }) {
      if (win.isDestroyed()) return;
      lastSize = {
        width: clamp(size.width, MIN_WIDTH, MAX_WIDTH),
        height: Math.max(MIN_HEIGHT, size.height),
      };
      win.setBounds(anchoredBounds(deps.placement().geometry, current, lastSize));
    },
    relayout() {
      if (win.isDestroyed()) return;
      const { geometry, layout } = resolve();
      win.setBounds(anchoredBounds(geometry, layout, lastSize));
      if (sameLayout(layout, current)) return;
      current = layout;
      events.emit("layout", layout);
    },
    setExpanded(expanded: boolean) {
      if (win.isDestroyed()) return;
      if (expanded) {
        win.setFocusable(true);
        const result = deps.makeKey(win.getNativeWindowHandle());
        if (!result.ok) {
          console.error(`overlay could not take the keyboard: ${result.reason}`);
          win.setFocusable(false);
        }
        return;
      }
      win.setFocusable(false);
      win.blur();
    },
  };
}

export type OverlayController = ReturnType<typeof createOverlayController>;
