import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createShortcutSettings,
  DEFAULT_SHORTCUT,
  openSettingsStore,
  type StoreLike,
} from "./settings";

const storeState = vi.hoisted(() => ({ failToOpen: false }));

vi.mock("electron-store", () => ({
  default: class {
    constructor() {
      if (storeState.failToOpen) throw new Error("corrupt store");
    }
  },
}));

function fakeStore(initial: string) {
  let value = initial;
  const listeners = new Set<(value?: string) => void>();
  const store: StoreLike = {
    get: () => value,
    set: (_key, next) => {
      value = next;
      for (const listener of listeners) listener(next);
    },
    onDidChange: (_key, callback) => {
      listeners.add(callback);
      return () => listeners.delete(callback);
    },
  };
  return { store, emit: (next?: string) => listeners.forEach((listener) => listener(next)) };
}

describe("createShortcutSettings", () => {
  it("get returns the stored shortcut", () => {
    const { store } = fakeStore("Alt+Shift+Command+O");
    expect(createShortcutSettings(store).get()).toBe("Alt+Shift+Command+O");
  });

  it("set stores the value and reports it to listeners", () => {
    const { store } = fakeStore(DEFAULT_SHORTCUT);
    const settings = createShortcutSettings(store);
    const seen: string[] = [];
    settings.onChange((value) => seen.push(value));
    settings.set("Alt+Shift+Command+J");
    expect(settings.get()).toBe("Alt+Shift+Command+J");
    expect(seen).toEqual(["Alt+Shift+Command+J"]);
  });

  it("onChange reports the default when the key is cleared", () => {
    const { store, emit } = fakeStore("Alt+Shift+Command+O");
    const seen: string[] = [];
    createShortcutSettings(store).onChange((value) => seen.push(value));
    emit(undefined);
    expect(seen).toEqual([DEFAULT_SHORTCUT]);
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
