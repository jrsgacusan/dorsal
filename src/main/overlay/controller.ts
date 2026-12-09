import type { BrowserWindow } from "electron";
import type { PanelResult } from "../panel";
import { topCentreBounds } from "./placement";

type Rect = { x: number; y: number; width: number; height: number };

export type OverlayWindow = Pick<
  BrowserWindow,
  "setBounds" | "setFocusable" | "blur" | "getNativeWindowHandle" | "isDestroyed"
>;

export type OverlayControllerDeps = {
  display: () => { bounds: Rect };
  makeKey: (handle: Buffer) => PanelResult;
  onExpanded?: (expanded: boolean) => void;
};

const MIN_WIDTH = 196;
const MAX_WIDTH = 440;
const MIN_HEIGHT = 34;
const MAX_HEIGHT_RATIO = 0.6;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function createOverlayController(win: OverlayWindow, deps: OverlayControllerDeps) {
  return {
    setSize(size: { width: number; height: number }) {
      if (win.isDestroyed()) return;
      const display = deps.display();
      const maxHeight = Math.max(MIN_HEIGHT, Math.round(display.bounds.height * MAX_HEIGHT_RATIO));
      win.setBounds(
        topCentreBounds(display, {
          width: clamp(size.width, MIN_WIDTH, MAX_WIDTH),
          height: clamp(size.height, MIN_HEIGHT, maxHeight),
        }),
      );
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
        deps.onExpanded?.(result.ok);
        return;
      }
      win.setFocusable(false);
      win.blur();
      deps.onExpanded?.(false);
    },
  };
}

export type OverlayController = ReturnType<typeof createOverlayController>;
