import { EventEmitter } from "node:events";
import type { BrowserWindow } from "electron";
import type { Anchor, Layout } from "../../shared/layout";
import { RELOCATE_FADE } from "../../shared/motion";
import type { PanelResult } from "../panel";
import { collapsedLayout, frameBounds } from "./placement";
import type { DisplayGeometry, Rect } from "./placement";

export type OverlayWindow = Pick<
  BrowserWindow,
  | "setBounds"
  | "setFocusable"
  | "getNativeWindowHandle"
  | "isDestroyed"
  | "setIgnoreMouseEvents"
  | "isVisible"
>;

export type PlacementSource = () => {
  geometry: DisplayGeometry;
  anchor: Anchor;
};

export type Scheduler = (fn: () => void, ms: number) => { cancel(): void };

export type OverlayControllerDeps = {
  placement: PlacementSource;
  makeKey: (handle: Buffer) => PanelResult;
  resignKey: (handle: Buffer) => PanelResult;
  onExpanded?: (expanded: boolean) => void;
  log?: (message: string) => void;
  schedule?: Scheduler;
  fallbackMs?: number;
};

type Place = { bounds: Rect; layout: Layout };

type Pending = { seq: number; next: Place; timer: { cancel(): void } };

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function samePlace(a: Place, b: Place): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function defaultSchedule(fn: () => void, ms: number) {
  const handle = setTimeout(fn, ms);
  return { cancel: () => clearTimeout(handle) };
}

export function createOverlayController(win: OverlayWindow, deps: OverlayControllerDeps) {
  const events = new EventEmitter();
  const log = deps.log ?? ((message: string) => console.error(message));
  const schedule = deps.schedule ?? defaultSchedule;
  const fallbackMs = deps.fallbackMs ?? RELOCATE_FADE.duration * 1000 + 400;

  function resolve(): Place {
    const { geometry, anchor } = deps.placement();
    const layout = collapsedLayout(geometry, anchor);
    return { bounds: frameBounds(geometry, layout), layout };
  }

  let current: Place = resolve();
  let placed: Place | null = null;
  let interactive = false;
  let expanded = false;
  let pending: Pending | null = null;
  let seq = 0;

  function move(next: Place) {
    if (win.isDestroyed()) return;
    win.setBounds(next.bounds);
    current = next;
    placed = next;
    events.emit("layout", next.layout);
  }

  function settle(target: Pending) {
    if (pending !== target) return;
    pending = null;
    target.timer.cancel();
    move(target.next);
  }

  function grabKeyboard() {
    win.setFocusable(true);
    const result = deps.makeKey(win.getNativeWindowHandle());
    if (!result.ok) {
      console.error(`overlay could not take the keyboard: ${result.reason}`);
      if (!expanded) win.setFocusable(false);
    }
  }

  return {
    events,
    layout(): Layout {
      return current.layout;
    },
    relayout() {
      if (win.isDestroyed()) return;
      let next: Place;
      try {
        next = resolve();
      } catch (error) {
        log(`overlay relayout failed: ${reasonOf(error)}`);
        return;
      }
      if (!pending && placed && samePlace(placed, next)) return;
      if (!placed || !win.isVisible()) {
        if (pending) {
          pending.timer.cancel();
          pending = null;
        }
        move(next);
        return;
      }
      if (pending) {
        pending.next = next;
        return;
      }
      seq += 1;
      const target: Pending = {
        seq,
        next,
        timer: schedule(() => {
          log(`overlay relocate ${target.seq} was not answered, moving anyway`);
          settle(target);
        }, fallbackMs),
      };
      pending = target;
      events.emit("relocate", target.seq);
    },
    relocated(answered: number) {
      if (win.isDestroyed()) return;
      if (pending && pending.seq === answered) settle(pending);
    },
    setInteractive(next: boolean) {
      if (win.isDestroyed()) return;
      if (next === interactive) return;
      interactive = next;
      win.setIgnoreMouseEvents(!next, { forward: true });
    },
    setExpanded(next: boolean) {
      if (win.isDestroyed()) return;
      if (next) {
        grabKeyboard();
        expanded = true;
        deps.onExpanded?.(true);
        return;
      }
      expanded = false;
      win.setFocusable(false);
      const result = deps.resignKey(win.getNativeWindowHandle());
      if (!result.ok) log(`overlay could not give the keyboard back: ${result.reason}`);
      deps.onExpanded?.(false);
    },
    takeKeyboard() {
      if (win.isDestroyed()) return;
      grabKeyboard();
    },
    releaseKeyboard() {
      if (win.isDestroyed()) return;
      const result = deps.resignKey(win.getNativeWindowHandle());
      if (!result.ok) log(`overlay could not give the keyboard back: ${result.reason}`);
      if (!expanded) win.setFocusable(false);
    },
  };
}

export type OverlayController = ReturnType<typeof createOverlayController>;
