import { describe, expect, it, vi } from "vitest";
import type { PanelResult } from "../panel";
import { createOverlayController } from "./controller";

const bounds = { x: 0, y: 0, width: 5120, height: 1440 };

function setup(options: { destroyed?: boolean; key?: PanelResult } = {}) {
  const onExpanded = vi.fn();
  const calls: string[] = [];
  const handle = Buffer.alloc(8);
  const win = {
    setBounds: vi.fn((rect: unknown) => calls.push(`setBounds:${JSON.stringify(rect)}`)),
    setFocusable: vi.fn((focusable: boolean) => calls.push(`setFocusable:${focusable}`)),
    blur: vi.fn(() => calls.push("blur")),
    getNativeWindowHandle: vi.fn(() => handle),
    isDestroyed: vi.fn(() => options.destroyed ?? false),
  };
  const makeKey = vi.fn((_handle: Buffer): PanelResult => {
    calls.push("makeKey");
    return options.key ?? { ok: true };
  });
  const controller = createOverlayController(win, {
    display: () => ({ bounds }),
    makeKey,
    onExpanded,
  });
  return { controller, win, makeKey, calls, handle, onExpanded };
}

describe("createOverlayController", () => {
  it("clamps width and height", () => {
    const { controller, win } = setup();
    controller.setSize({ width: 10, height: 5000 });
    expect(win.setBounds).toHaveBeenCalledWith({ x: 2462, y: 0, width: 196, height: 864 });
    controller.setSize({ width: 9000, height: 1 });
    expect(win.setBounds).toHaveBeenLastCalledWith({ x: 2340, y: 0, width: 440, height: 34 });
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

  it("collapsing gives the keyboard back", () => {
    const { controller, calls } = setup();
    controller.setExpanded(false);
    expect(calls).toEqual(["setFocusable:false", "blur"]);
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

  it("does nothing after the window is destroyed", () => {
    const { controller, win, makeKey } = setup({ destroyed: true });
    controller.setSize({ width: 300, height: 100 });
    controller.setExpanded(true);
    controller.setExpanded(false);
    expect(win.setBounds).not.toHaveBeenCalled();
    expect(win.setFocusable).not.toHaveBeenCalled();
    expect(win.blur).not.toHaveBeenCalled();
    expect(makeKey).not.toHaveBeenCalled();
  });
});
