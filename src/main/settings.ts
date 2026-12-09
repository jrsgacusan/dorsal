import Store from "electron-store";

export const DEFAULT_SHORTCUT = "Alt+Shift+Command+D";

export type StoreLike = {
  get(key: "shortcut"): string;
  set(key: "shortcut", value: string): void;
  onDidChange(key: "shortcut", callback: (value?: string) => void): () => void;
};

export function createShortcutSettings(store: StoreLike) {
  return {
    get: () => store.get("shortcut"),
    set: (value: string) => store.set("shortcut", value),
    onChange: (listener: (value: string) => void) =>
      store.onDidChange("shortcut", (value) => listener(value ?? DEFAULT_SHORTCUT)),
  };
}

function createMemoryStore(): StoreLike {
  const values = new Map<string, string>([["shortcut", DEFAULT_SHORTCUT]]);
  const listeners = new Set<(value?: string) => void>();
  return {
    get: (key) => values.get(key) ?? DEFAULT_SHORTCUT,
    set: (key, value) => {
      values.set(key, value);
      for (const listener of listeners) listener(value);
    },
    onDidChange: (_key, callback) => {
      listeners.add(callback);
      return () => {
        listeners.delete(callback);
      };
    },
  };
}

export function openSettingsStore(): StoreLike {
  try {
    return new Store<{ shortcut: string }>({
      schema: { shortcut: { type: "string", default: DEFAULT_SHORTCUT } },
      watch: true,
      clearInvalidConfig: true,
    });
  } catch (error) {
    console.error("settings could not be opened, using defaults for this session", error);
    return createMemoryStore();
  }
}
