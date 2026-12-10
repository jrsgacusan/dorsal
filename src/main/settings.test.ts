import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_APPEARANCE } from "../shared/theme";
import type { Appearance } from "../shared/theme";
import {
  createAppearanceSettings,
  createMemoryStore,
  createMenuSettings,
  createPlacementSettings,
  createShortcutSettings,
  DEFAULT_PLACEMENT,
  DEFAULT_SHORTCUT,
  openSettingsStore,
} from "./settings";
import type { Placement, Settings, StoreLike } from "./settings";

const storeState = vi.hoisted(() => ({ failToOpen: false }));

vi.mock("electron-store", () => ({
  default: class {
    constructor() {
      if (storeState.failToOpen) throw new Error("corrupt store");
    }
  },
}));

function fakeStore(initial: Partial<Settings> = {}) {
  const values: Settings = {
    placement: DEFAULT_PLACEMENT,
    shortcut: DEFAULT_SHORTCUT,
    seen: { since: null, turns: {} },
    menuAnswers: false,
    appearance: DEFAULT_APPEARANCE,
    ...initial,
  };
  const listeners = new Map<keyof Settings, Set<(value?: never) => void>>();
  const store: StoreLike = {
    get: (key) => values[key],
    set: (key, next) => {
      values[key] = next;
      for (const listener of listeners.get(key) ?? []) listener(next as never);
    },
    onDidChange: (key, callback) => {
      const set = listeners.get(key) ?? new Set();
      listeners.set(key, set);
      const listener = callback as (value?: never) => void;
      set.add(listener);
      return () => {
        set.delete(listener);
      };
    },
  };
  return {
    store,
    emit: (key: keyof Settings) => {
      for (const listener of listeners.get(key) ?? []) listener(undefined);
    },
  };
}

describe("createMenuSettings", () => {
  it("menuAnswers defaults to off", () => {
    expect(createMenuSettings(createMemoryStore()).get()).toBe(false);
  });

  it("menuAnswers set and onChange", () => {
    const settings = createMenuSettings(createMemoryStore());
    const seen: boolean[] = [];
    settings.onChange((value) => seen.push(value));
    settings.set(true);
    expect(settings.get()).toBe(true);
    expect(seen).toEqual([true]);
  });
});

describe("createAppearanceSettings", () => {
  const graphite: Appearance = { ...DEFAULT_APPEARANCE, preset: "graphite", mode: "light" };

  it("appearance defaults to midnight dark", () => {
    expect(createAppearanceSettings(createMemoryStore()).get()).toEqual({
      mode: "dark",
      preset: "midnight",
      accent: "theme",
      custom: null,
    });
  });

  it("appearance set and get round-trip", () => {
    const settings = createAppearanceSettings(createMemoryStore());
    settings.set(graphite);
    expect(settings.get()).toEqual(graphite);
  });

  it("the store schema rejects a bad appearance", () => {
    const { store } = fakeStore({ appearance: { mode: "sepia" } as unknown as Appearance });
    expect(createAppearanceSettings(store).get()).toEqual(DEFAULT_APPEARANCE);
  });

  it("the store schema rejects a custom colour that is not hex", () => {
    const colors = { ...DEFAULT_APPEARANCE, custom: { name: "x", colors: { bg: "#12" } } };
    const { store } = fakeStore({ appearance: colors as unknown as Appearance });
    expect(createAppearanceSettings(store).get()).toEqual(DEFAULT_APPEARANCE);
  });

  it("onChange reports appearance changes", () => {
    const settings = createAppearanceSettings(createMemoryStore());
    const seen: Appearance[] = [];
    const stop = settings.onChange((value) => seen.push(value));
    settings.set(graphite);
    stop();
    settings.set(DEFAULT_APPEARANCE);
    expect(seen).toEqual([graphite]);
  });

  it("onChange falls back to the default when the key is cleared", () => {
    const { store, emit } = fakeStore({ appearance: graphite });
    const seen: Appearance[] = [];
    createAppearanceSettings(store).onChange((value) => seen.push(value));
    emit("appearance");
    expect(seen).toEqual([DEFAULT_APPEARANCE]);
  });
});

describe("createShortcutSettings", () => {
  it("get returns the stored shortcut", () => {
    const { store } = fakeStore({ shortcut: "Alt+Shift+Command+O" });
    expect(createShortcutSettings(store).get()).toBe("Alt+Shift+Command+O");
  });

  it("set stores the value and reports it to listeners", () => {
    const { store } = fakeStore();
    const settings = createShortcutSettings(store);
    const seen: string[] = [];
    settings.onChange((value) => seen.push(value));
    settings.set("Alt+Shift+Command+J");
    expect(settings.get()).toBe("Alt+Shift+Command+J");
    expect(seen).toEqual(["Alt+Shift+Command+J"]);
  });

  it("onChange reports the default when the key is cleared", () => {
    const { store, emit } = fakeStore({ shortcut: "Alt+Shift+Command+O" });
    const seen: string[] = [];
    createShortcutSettings(store).onChange((value) => seen.push(value));
    emit("shortcut");
    expect(seen).toEqual([DEFAULT_SHORTCUT]);
  });

  it("does not hear placement changes", () => {
    const { store } = fakeStore();
    const seen: string[] = [];
    createShortcutSettings(store).onChange((value) => seen.push(value));
    createPlacementSettings(store).set({ anchor: "corner", displayId: null, displayLabel: null });
    expect(seen).toEqual([]);
  });
});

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
    emit("placement");
    expect(listener).toHaveBeenCalledWith(DEFAULT_PLACEMENT);
  });
});

describe("createMemoryStore", () => {
  it("memory store starts with an empty seen record", () => {
    expect(createMemoryStore().get("seen")).toEqual({ since: null, turns: {} });
  });
});

describe("openSettingsStore", () => {
  afterEach(() => {
    storeState.failToOpen = false;
    vi.restoreAllMocks();
  });

  it("falls back to an in-memory store when the store cannot open", () => {
    storeState.failToOpen = true;
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const store = openSettingsStore();
    expect(errorSpy).toHaveBeenCalledWith(
      "settings could not be opened, using defaults for this session",
      expect.any(Error),
    );
    const settings = createShortcutSettings(store);
    expect(settings.get()).toBe(DEFAULT_SHORTCUT);
    expect(createPlacementSettings(store).get()).toEqual(DEFAULT_PLACEMENT);
    const seen: string[] = [];
    const unsubscribe = settings.onChange((value) => seen.push(value));
    settings.set("Alt+Shift+Command+J");
    expect(settings.get()).toBe("Alt+Shift+Command+J");
    expect(seen).toEqual(["Alt+Shift+Command+J"]);
    unsubscribe();
    settings.set("Alt+Shift+Command+O");
    expect(seen).toEqual(["Alt+Shift+Command+J"]);
  });
});
