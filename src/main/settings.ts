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

export function openSettingsStore(): StoreLike {
  return new Store<{ shortcut: string }>({
    schema: { shortcut: { type: "string", default: DEFAULT_SHORTCUT } },
    watch: true,
    clearInvalidConfig: true,
  });
}
