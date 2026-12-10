export const RELOAD_DELAY_MS = 500;
export const RELOAD_BACKOFF_MS = 5000;
export const CRASH_WINDOW_MS = 10000;

type Listener = (event: unknown, details: { reason: string; exitCode: number }) => void;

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

  const listener: Listener = (_event, details) => {
    if (details.reason === "clean-exit") return;
    if (pending) return;
    const recent = lastReloadAt !== undefined && now() - lastReloadAt < CRASH_WINDOW_MS;
    const delay = recent ? RELOAD_BACKOFF_MS : RELOAD_DELAY_MS;
    log(`renderer gone (${details.reason}, exit ${details.exitCode}), reloading in ${delay} ms`);
    pending = schedule(() => {
      pending = undefined;
      if (win.isDestroyed()) return;
      lastReloadAt = now();
      win.webContents.reload();
      deps.onReload?.();
    }, delay);
  };

  win.webContents.on("render-process-gone", listener);

  return () => {
    win.webContents.off("render-process-gone", listener);
    pending?.cancel();
    pending = undefined;
  };
}
