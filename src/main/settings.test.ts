import { describe, expect, it, vi } from "vitest";
import { createPlacementSettings, DEFAULT_PLACEMENT } from "./settings";
import type { Placement, StoreLike } from "./settings";

function fakeStore(initial: Placement = DEFAULT_PLACEMENT) {
  let value = initial;
  const listeners = new Set<(value?: Placement) => void>();
  const store: StoreLike = {
    get: () => value,
    set: (_key, next) => {
      value = next;
      for (const listener of listeners) listener(next);
    },
    onDidChange: (_key, callback) => {
      listeners.add(callback);
      return () => {
        listeners.delete(callback);
      };
    },
  };
  return { store, emit: (next?: Placement) => listeners.forEach((listener) => listener(next)) };
}

describe("createPlacementSettings", () => {
  it("returns the default placement", () => {
    const { store } = fakeStore();
    expect(createPlacementSettings(store).get()).toEqual({
      anchor: "menu-bar",
      displayId: null,
      displayLabel: null,
    });
  });

  it("set stores the placement and notifies listeners once", () => {
    const { store } = fakeStore();
    const settings = createPlacementSettings(store);
    const listener = vi.fn();
    settings.onChange(listener);
    const next: Placement = { anchor: "corner", displayId: 2, displayLabel: "Built-in" };
    settings.set(next);
    expect(settings.get()).toEqual(next);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(next);
  });

  it("onChange unsubscribe stops notifications", () => {
    const { store } = fakeStore();
    const settings = createPlacementSettings(store);
    const listener = vi.fn();
    const unsubscribe = settings.onChange(listener);
    unsubscribe();
    settings.set({ anchor: "corner", displayId: null, displayLabel: null });
    expect(listener).not.toHaveBeenCalled();
  });

  it("an undefined change value falls back to the default", () => {
    const { store, emit } = fakeStore();
    const listener = vi.fn();
    createPlacementSettings(store).onChange(listener);
    emit(undefined);
    expect(listener).toHaveBeenCalledWith(DEFAULT_PLACEMENT);
  });
});
