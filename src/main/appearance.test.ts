import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_APPEARANCE } from "../shared/theme";
import type { Appearance, AppearanceState, SystemAppearance } from "../shared/theme";
import { createAppearanceSource, createSystemAppearance } from "./appearance";
import { createAppearanceSettings, createMemoryStore } from "./settings";

const NOTIFICATION = "AppleColorPreferencesChangedNotification";

function fakes(accent = "0a84ffff", dark = true) {
  const nativeTheme = Object.assign(new EventEmitter(), {
    shouldUseDarkColors: dark,
    prefersReducedTransparency: false,
  });
  const state = { accent };
  const subscriptions: { event: string; cb: () => void; id: number }[] = [];
  const unsubscribed: number[] = [];
  const workspaceSubscriptions: { event: string; cb: () => void; id: number }[] = [];
  const workspaceUnsubscribed: number[] = [];
  const systemPreferences = {
    getAccentColor: () => state.accent,
    subscribeNotification: vi.fn((event: string, cb: () => void) => {
      const id = subscriptions.length + 1;
      subscriptions.push({ event, cb, id });
      return id;
    }),
    unsubscribeNotification: vi.fn((id: number) => {
      unsubscribed.push(id);
    }),
    subscribeWorkspaceNotification: vi.fn((event: string, cb: () => void) => {
      const id = workspaceSubscriptions.length + 1;
      workspaceSubscriptions.push({ event, cb, id });
      return id;
    }),
    unsubscribeWorkspaceNotification: vi.fn((id: number) => {
      workspaceUnsubscribed.push(id);
    }),
  };
  return {
    nativeTheme,
    systemPreferences,
    state,
    subscriptions,
    unsubscribed,
    workspaceSubscriptions,
    workspaceUnsubscribed,
  };
}

describe("createSystemAppearance", () => {
  it("current reads dark mode and accent", () => {
    const f = fakes();
    const system = createSystemAppearance(f);
    expect(system.current()).toEqual({ dark: true, accent: "#0a84ff", reduceTransparency: false });
    system.dispose();
  });

  it("emits when macOS switches dark mode", () => {
    const f = fakes();
    const system = createSystemAppearance(f);
    const seen: SystemAppearance[] = [];
    system.onChange((value) => seen.push(value));
    f.nativeTheme.shouldUseDarkColors = false;
    f.nativeTheme.emit("updated");
    expect(seen).toEqual([{ dark: false, accent: "#0a84ff", reduceTransparency: false }]);
    system.dispose();
  });

  it("emits when the accent notification fires", () => {
    const f = fakes();
    const system = createSystemAppearance(f);
    const seen: SystemAppearance[] = [];
    system.onChange((value) => seen.push(value));
    f.state.accent = "ff0000ff";
    expect(f.subscriptions[0]?.event).toBe(NOTIFICATION);
    f.subscriptions[0]?.cb();
    expect(seen).toEqual([{ dark: true, accent: "#ff0000", reduceTransparency: false }]);
    system.dispose();
  });

  it("emits when Reduce Transparency changes", () => {
    const f = fakes();
    const system = createSystemAppearance(f);
    const seen: SystemAppearance[] = [];
    system.onChange((value) => seen.push(value));
    f.nativeTheme.prefersReducedTransparency = true;
    const subscription = f.workspaceSubscriptions.find(
      (entry) => entry.event === "NSWorkspaceAccessibilityDisplayOptionsDidChangeNotification",
    );
    expect(subscription).toBeDefined();
    subscription?.cb();
    expect(seen).toEqual([{ dark: true, accent: "#0a84ff", reduceTransparency: true }]);
    system.dispose();
  });

  it("dispose unsubscribes the workspace notification", () => {
    const f = fakes();
    const system = createSystemAppearance(f);
    const id = f.workspaceSubscriptions[0]?.id;
    system.dispose();
    expect(f.workspaceUnsubscribed).toEqual([id]);
  });

  it("a malformed accent colour yields null", () => {
    const f = fakes("");
    const system = createSystemAppearance(f);
    expect(system.current().accent).toBeNull();
    system.dispose();
  });

  it("a throwing listener does not stop the others", () => {
    const f = fakes();
    const system = createSystemAppearance(f);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const later = vi.fn();
    system.onChange(() => {
      throw new Error("boom");
    });
    system.onChange(later);
    f.nativeTheme.emit("updated");
    expect(later).toHaveBeenCalledWith({
      dark: true,
      accent: "#0a84ff",
      reduceTransparency: false,
    });
    expect(error).toHaveBeenCalledWith("system appearance listener failed", expect.any(Error));
    error.mockRestore();
    system.dispose();
  });

  it("onChange unsubscribe stops notifications", () => {
    const f = fakes();
    const system = createSystemAppearance(f);
    const listener = vi.fn();
    const stop = system.onChange(listener);
    stop();
    f.nativeTheme.emit("updated");
    expect(listener).not.toHaveBeenCalled();
    system.dispose();
  });

  it("dispose unsubscribes both", () => {
    const f = fakes();
    const system = createSystemAppearance(f);
    expect(f.nativeTheme.listenerCount("updated")).toBe(1);
    system.dispose();
    expect(f.nativeTheme.listenerCount("updated")).toBe(0);
    expect(f.unsubscribed).toEqual([1]);
  });
});

describe("createAppearanceSource", () => {
  it("the source emits a change when settings change and when the system changes", () => {
    const f = fakes();
    const system = createSystemAppearance(f);
    const settings = createAppearanceSettings(createMemoryStore());
    const source = createAppearanceSource(settings, system);
    const seen: AppearanceState[] = [];
    source.events.on("change", (state: AppearanceState) => seen.push(state));
    expect(source.get()).toEqual({
      appearance: DEFAULT_APPEARANCE,
      system: { dark: true, accent: "#0a84ff", reduceTransparency: false },
    });
    const next: Appearance = { ...DEFAULT_APPEARANCE, mode: "light" };
    source.set(next);
    f.nativeTheme.shouldUseDarkColors = false;
    f.nativeTheme.emit("updated");
    expect(seen).toEqual([
      { appearance: next, system: { dark: true, accent: "#0a84ff", reduceTransparency: false } },
      { appearance: next, system: { dark: false, accent: "#0a84ff", reduceTransparency: false } },
    ]);
    source.dispose();
    expect(f.nativeTheme.listenerCount("updated")).toBe(0);
    f.nativeTheme.emit("updated");
    expect(seen).toHaveLength(2);
  });
});
