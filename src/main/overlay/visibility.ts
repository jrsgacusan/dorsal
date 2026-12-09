import { EventEmitter } from "node:events";
import { CLOSE_MS } from "../../shared/motion";

import { INITIAL_VISIBILITY, type VisibilityState } from "../../shared/visibility";

export type { VisibilityState };

export type VisibilityWindow = {
  showInactive(): void;
  hide(): void;
  isDestroyed(): boolean;
  on(event: "show", listener: () => void): unknown;
};

type Scheduled = { cancel(): void };

export type VisibilityDeps = {
  fallbackMs?: number;
  schedule?: (fn: () => void, ms: number) => Scheduled;
};

const FALLBACK_MARGIN_MS = 400;

function defaultSchedule(fn: () => void, ms: number): Scheduled {
  const handle = setTimeout(fn, ms);
  return { cancel: () => clearTimeout(handle) };
}

export function createVisibility(win: VisibilityWindow, deps: VisibilityDeps = {}) {
  const fallbackMs = deps.fallbackMs ?? CLOSE_MS + FALLBACK_MARGIN_MS;
  const schedule = deps.schedule ?? defaultSchedule;
  const events = new EventEmitter();
  let current: VisibilityState = INITIAL_VISIBILITY;
  let fallback: Scheduled | undefined;
  let windowHiddenAt: number | undefined;

  function cancelFallback() {
    fallback?.cancel();
    fallback = undefined;
  }

  function update(visible: boolean) {
    current = { visible, seq: current.seq + 1 };
  }

  function emitChange() {
    try {
      events.emit("change", current);
    } catch (error) {
      console.error("visibility listener failed", error);
    }
  }

  function hideWindow(seq: number) {
    if (current.visible || current.seq !== seq || windowHiddenAt === seq) return;
    cancelFallback();
    windowHiddenAt = seq;
    if (!win.isDestroyed()) win.hide();
  }

  function show() {
    if (current.visible) return;
    cancelFallback();
    update(true);
    if (!win.isDestroyed()) win.showInactive();
    emitChange();
  }

  function hide() {
    if (!current.visible) return;
    update(false);
    const seq = current.seq;
    fallback = schedule(() => {
      if (!current.visible && current.seq === seq && windowHiddenAt !== seq) {
        console.error(`hide fallback fired for seq ${seq}: the renderer never settled`);
      }
      hideWindow(seq);
    }, fallbackMs);
    emitChange();
  }

  win.on("show", () => {
    if (current.visible) return;
    cancelFallback();
    update(true);
    emitChange();
  });

  return {
    events,
    state: () => current,
    show,
    hide,
    toggle() {
      if (current.visible) hide();
      else show();
    },
    settled: hideWindow,
  };
}

export type Visibility = ReturnType<typeof createVisibility>;
