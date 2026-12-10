import type { RenderProcessGoneDetails } from "electron";
import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { MAX_QUICK_CRASHES, watchRenderer } from "./recover";

type Listener = (
  event: unknown,
  details: { reason: RenderProcessGoneDetails["reason"]; exitCode: number },
) => void;

function setup() {
  const emitter = new EventEmitter();
  const state = { destroyed: false, clock: 0 };
  const reload = vi.fn();
  const onReload = vi.fn();
  const log = vi.fn();
  const scheduled: { fn: () => void; ms: number; cancel: ReturnType<typeof vi.fn> }[] = [];
  const win = {
    isDestroyed: () => state.destroyed,
    webContents: {
      on: (event: "render-process-gone", listener: Listener) =>
        emitter.on(event, listener),
      off: (event: "render-process-gone", listener: Listener) =>
        emitter.off(event, listener),
      reload,
    },
  };
  const dispose = watchRenderer(win, {
    onReload,
    log,
    now: () => state.clock,
    schedule: (fn, ms) => {
      const cancel = vi.fn();
      scheduled.push({ fn, ms, cancel });
      return { cancel };
    },
  });
  const crash = (reason: RenderProcessGoneDetails["reason"] = "crashed") =>
    emitter.emit("render-process-gone", {}, { reason, exitCode: 1 });
  return { emitter, state, reload, onReload, log, scheduled, dispose, crash };
}

describe("watchRenderer", () => {
  it("reloads 500 ms after a crash", () => {
    const { crash, scheduled, reload, onReload, log } = setup();
    crash();
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]?.ms).toBe(500);
    expect(log).toHaveBeenCalledWith("renderer gone (crashed, exit 1), reloading in 500 ms");
    scheduled[0]?.fn();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(onReload).toHaveBeenCalledTimes(1);
  });

  it("ignores a clean exit", () => {
    const { crash, scheduled } = setup();
    crash("clean-exit");
    expect(scheduled).toHaveLength(0);
  });

  it("does nothing when the window is destroyed", () => {
    const { crash, scheduled, state, reload, onReload } = setup();
    crash();
    state.destroyed = true;
    scheduled[0]?.fn();
    expect(reload).not.toHaveBeenCalled();
    expect(onReload).not.toHaveBeenCalled();
  });

  it("backs off after a crash right after a reload", () => {
    const { crash, scheduled, state } = setup();
    state.clock = 0;
    crash();
    state.clock = 500;
    scheduled[0]?.fn();
    state.clock = 3000;
    crash();
    expect(scheduled[1]?.ms).toBe(5000);
    state.clock = 8000;
    scheduled[1]?.fn();
    state.clock = 20000;
    crash();
    expect(scheduled[2]?.ms).toBe(500);
  });

  it("collapses duplicate crash events into one reload", () => {
    const { crash, scheduled } = setup();
    crash();
    crash();
    expect(scheduled).toHaveLength(1);
  });

  it("dispose removes the listener and cancels the pending reload", () => {
    const { crash, scheduled, dispose, emitter } = setup();
    crash();
    dispose();
    expect(scheduled[0]?.cancel).toHaveBeenCalledTimes(1);
    expect(emitter.listenerCount("render-process-gone")).toBe(0);
    crash();
    expect(scheduled).toHaveLength(1);
  });

  it("logs and keeps watching when reload throws", () => {
    const { crash, scheduled, reload, log, state } = setup();
    reload.mockImplementationOnce(() => {
      throw new Error("gone");
    });
    crash();
    expect(() => scheduled[0]?.fn()).not.toThrow();
    expect(log).toHaveBeenCalledWith(expect.stringContaining("renderer reload failed: gone"));
    state.clock = 60000;
    crash();
    expect(scheduled).toHaveLength(2);
  });

  it("logs when onReload throws", () => {
    const { crash, scheduled, onReload, log } = setup();
    onReload.mockImplementationOnce(() => {
      throw new Error("hook");
    });
    crash();
    expect(() => scheduled[0]?.fn()).not.toThrow();
    expect(log).toHaveBeenCalledWith(expect.stringContaining("renderer reload failed"));
  });

  it("stops after five quick crashes", () => {
    const { crash, scheduled, reload, log, state } = setup();
    for (let i = 0; i < MAX_QUICK_CRASHES; i += 1) {
      crash();
      scheduled[i]?.fn();
      state.clock += 1000;
    }
    expect(reload).toHaveBeenCalledTimes(5);
    crash();
    expect(scheduled).toHaveLength(5);
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("renderer keeps crashing, giving up after 5 reloads"),
    );
  });

  it("a crash after a quiet window resets the count", () => {
    const { crash, scheduled, state } = setup();
    for (let i = 0; i < 4; i += 1) {
      crash();
      scheduled[i]?.fn();
      state.clock += 1000;
    }
    state.clock += 20000;
    crash();
    expect(scheduled[4]?.ms).toBe(500);
    scheduled[4]?.fn();
    state.clock += 1000;
    for (let i = 5; i < 9; i += 1) {
      crash();
      expect(scheduled).toHaveLength(i + 1);
      scheduled[i]?.fn();
      state.clock += 1000;
    }
  });

  it("logs a crash that arrives while a reload is pending", () => {
    const { crash, log } = setup();
    crash();
    crash();
    expect(log).toHaveBeenCalledWith(expect.stringContaining("already reloading"));
  });
});
