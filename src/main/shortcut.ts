import type { createShortcutSettings } from "./settings";

export const SHORTCUT_CHOICES: readonly { accelerator: string; label: string }[] = [
  { accelerator: "Alt+Shift+Command+D", label: "⌥⇧⌘D" },
  { accelerator: "Alt+Shift+Command+O", label: "⌥⇧⌘O" },
  { accelerator: "Alt+Shift+Command+J", label: "⌥⇧⌘J" },
];

export type GlobalShortcutLike = {
  register(accelerator: string, callback: () => void): boolean;
  unregister(accelerator: string): void;
};

export type ShortcutDeps = {
  globalShortcut: GlobalShortcutLike;
  settings: ReturnType<typeof createShortcutSettings>;
  onPress: () => void;
  onActiveChange?: (accelerator: string | null) => void;
};

export function createShortcut(deps: ShortcutDeps) {
  let active: string | null = null;

  function tryRegister(accelerator: string): boolean {
    const registered = deps.globalShortcut.register(accelerator, deps.onPress);
    if (!registered) console.error(`shortcut ${accelerator} could not be registered`);
    return registered;
  }

  if (tryRegister(deps.settings.get())) active = deps.settings.get();

  const unsubscribe = deps.settings.onChange((next) => {
    if (next === active) return;
    const previous = active;
    if (previous) deps.globalShortcut.unregister(previous);
    if (tryRegister(next)) {
      active = next;
    } else if (previous) {
      active = tryRegister(previous) ? previous : null;
    }
    deps.onActiveChange?.(active);
  });

  return {
    active: () => active,
    dispose() {
      unsubscribe();
      if (active) deps.globalShortcut.unregister(active);
      active = null;
    },
  };
}
