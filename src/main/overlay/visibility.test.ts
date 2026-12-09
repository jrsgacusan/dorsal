import { afterEach, describe, expect, it, vi } from "vitest";
import { createVisibility, type VisibilityState } from "./visibility";

function setup() {
  let onShow: () => void = () => undefined;
  const win = {
    showInactive: vi.fn(),
    hide: vi.fn(),
    destroyed: false,
    isDestroyed() {
      return win.destroyed;
    },
    on(_event: "show", listener: () => void) {
      onShow = listener;
      return win;
    },
  };
  const timers: Array<{ fn: () => void; ms: number; cancelled: boolean }> = [];
  const visibility = createVisibility(win, {
    fallbackMs: 640,
    schedule: (fn, ms) => {
      const timer = { fn, ms, cancelled: false };
      timers.push(timer);
      return {
        cancel: () => {
          timer.cancelled = true;
        },
      };
    },
  });
  const changes: VisibilityState[] = [];
  visibility.events.on("change", (state: VisibilityState) => changes.push(state));
  return { win, visibility, timers, changes, fireShow: () => onShow() };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createVisibility", () => {
  it("hide waits for the renderer before hiding the window", () => {
    const { win, visibility } = setup();
    visibility.hide();
    expect(win.hide).not.toHaveBeenCalled();
    visibility.settled(1);
    expect(win.hide).toHaveBeenCalledTimes(1);
  });

  it("a stale settled after a reverse does not hide", () => {
    const { win, visibility } = setup();
    visibility.hide();
    visibility.show();
    visibility.settled(1);
    expect(win.hide).not.toHaveBeenCalled();
    expect(visibility.state()).toEqual({ visible: true, seq: 2 });
  });

  it("hides after the fallback when the renderer never answers", () => {
    const { win, timers, visibility } = setup();
    visibility.hide();
    expect(timers[0]?.ms).toBe(640);
    timers[0]?.fn();
    expect(win.hide).toHaveBeenCalledTimes(1);
    visibility.settled(1);
    expect(win.hide).toHaveBeenCalledTimes(1);
  });

  it("a fallback from a reversed hide does not hide", () => {
    const { win, timers, visibility } = setup();
    visibility.hide();
    visibility.show();
    expect(timers[0]?.cancelled).toBe(true);
    timers[0]?.fn();
    expect(win.hide).not.toHaveBeenCalled();
  });

  it("settled cancels the fallback", () => {
    const { timers, visibility } = setup();
    visibility.hide();
    visibility.settled(1);
    expect(timers[0]?.cancelled).toBe(true);
  });

  it("show reveals the window without activating", () => {
    const { win, visibility } = setup();
    visibility.hide();
    visibility.show();
    expect(win.showInactive).toHaveBeenCalledTimes(1);
    expect(visibility.state().visible).toBe(true);
  });

  it("toggle flips the target and emits each change", () => {
    const { visibility, changes } = setup();
    visibility.toggle();
    visibility.toggle();
    expect(changes).toEqual([
      { visible: false, seq: 1 },
      { visible: true, seq: 2 },
    ]);
  });

  it("show and hide are no-ops when already there", () => {
    const { win, visibility, changes } = setup();
    visibility.show();
    expect(changes).toEqual([]);
    expect(win.showInactive).not.toHaveBeenCalled();
    visibility.hide();
    visibility.hide();
    expect(changes).toHaveLength(1);
  });

  it("a window shown from elsewhere marks the target visible", () => {
    const { visibility, changes, fireShow, win } = setup();
    visibility.hide();
    fireShow();
    expect(visibility.state()).toEqual({ visible: true, seq: 2 });
    expect(changes).toHaveLength(2);
    expect(win.showInactive).not.toHaveBeenCalled();
  });

  it("a show event while already visible changes nothing", () => {
    const { visibility, changes, fireShow } = setup();
    fireShow();
    expect(visibility.state()).toEqual({ visible: true, seq: 0 });
    expect(changes).toEqual([]);
  });

  it("skips window calls once the window is destroyed", () => {
    const { win, visibility } = setup();
    visibility.hide();
    win.destroyed = true;
    visibility.settled(1);
    expect(win.hide).not.toHaveBeenCalled();
    visibility.show();
    expect(win.showInactive).not.toHaveBeenCalled();
  });

  it("shows the window even when a listener throws", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { win, visibility } = setup();
    visibility.hide();
    visibility.events.on("change", () => {
      throw new Error("listener");
    });
    visibility.show();
    expect(win.showInactive).toHaveBeenCalledTimes(1);
    expect(visibility.state()).toEqual({ visible: true, seq: 2 });
  });

  it("schedules the fallback even when a listener throws", () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { timers, visibility } = setup();
    visibility.events.on("change", () => {
      throw new Error("listener");
    });
    visibility.hide();
    expect(timers).toHaveLength(1);
    expect(logged).toHaveBeenCalledWith("visibility listener failed", expect.any(Error));
  });

  it("logs when the fallback hides the window", () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { timers, visibility } = setup();
    visibility.hide();
    timers[0]?.fn();
    expect(logged).toHaveBeenCalledWith(
      "hide fallback fired for seq 1: the renderer never settled",
    );
  });

  it("a second hide-show-hide ignores both stale settles and the stale fallback", () => {
    const { win, timers, visibility } = setup();
    visibility.hide();
    visibility.show();
    visibility.hide();
    visibility.settled(1);
    visibility.settled(2);
    timers[0]?.fn();
    expect(win.hide).not.toHaveBeenCalled();
    visibility.settled(3);
    expect(win.hide).toHaveBeenCalledTimes(1);
  });

  it("a window shown from elsewhere cancels a pending fallback", () => {
    const { timers, visibility, fireShow } = setup();
    visibility.hide();
    fireShow();
    expect(timers[0]?.cancelled).toBe(true);
  });
});
