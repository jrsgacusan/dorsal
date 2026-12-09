import { DEFAULT_SHORTCUT, type createShortcutSettings } from "./settings";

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

function knownChoice(candidate: string): string {
  if (SHORTCUT_CHOICES.some((choice) => choice.accelerator === candidate)) return candidate;
  console.error(`shortcut ${candidate} is not a known choice, using ${DEFAULT_SHORTCUT}`);
  return DEFAULT_SHORTCUT;
}

export function createShortcut(deps: ShortcutDeps) {
  let active: string | null = null;
  let failed: string | null = null;

  function tryRegister(accelerator: string): boolean {
    try {
      const registered = deps.globalShortcut.register(accelerator, deps.onPress);
      if (!registered) console.error(`shortcut ${accelerator} could not be registered`);
      return registered;
    } catch (error) {
      console.error(`shortcut ${accelerator} could not be registered`, error);
      return false;
    }
  }

  const stored = knownChoice(deps.settings.get());
  if (tryRegister(stored)) {
    active = stored;
  } else {
    failed = stored;
    if (stored !== DEFAULT_SHORTCUT && tryRegister(DEFAULT_SHORTCUT)) active = DEFAULT_SHORTCUT;
  }

  const unsubscribe = deps.settings.onChange((value) => {
    const next = knownChoice(value);
    if (next === active) return;
    const previous = active;
    if (previous) deps.globalShortcut.unregister(previous);
    if (tryRegister(next)) {
      active = next;
      failed = null;
    } else {
      failed = next;
      active = previous && tryRegister(previous) ? previous : null;
      if (active) deps.settings.set(active);
    }
    deps.onActiveChange?.(active);
  });

  return {
    active: () => active,
    failed: () => failed,
    dispose() {
      unsubscribe();
      if (active) deps.globalShortcut.unregister(active);
      active = null;
    },
  };
}
