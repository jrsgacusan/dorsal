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
  options: { destroyed?: boolean; key?: PanelResult; geometry?: DisplayGeometry } = {},
) {
  const source: { geometry: DisplayGeometry; anchor: Anchor; error?: Error } = {
    geometry: options.geometry ?? ultrawide,
    anchor: "menu-bar",
  };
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
  const placement = vi.fn<PlacementSource>(() => {
    if (source.error) throw source.error;
    return { geometry: source.geometry, anchor: source.anchor };
  });
  const log = vi.fn((_message: string) => undefined);
  const controller = createOverlayController(win, { placement, makeKey, log, onExpanded });
  return { controller, win, makeKey, calls, handle, source, placement, log, onExpanded };
}

describe("createOverlayController", () => {
  it("clamps width and height", () => {
    const { controller, win } = setup();
    controller.setSize({ width: 10, height: 5000 });
    expect(win.setBounds).toHaveBeenCalledWith({ x: 2462, y: 0, width: 196, height: 864 });
    controller.setSize({ width: 9000, height: 1 });
    expect(win.setBounds).toHaveBeenLastCalledWith({ x: 2340, y: 0, width: 440, height: 34 });
  });

  it("setSize uses the geometry from the last relayout", () => {
    const { controller, placement } = setup();
    controller.setSize({ width: 300, height: 100 });
    controller.setSize({ width: 320, height: 120 });
    expect(placement).toHaveBeenCalledTimes(1);
  });

  it("relayout survives a placement source that throws", () => {
    const { controller, win, source, log } = setup();
    const before = controller.layout();
    source.error = new Error("no displays");
    expect(() => controller.relayout()).not.toThrow();
    expect(win.setBounds).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith("overlay relayout failed: no displays");
    expect(controller.layout()).toEqual(before);
  });

  it("a collapsed notch window keeps the notch's width and the chin's height", () => {
    const { controller, win } = setup({
      geometry: { ...builtIn, notch: { left: 663, right: 848, height: 32 } },
    });
    controller.setSize({ width: 185, height: 58 });
    expect(win.setBounds).toHaveBeenLastCalledWith({ x: 663, y: 0, width: 185, height: 58 });
    controller.setSize({ width: 100, height: 20 });
    expect(win.setBounds).toHaveBeenLastCalledWith({ x: 663, y: 0, width: 185, height: 58 });
  });

  it("a tab still floors at 34", () => {
    const { controller, win } = setup();
    controller.setSize({ width: 196, height: 20 });
    expect(win.setBounds).toHaveBeenLastCalledWith(expect.objectContaining({ height: 34 }));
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

  it("relayout moves to the corner and emits the new layout", () => {
    const { controller, win, source } = setup();
    const emitted = vi.fn();
    controller.events.on("layout", emitted);
    controller.setSize({ width: 416, height: 300 });
    source.geometry = builtIn;
    source.anchor = "corner";
    controller.relayout();
    expect(win.setBounds).toHaveBeenLastCalledWith({ x: 1096, y: 38, width: 416, height: 300 });
    expect(emitted).toHaveBeenCalledTimes(1);
    expect(emitted).toHaveBeenCalledWith(expect.objectContaining({ shape: "capsule" }));
    expect(controller.layout().shape).toBe("capsule");
  });

  it("relayout with an unchanged layout re-applies bounds but emits nothing", () => {
    const { controller, win } = setup();
    const emitted = vi.fn();
    controller.events.on("layout", emitted);
    controller.relayout();
    expect(win.setBounds).toHaveBeenCalledTimes(1);
    expect(emitted).not.toHaveBeenCalled();
  });

  it("relayout after the display changes re-applies the last size on the new display", () => {
    const { controller, win, source } = setup();
    controller.setSize({ width: 300, height: 100 });
    source.geometry = { ...builtIn, bounds: { x: -1512, y: -982, width: 1512, height: 982 } };
    controller.relayout();
    expect(win.setBounds).toHaveBeenLastCalledWith({ x: -906, y: -982, width: 300, height: 100 });
  });

  it("relayout does nothing after the window is destroyed", () => {
    const { controller, win } = setup({ destroyed: true });
    controller.relayout();
    expect(win.setBounds).not.toHaveBeenCalled();
  });
});
