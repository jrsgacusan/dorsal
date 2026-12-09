import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import { trackDisplays } from "./displays";

describe("trackDisplays", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("one burst of display events triggers one change after 300 ms", () => {
    const screen = new EventEmitter();
    const onChange = vi.fn();
    trackDisplays(screen, onChange);
    screen.emit("display-removed");
    screen.emit("display-metrics-changed");
    screen.emit("display-metrics-changed");
    vi.advanceTimersByTime(299);
    expect(onChange).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("a later event after the burst triggers another change", () => {
    const screen = new EventEmitter();
    const onChange = vi.fn();
    trackDisplays(screen, onChange);
    screen.emit("display-added");
    vi.advanceTimersByTime(300);
    screen.emit("display-added");
    vi.advanceTimersByTime(300);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("dispose removes the listeners and cancels a pending change", () => {
    const screen = new EventEmitter();
    const onChange = vi.fn();
    const dispose = trackDisplays(screen, onChange);
    screen.emit("display-removed");
    dispose();
    vi.advanceTimersByTime(1000);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.listenerCount("display-added")).toBe(0);
    expect(screen.listenerCount("display-removed")).toBe(0);
    expect(screen.listenerCount("display-metrics-changed")).toBe(0);
  });
});
