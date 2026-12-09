import { EventEmitter } from "node:events";
import { CLOSE_MS } from "../../shared/motion";

export type VisibilityState = { visible: boolean; seq: number };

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
  let current: VisibilityState = { visible: true, seq: 0 };
  let fallback: Scheduled | undefined;
  let windowHiddenAt: number | undefined;

  function cancelFallback() {
    fallback?.cancel();
    fallback = undefined;
  }

  function update(visible: boolean) {
    current = { visible, seq: current.seq + 1 };
    events.emit("change", current);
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
  }

  function hide() {
    if (!current.visible) return;
    update(false);
    const seq = current.seq;
    fallback = schedule(() => hideWindow(seq), fallbackMs);
  }

  win.on("show", () => {
    if (current.visible) return;
    cancelFallback();
    update(true);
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
