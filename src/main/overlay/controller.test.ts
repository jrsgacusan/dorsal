import { describe, expect, it, vi } from "vitest";
import type { PanelResult } from "../panel";
import type { Anchor } from "../../shared/layout";
import { createOverlayController } from "./controller";
import type { PlacementSource } from "./controller";
import type { DisplayGeometry } from "./placement";

const ultrawide: DisplayGeometry = {
  id: 1,
  label: "LG",
  bounds: { x: 0, y: 0, width: 5120, height: 1440 },
  workArea: { x: 0, y: 25, width: 5120, height: 1415 },
  notch: null,
};

const builtIn: DisplayGeometry = {
  id: 2,
  label: "Built-in",
  bounds: { x: 0, y: 0, width: 1512, height: 982 },
  workArea: { x: 0, y: 38, width: 1512, height: 944 },
  notch: null,
};

function setup(
  options: {
    destroyed?: boolean;
    key?: PanelResult;
    resign?: PanelResult;
    geometry?: DisplayGeometry;
    visible?: boolean;
  } = {},
) {
  const source: { geometry: DisplayGeometry; anchor: Anchor; error?: Error } = {
    geometry: options.geometry ?? ultrawide,
    anchor: "menu-bar",
  };
  const onExpanded = vi.fn();
  const calls: string[] = [];
  const handle = Buffer.alloc(8);
  const state = { visible: options.visible ?? true };
  const win = {
    setBounds: vi.fn((rect: unknown) => calls.push(`setBounds:${JSON.stringify(rect)}`)),
    setFocusable: vi.fn((focusable: boolean) => calls.push(`setFocusable:${focusable}`)),
    getNativeWindowHandle: vi.fn(() => handle),
    isDestroyed: vi.fn(() => options.destroyed ?? false),
    isVisible: vi.fn(() => state.visible),
    setIgnoreMouseEvents: vi.fn(),
  };
  const timers: { fn: () => void; ms: number; cancelled: boolean }[] = [];
  const schedule = vi.fn((fn: () => void, ms: number) => {
    const timer = { fn, ms, cancelled: false };
    timers.push(timer);
    return {
      cancel: () => {
        timer.cancelled = true;
      },
    };
  });
  const makeKey = vi.fn((_handle: Buffer): PanelResult => {
    calls.push("makeKey");
    return options.key ?? { ok: true };
  });
  const resignKey = vi.fn((_handle: Buffer): PanelResult => {
    calls.push("resignKey");
    return options.resign ?? { ok: true };
  });
  const placement = vi.fn<PlacementSource>(() => {
    if (source.error) throw source.error;
    return { geometry: source.geometry, anchor: source.anchor };
  });
  const log = vi.fn((_message: string) => undefined);
  const controller = createOverlayController(win, {
    placement,
    makeKey,
    resignKey,
    log,
    onExpanded,
    schedule,
  });
  return {
    controller,
    win,
    makeKey,
    resignKey,
    calls,
    handle,
    source,
    placement,
    log,
    onExpanded,
    timers,
    state,
  };
}

function primed(options: Parameters<typeof setup>[0] = {}) {
  const made = setup(options);
  made.controller.relayout();
  made.win.setBounds.mockClear();
  made.calls.length = 0;
  return made;
}

