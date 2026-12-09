import { afterEach, describe, expect, it, vi } from "vitest";
import { createShortcutSettings, type StoreLike } from "./settings";
import { createShortcut } from "./shortcut";

vi.mock("electron-store", () => ({ default: class {} }));

function setup(initial: string, taken: string[] = [], throwing: string[] = []) {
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
  const registered = new Map<string, () => void>();
  const blocked = new Set(taken);
  const exploding = new Set(throwing);
  const globalShortcut = {
    register: vi.fn((accelerator: string, callback: () => void) => {
      if (exploding.has(accelerator)) throw new Error("register exploded");
      if (blocked.has(accelerator)) return false;
      registered.set(accelerator, callback);
      return true;
    }),
    unregister: vi.fn((accelerator: string) => {
      registered.delete(accelerator);
    }),
  };
  const settings = createShortcutSettings(store);
  const onPress = vi.fn();
  const onActiveChange = vi.fn();
  const shortcut = createShortcut({ globalShortcut, settings, onPress, onActiveChange });
  return { shortcut, settings, registered, globalShortcut, onPress, onActiveChange, blocked };
}

describe("createShortcut", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("registers the stored shortcut and calls onPress when pressed", () => {
    const { shortcut, registered, onPress } = setup("Alt+Shift+Command+D");
    expect(shortcut.active()).toBe("Alt+Shift+Command+D");
    registered.get("Alt+Shift+Command+D")?.();
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("switches to the new shortcut and the old one stops working", () => {
    const { shortcut, settings, registered, onPress, onActiveChange } =
      setup("Alt+Shift+Command+D");
    settings.set("Alt+Shift+Command+O");
    expect(shortcut.active()).toBe("Alt+Shift+Command+O");
    expect(registered.has("Alt+Shift+Command+D")).toBe(false);
    registered.get("Alt+Shift+Command+O")?.();
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onActiveChange).toHaveBeenLastCalledWith("Alt+Shift+Command+O");
  });

  it("keeps the old shortcut when the new one is taken", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { shortcut, settings, registered, onActiveChange } = setup("Alt+Shift+Command+D", [
      "Alt+Shift+Command+O",
    ]);
    settings.set("Alt+Shift+Command+O");
    expect(shortcut.active()).toBe("Alt+Shift+Command+D");
    expect(registered.has("Alt+Shift+Command+D")).toBe(true);
    expect(errorSpy).toHaveBeenCalled();
    expect(onActiveChange).toHaveBeenLastCalledWith("Alt+Shift+Command+D");
  });

  it("changing to the same shortcut does nothing", () => {
    const { settings, globalShortcut, onActiveChange } = setup("Alt+Shift+Command+D");
    settings.set("Alt+Shift+Command+D");
    expect(globalShortcut.register).toHaveBeenCalledTimes(1);
    expect(onActiveChange).not.toHaveBeenCalled();
  });

  it("dispose unregisters", () => {
    const { shortcut, settings, registered, globalShortcut } = setup("Alt+Shift+Command+D");
    shortcut.dispose();
    expect(registered.size).toBe(0);
    expect(shortcut.active()).toBeNull();
    settings.set("Alt+Shift+Command+O");
    expect(globalShortcut.register).toHaveBeenCalledTimes(1);
  });

  it("starts with no active shortcut when the stored one is taken", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { shortcut } = setup("Alt+Shift+Command+D", ["Alt+Shift+Command+D"]);
    expect(shortcut.active()).toBeNull();
    expect(errorSpy).toHaveBeenCalled();
  });

  it("falls back to the default when the stored shortcut is taken at startup", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { shortcut, registered } = setup("Alt+Shift+Command+O", ["Alt+Shift+Command+O"]);
    expect(shortcut.active()).toBe("Alt+Shift+Command+D");
    expect(registered.has("Alt+Shift+Command+D")).toBe(true);
    expect(shortcut.failed()).toBe("Alt+Shift+Command+O");
  });

  it("treats an unknown stored shortcut as the default", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { shortcut, globalShortcut } = setup("Alt+X");
    expect(shortcut.active()).toBe("Alt+Shift+Command+D");
    expect(globalShortcut.register).toHaveBeenCalledWith(
      "Alt+Shift+Command+D",
      expect.any(Function),
    );
    expect(errorSpy).toHaveBeenCalledWith(
      "shortcut Alt+X is not a known choice, using Alt+Shift+Command+D",
    );
  });

  it("a throwing register counts as a failed registration", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { shortcut, settings } = setup("Alt+Shift+Command+D", [], ["Alt+Shift+Command+O"]);
    settings.set("Alt+Shift+Command+O");
    expect(shortcut.active()).toBe("Alt+Shift+Command+D");
    expect(shortcut.failed()).toBe("Alt+Shift+Command+O");
    expect(errorSpy).toHaveBeenCalledWith(
      "shortcut Alt+Shift+Command+O could not be registered",
      expect.any(Error),
    );
  });

  it("starts with no shortcut when the default throws", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { shortcut } = setup("Alt+Shift+Command+D", [], ["Alt+Shift+Command+D"]);
    expect(shortcut.active()).toBeNull();
    expect(shortcut.failed()).toBe("Alt+Shift+Command+D");
  });

  it("writes the active shortcut back after a failed switch", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { shortcut, settings, globalShortcut } = setup("Alt+Shift+Command+D", [
      "Alt+Shift+Command+O",
    ]);
    settings.set("Alt+Shift+Command+O");
    expect(settings.get()).toBe("Alt+Shift+Command+D");
    expect(shortcut.active()).toBe("Alt+Shift+Command+D");
    expect(globalShortcut.register).toHaveBeenCalledTimes(3);
  });

  it("reports the shortcut that failed", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { shortcut, settings } = setup("Alt+Shift+Command+D", ["Alt+Shift+Command+O"]);
    expect(shortcut.failed()).toBeNull();
    settings.set("Alt+Shift+Command+O");
    expect(shortcut.failed()).toBe("Alt+Shift+Command+O");
  });

  it("a later successful switch clears the failure", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { shortcut, settings, blocked } = setup("Alt+Shift+Command+D", ["Alt+Shift+Command+O"]);
    settings.set("Alt+Shift+Command+O");
    blocked.delete("Alt+Shift+Command+O");
    settings.set("Alt+Shift+Command+O");
    expect(shortcut.active()).toBe("Alt+Shift+Command+O");
    expect(shortcut.failed()).toBeNull();
  });
});
