import type { RenderProcessGoneDetails } from "electron";

export const RELOAD_DELAY_MS = 500;
export const RELOAD_BACKOFF_MS = 5000;
export const CRASH_WINDOW_MS = 10000;
export const MAX_QUICK_CRASHES = 5;

type Listener = (
  event: unknown,
  details: { reason: RenderProcessGoneDetails["reason"]; exitCode: number },
) => void;

export type RecoverableWindow = {
  isDestroyed(): boolean;
  webContents: {
    on(event: "render-process-gone", listener: Listener): unknown;
    off(event: "render-process-gone", listener: Listener): unknown;
    reload(): void;
  };
};

type Schedule = (fn: () => void, ms: number) => { cancel(): void };

const defaultSchedule: Schedule = (fn, ms) => {
  const timer = setTimeout(fn, ms);
  return { cancel: () => clearTimeout(timer) };
};

export function watchRenderer(
  win: RecoverableWindow,
  deps: {
    onReload?: () => void;
    log?: (line: string) => void;
    now?: () => number;
    schedule?: Schedule;
  } = {},
): () => void {
  const log = deps.log ?? ((line: string) => console.error(line));
  const now = deps.now ?? Date.now;
  const schedule = deps.schedule ?? defaultSchedule;
  let pending: { cancel(): void } | undefined;
  let lastReloadAt: number | undefined;
  let reloadsInARow = 0;

  const listener: Listener = (_event, details) => {
    if (details.reason === "clean-exit") return;
    if (pending) {
      log(`renderer gone (${details.reason}, exit ${details.exitCode}), already reloading`);
      return;
    }
    const recent = lastReloadAt !== undefined && now() - lastReloadAt < CRASH_WINDOW_MS;
    if (!recent) reloadsInARow = 0;
    if (reloadsInARow >= MAX_QUICK_CRASHES) {
      log(`renderer keeps crashing, giving up after ${MAX_QUICK_CRASHES} reloads`);
      return;
    }
    const delay = recent ? RELOAD_BACKOFF_MS : RELOAD_DELAY_MS;
    log(`renderer gone (${details.reason}, exit ${details.exitCode}), reloading in ${delay} ms`);
    pending = schedule(() => {
      pending = undefined;
      if (win.isDestroyed()) return;
      lastReloadAt = now();
      reloadsInARow += 1;
      try {
        win.webContents.reload();
        deps.onReload?.();
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        log(`renderer reload failed: ${message}`);
      }
    }, delay);
  };

  win.webContents.on("render-process-gone", listener);

  return () => {
    win.webContents.off("render-process-gone", listener);
    pending?.cancel();
    pending = undefined;
  };
}