describe("createOverlayController", () => {
  it("relayout survives a placement source that throws", () => {
    const { controller, win, source, log } = setup();
    const before = controller.layout();
    source.error = new Error("no displays");
    expect(() => controller.relayout()).not.toThrow();
    expect(win.setBounds).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith("overlay relayout failed: no displays");
    expect(controller.layout()).toEqual(before);
  });

  it("expanding makes the panel focusable then key", () => {
    const { controller, calls, makeKey, handle } = setup();
    controller.setExpanded(true);
    expect(calls).toEqual(["setFocusable:true", "makeKey"]);
    expect(makeKey).toHaveBeenCalledWith(handle);
  });

  it("reports the expanded state the list shows", () => {
    const ok = setup();
    ok.controller.setExpanded(true);
    expect(ok.onExpanded).toHaveBeenLastCalledWith(true);
    ok.controller.setExpanded(false);
    expect(ok.onExpanded).toHaveBeenLastCalledWith(false);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const failed = setup({ key: { ok: false, reason: "no window" } });
    failed.controller.setExpanded(true);
    expect(failed.onExpanded).toHaveBeenCalledTimes(1);
    expect(failed.onExpanded).toHaveBeenCalledWith(true);
    error.mockRestore();
  });

  it("does not report when the window is destroyed", () => {
    const { controller, onExpanded } = setup({ destroyed: true });
    controller.setExpanded(true);
    expect(onExpanded).not.toHaveBeenCalled();
  });

  it("collapsing gives the keyboard back without ordering the window out", () => {
    const { controller, calls } = setup();
    controller.setExpanded(false);
    expect(calls).toEqual(["setFocusable:false", "resignKey"]);
  });

  it("logs when makeKey fails", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { controller } = setup({ key: { ok: false, reason: "no window" } });
    controller.setExpanded(true);
    expect(error).toHaveBeenCalledWith(expect.stringContaining("no window"));
    error.mockRestore();
  });

  it("a failed makeKey makes the window non-focusable again", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { controller, calls } = setup({ key: { ok: false, reason: "no window" } });
    controller.setExpanded(true);
    expect(calls).toEqual(["setFocusable:true", "makeKey", "setFocusable:false"]);
    error.mockRestore();
  });

  it("a failed takeKeyboard while expanded keeps the panel focusable", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { controller, calls, makeKey } = setup();
    controller.setExpanded(true);
    calls.length = 0;
    makeKey.mockImplementationOnce(() => {
      calls.push("makeKey");
      return { ok: false, reason: "no window" };
    });
    controller.takeKeyboard();
    expect(calls).toEqual(["setFocusable:true", "makeKey"]);
    error.mockRestore();
  });

  it("takeKeyboard makes the panel focusable then key", () => {
    const { controller, calls, makeKey, handle } = setup();
    controller.takeKeyboard();
    expect(calls).toEqual(["setFocusable:true", "makeKey"]);
    expect(makeKey).toHaveBeenCalledWith(handle);
  });

  it("releaseKeyboard while collapsed resigns and drops focusable", () => {
    const { controller, calls, resignKey, handle } = setup();
    controller.takeKeyboard();
    calls.length = 0;
    controller.releaseKeyboard();
    expect(calls).toEqual(["resignKey", "setFocusable:false"]);
    expect(resignKey).toHaveBeenCalledWith(handle);
  });

  it("releaseKeyboard while expanded keeps focusable", () => {
    const { controller, calls } = setup();
    controller.setExpanded(true);
    calls.length = 0;
    controller.releaseKeyboard();
    expect(calls).toEqual(["resignKey"]);
  });

  it("a failed resignKey is logged", () => {
    const { controller, log } = setup({ resign: { ok: false, reason: "no window" } });
    controller.releaseKeyboard();
    expect(log).toHaveBeenCalledWith("overlay could not give the keyboard back: no window");
  });

  it("take and release do nothing after the window is destroyed", () => {
    const { controller, win, makeKey, resignKey } = setup({ destroyed: true });
    controller.takeKeyboard();
    controller.releaseKeyboard();
    expect(win.setFocusable).not.toHaveBeenCalled();
    expect(makeKey).not.toHaveBeenCalled();
    expect(resignKey).not.toHaveBeenCalled();
  });

  it("does nothing after the window is destroyed", () => {
    const { controller, win, makeKey, resignKey } = setup({ destroyed: true });
    controller.setExpanded(true);
    controller.setExpanded(false);
    controller.setInteractive(true);
    controller.relayout();
    controller.relocated(1);
    expect(win.setBounds).not.toHaveBeenCalled();
    expect(win.setIgnoreMouseEvents).not.toHaveBeenCalled();
    expect(win.setFocusable).not.toHaveBeenCalled();
    expect(resignKey).not.toHaveBeenCalled();
    expect(makeKey).not.toHaveBeenCalled();
  });

  it("setInteractive toggles ignoring mouse events, forwarding moves, only on change", () => {
    const { controller, win } = setup();
    controller.setInteractive(true);
    expect(win.setIgnoreMouseEvents).toHaveBeenLastCalledWith(false, { forward: true });
    controller.setInteractive(true);
    expect(win.setIgnoreMouseEvents).toHaveBeenCalledTimes(1);
    controller.setInteractive(false);
    expect(win.setIgnoreMouseEvents).toHaveBeenLastCalledWith(true, { forward: true });
    expect(win.setIgnoreMouseEvents).toHaveBeenCalledTimes(2);
  });

  it("setInteractive(false) at the start changes nothing", () => {
    const { controller, win } = setup();
    controller.setInteractive(false);
    expect(win.setIgnoreMouseEvents).not.toHaveBeenCalled();
  });

  it("relayout with unchanged bounds and layout does nothing", () => {
    const { controller, win } = setup({ visible: false });
    controller.relayout();
    win.setBounds.mockClear();
    const emitted = vi.fn();
    controller.events.on("layout", emitted);
    controller.events.on("relocate", emitted);
    controller.relayout();
    expect(win.setBounds).not.toHaveBeenCalled();
    expect(emitted).not.toHaveBeenCalled();
  });

  it("relayout while visible asks the renderer to fade, then moves on relocated(seq)", () => {
    const { controller, win, source } = primed();
    const relocate = vi.fn();
    const layout = vi.fn();
    controller.events.on("relocate", relocate);
    controller.events.on("layout", layout);
    source.geometry = builtIn;
    source.anchor = "corner";
    controller.relayout();
    expect(relocate).toHaveBeenCalledWith(1);
    expect(win.setBounds).not.toHaveBeenCalled();
    expect(layout).not.toHaveBeenCalled();
    controller.relocated(1);
    expect(win.setBounds).toHaveBeenCalledWith({ x: 1032, y: 38, width: 480, height: 944 });
    expect(layout).toHaveBeenCalledWith(expect.objectContaining({ shape: "capsule" }));
    expect(controller.layout().shape).toBe("capsule");
  });

  it("a stale relocated seq is ignored", () => {
    const { controller, win, source } = primed();
    source.anchor = "corner";
    controller.relayout();
    controller.relocated(0);
    controller.relocated(7);
    expect(win.setBounds).not.toHaveBeenCalled();
    controller.relocated(1);
    expect(win.setBounds).toHaveBeenCalledTimes(1);
    controller.relocated(1);
    expect(win.setBounds).toHaveBeenCalledTimes(1);
  });

  it("a second relayout before the answer moves only once, to the newest place", () => {
    const { controller, win, source } = primed();
    const relocate = vi.fn();
    controller.events.on("relocate", relocate);
    source.geometry = builtIn;
    source.anchor = "corner";
    controller.relayout();
    source.geometry = ultrawide;
    source.anchor = "menu-bar";
    controller.relayout();
    expect(relocate).toHaveBeenCalledTimes(1);
    controller.relocated(1);
    expect(win.setBounds).toHaveBeenCalledTimes(1);
    expect(win.setBounds).toHaveBeenCalledWith({ x: 2320, y: 0, width: 480, height: 864 });
  });

  it("relayout falls back to moving when the renderer never answers", () => {
    const { controller, win, source, timers, log } = primed();
    source.anchor = "corner";
    controller.relayout();
    expect(timers).toHaveLength(1);
    timers[0]?.fn();
    expect(win.setBounds).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("not answered"));
    controller.relocated(1);
    expect(win.setBounds).toHaveBeenCalledTimes(1);
  });

  it("falls back after the relocation fade plus a margin", () => {
    const { controller, source, timers } = primed();
    source.anchor = "corner";
    controller.relayout();
    expect(timers[0]?.ms).toBe(580);
  });

  it("the first relayout moves at once even while visible", () => {
    const { controller, win, source } = setup();
    const relocate = vi.fn();
    const layout = vi.fn();
    controller.events.on("relocate", relocate);
    controller.events.on("layout", layout);
    source.anchor = "corner";
    controller.relayout();
    expect(win.setBounds).toHaveBeenCalledTimes(1);
    expect(layout).toHaveBeenCalledTimes(1);
    expect(relocate).not.toHaveBeenCalled();
  });

  it("a pending relocation that turns hidden moves at once and ignores the late answer", () => {
    const { controller, win, source, state, timers } = primed();
    const relocate = vi.fn();
    controller.events.on("relocate", relocate);
    source.anchor = "corner";
    controller.relayout();
    expect(relocate).toHaveBeenCalledWith(1);
    expect(win.setBounds).not.toHaveBeenCalled();
    state.visible = false;
    source.geometry = builtIn;
    controller.relayout();
    expect(win.setBounds).toHaveBeenCalledTimes(1);
    expect(win.setBounds).toHaveBeenLastCalledWith({ x: 1032, y: 38, width: 480, height: 944 });
    expect(timers[0]?.cancelled).toBe(true);
    controller.relocated(1);
    expect(win.setBounds).toHaveBeenCalledTimes(1);
  });

  it("an answer cancels the fallback", () => {
    const { controller, source, timers } = primed();
    source.anchor = "corner";
    controller.relayout();
    controller.relocated(1);
    expect(timers[0]?.cancelled).toBe(true);
  });

  it("relayout while hidden moves at once", () => {
    const { controller, win, source } = setup({ visible: false });
    const relocate = vi.fn();
    const layout = vi.fn();
    controller.events.on("relocate", relocate);
    controller.events.on("layout", layout);
    source.geometry = builtIn;
    source.anchor = "corner";
    controller.relayout();
    expect(win.setBounds).toHaveBeenCalledWith({ x: 1032, y: 38, width: 480, height: 944 });
    expect(layout).toHaveBeenCalledTimes(1);
    expect(relocate).not.toHaveBeenCalled();
  });

  it("relayout does nothing after the window is destroyed", () => {
    const { controller, win } = setup({ destroyed: true });
    controller.relayout();
    expect(win.setBounds).not.toHaveBeenCalled();
  });
});
