import { EventEmitter } from "node:events";
import type { BrowserWindow } from "electron";
import type { Anchor, Layout } from "../../shared/layout";
import type { PanelResult } from "../panel";
import { PILL_WINDOW, anchoredBounds, collapsedLayout } from "./placement";
import type { DisplayGeometry } from "./placement";

export type OverlayWindow = Pick<
  BrowserWindow,
  "setBounds" | "setFocusable" | "blur" | "getNativeWindowHandle" | "isDestroyed"
>;

export type PlacementSource = () => {
  geometry: DisplayGeometry;
  anchor: Anchor;
};

export type OverlayControllerDeps = {
  placement: PlacementSource;
  makeKey: (handle: Buffer) => PanelResult;
  onExpanded?: (expanded: boolean) => void;
  log?: (message: string) => void;
};

const MIN_WIDTH = 196;
const MAX_WIDTH = 440;
const MIN_HEIGHT = 34;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function sameLayout(a: Layout, b: Layout): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function createOverlayController(win: OverlayWindow, deps: OverlayControllerDeps) {
  const events = new EventEmitter();
  const log = deps.log ?? ((message: string) => console.error(message));
  let lastSize: { width: number; height: number } = { ...PILL_WINDOW };

  function resolve() {
    const { geometry, anchor } = deps.placement();
    return { geometry, layout: collapsedLayout(geometry, anchor) };
  }

  let current = resolve();

  function minWidth(layout: Layout): number {
    return layout.shape === "notch" && layout.notch ? layout.notch.width : MIN_WIDTH;
  }

  function minHeight(layout: Layout): number {
    return layout.shape === "notch" && layout.notch
      ? layout.notch.height + layout.notch.chin
      : MIN_HEIGHT;
  }

  return {
    events,
    layout(): Layout {
      return current.layout;
    },
    setSize(size: { width: number; height: number }) {
      if (win.isDestroyed()) return;
      lastSize = {
        width: clamp(size.width, minWidth(current.layout), MAX_WIDTH),
        height: Math.max(minHeight(current.layout), size.height),
      };
      win.setBounds(anchoredBounds(current.geometry, current.layout, lastSize));
    },
    relayout() {
      if (win.isDestroyed()) return;
      let next: ReturnType<typeof resolve>;
      try {
        next = resolve();
      } catch (error) {
        log(`overlay relayout failed: ${reasonOf(error)}`);
        return;
      }
      win.setBounds(anchoredBounds(next.geometry, next.layout, lastSize));
      const changed = !sameLayout(next.layout, current.layout);
      current = next;
      if (changed) events.emit("layout", next.layout);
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
        deps.onExpanded?.(true);
        return;
      }
      win.setFocusable(false);
      win.blur();
      deps.onExpanded?.(false);
    },
  };
}

export type OverlayController = ReturnType<typeof createOverlayController>;
