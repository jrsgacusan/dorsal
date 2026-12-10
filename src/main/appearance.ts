import { EventEmitter } from "node:events";
import { accentFromSystem } from "../shared/theme";
import type { Appearance, AppearanceState, SystemAppearance } from "../shared/theme";

const ACCENT_NOTIFICATION = "AppleColorPreferencesChangedNotification";
const ACCESSIBILITY_NOTIFICATION = "NSWorkspaceAccessibilityDisplayOptionsDidChangeNotification";

export type SystemAppearanceDeps = {
  nativeTheme: {
    shouldUseDarkColors: boolean;
    prefersReducedTransparency: boolean;
    on(event: "updated", listener: () => void): unknown;
    off(event: "updated", listener: () => void): unknown;
  };
  systemPreferences: {
    getAccentColor(): string;
    subscribeNotification(event: string, callback: () => void): number;
    unsubscribeNotification(id: number): void;
    subscribeWorkspaceNotification(event: string, callback: () => void): number;
    unsubscribeWorkspaceNotification(id: number): void;
  };
};

export function createSystemAppearance(deps: SystemAppearanceDeps) {
  const listeners = new Set<(value: SystemAppearance) => void>();
  const current = (): SystemAppearance => ({
    dark: deps.nativeTheme.shouldUseDarkColors,
    accent: accentFromSystem(deps.systemPreferences.getAccentColor()),
    reduceTransparency: deps.nativeTheme.prefersReducedTransparency,
  });
  const notify = () => {
    const value = current();
    for (const listener of listeners) {
      try {
        listener(value);
      } catch (error) {
        console.error("system appearance listener failed", error);
      }
    }
  };
  deps.nativeTheme.on("updated", notify);
  const subscription = deps.systemPreferences.subscribeNotification(ACCENT_NOTIFICATION, notify);
  const accessibilitySubscription = deps.systemPreferences.subscribeWorkspaceNotification(
    ACCESSIBILITY_NOTIFICATION,
    notify,
  );
  return {
    current,
    onChange(listener: (value: SystemAppearance) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose(): void {
      deps.nativeTheme.off("updated", notify);
      deps.systemPreferences.unsubscribeNotification(subscription);
      deps.systemPreferences.unsubscribeWorkspaceNotification(accessibilitySubscription);
      listeners.clear();
    },
  };
}

export type AppearanceSettingsLike = {
  get(): Appearance;
  set(next: Appearance): void;
  onChange(listener: (value: Appearance) => void): () => void;
};

export type SystemAppearanceLike = {
  current(): SystemAppearance;
  onChange(listener: (value: SystemAppearance) => void): () => void;
  dispose(): void;
};

export function createAppearanceSource(
  settings: AppearanceSettingsLike,
  system: SystemAppearanceLike,
) {
  const events = new EventEmitter();
  const get = (): AppearanceState => ({ appearance: settings.get(), system: system.current() });
  const emit = () => events.emit("change", get());
  const stops = [settings.onChange(emit), system.onChange(emit)];
  return {
    get,
    set: (next: Appearance): void => settings.set(next),
    events,
    dispose(): void {
      for (const stop of stops) stop();
      system.dispose();
      events.removeAllListeners();
    },
  };
}
