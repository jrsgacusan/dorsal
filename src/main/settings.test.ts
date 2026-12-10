import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_APPEARANCE } from "../shared/theme";
import type { Appearance, Palette } from "../shared/theme";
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

const storeState = vi.hoisted(() => ({
  failToOpen: false,
  options: undefined as { schema?: Record<string, unknown> } | undefined,
}));

vi.mock("electron-store", () => ({
  default: class {
    constructor(options?: { schema?: Record<string, unknown> }) {
      storeState.options = options;
      if (storeState.failToOpen) throw new Error("corrupt store");
    }
  },
}));

function fakeStore(initial: Partial<Settings> = {}) {
  const values: Settings = {
    placement: DEFAULT_PLACEMENT,
    shortcut: DEFAULT_SHORTCUT,
    seen: { since: null, turns: {} },
    renames: {},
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

const FULL: Palette = {
  bg: "#101010",
  panel: "#16171b",
  text: "#f2f2f5",
  text2: "#b4b6be",
  working: "#6b97f2",
  needs: "#f5b544",
  turn: "#b4b6be",
  done: "#71747d",
  failed: "#ee7c73",
  accent: "#8fb4ff",
};

describe("createAppearanceSettings", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const graphite: Appearance = { ...DEFAULT_APPEARANCE, preset: "graphite", mode: "light" };

  it("appearance defaults to midnight dark", () => {
    expect(createAppearanceSettings(createMemoryStore()).get()).toEqual({
      mode: "dark",
      preset: "midnight",
      accent: "theme",
      custom: null,
      skim: { enabled: true, finish: "Enamel", still: false },
    });
  });

  it("adds Skim defaults to existing themes and preserves a saved finish and motion choice", () => {
    const { skim, ...legacy } = graphite;
    const { store } = fakeStore({ appearance: legacy as Appearance });
    const settings = createAppearanceSettings(store);
    expect(settings.get()).toEqual({ ...legacy, skim });
    const updated: Appearance = {
      ...graphite,
      skim: { enabled: false, finish: "Die-cut", still: true },
    };
    settings.set(updated);
    expect(settings.get()).toEqual(updated);
  });

  it("appearance set and get round-trip", () => {
    const settings = createAppearanceSettings(createMemoryStore());
    settings.set(graphite);
    expect(settings.get()).toEqual(graphite);
  });

  it("the glass preset round-trips", () => {
    const settings = createAppearanceSettings(createMemoryStore());
    const glass: Appearance = { ...DEFAULT_APPEARANCE, preset: "glass" };
    settings.set(glass);
    expect(settings.get()).toEqual(glass);
  });

  it("the store schema rejects a bad appearance", () => {
    const { store } = fakeStore({ appearance: { mode: "sepia" } as unknown as Appearance });
    expect(createAppearanceSettings(store).get()).toEqual(DEFAULT_APPEARANCE);
  });

  it("the store schema rejects a custom colour that is not hex", () => {
    const stored = { ...DEFAULT_APPEARANCE, custom: { name: "x", colors: { ...FULL, bg: "#12" } } };
    const { store } = fakeStore({ appearance: stored as unknown as Appearance });
    expect(createAppearanceSettings(store).get()).toEqual(DEFAULT_APPEARANCE);
  });

  it("a valid custom theme survives get", () => {
    const stored: Appearance = {
      ...DEFAULT_APPEARANCE,
      preset: "custom",
      custom: { name: "Mine", colors: FULL },
    };
    const { store } = fakeStore({ appearance: stored });
    expect(createAppearanceSettings(store).get()).toEqual(stored);
  });

  it("an unknown preset id is rejected", () => {
    const { store } = fakeStore({ appearance: { ...DEFAULT_APPEARANCE, preset: "gone" } });
    expect(createAppearanceSettings(store).get()).toEqual(DEFAULT_APPEARANCE);
  });

  it("an unknown accent id is rejected", () => {
    const { store } = fakeStore({ appearance: { ...DEFAULT_APPEARANCE, accent: "nope" } });
    expect(createAppearanceSettings(store).get()).toEqual(DEFAULT_APPEARANCE);
  });

  it("custom preset without a custom theme is rejected", () => {
    const { store } = fakeStore({
      appearance: { ...DEFAULT_APPEARANCE, preset: "custom", custom: null },
    });
    expect(createAppearanceSettings(store).get()).toEqual(DEFAULT_APPEARANCE);
  });

  it("an invalid stored appearance logs a warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { store } = fakeStore({ appearance: { mode: "sepia" } as unknown as Appearance });
    createAppearanceSettings(store).get();
    expect(warn).toHaveBeenCalledWith(
      "stored appearance is invalid, using defaults",
      expect.anything(),
    );
  });

  it("a missing stored appearance does not warn", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { store, emit } = fakeStore();
    createAppearanceSettings(store).onChange(() => undefined);
    emit("appearance");
    expect(warn).not.toHaveBeenCalled();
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
  it("the store schema for appearance is a plain object with the default", () => {
    openSettingsStore();
    expect(storeState.options?.schema?.appearance).toEqual({
      type: "object",
      default: DEFAULT_APPEARANCE,
    });
  });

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
