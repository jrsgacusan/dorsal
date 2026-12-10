import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_APPEARANCE } from "../shared/theme";
import type { Appearance, AppearanceState, SystemAppearance } from "../shared/theme";
import { createAppearanceSource, createSystemAppearance } from "./appearance";
import { createAppearanceSettings, createMemoryStore } from "./settings";

const NOTIFICATION = "AppleColorPreferencesChangedNotification";

function fakes(accent = "0a84ffff", dark = true) {
  const nativeTheme = Object.assign(new EventEmitter(), { shouldUseDarkColors: dark });
  const state = { accent };
  const subscriptions: { event: string; cb: () => void; id: number }[] = [];
  const unsubscribed: number[] = [];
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
  };
  return { nativeTheme, systemPreferences, state, subscriptions, unsubscribed };
}

describe("createSystemAppearance", () => {
  it("current reads dark mode and accent", () => {
    const f = fakes();
    const system = createSystemAppearance(f);
    expect(system.current()).toEqual({ dark: true, accent: "#0a84ff" });
    system.dispose();
  });

  it("emits when macOS switches dark mode", () => {
    const f = fakes();
    const system = createSystemAppearance(f);
    const seen: SystemAppearance[] = [];
    system.onChange((value) => seen.push(value));
    f.nativeTheme.shouldUseDarkColors = false;
    f.nativeTheme.emit("updated");
    expect(seen).toEqual([{ dark: false, accent: "#0a84ff" }]);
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
    expect(seen).toEqual([{ dark: true, accent: "#ff0000" }]);
    system.dispose();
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
    expect(later).toHaveBeenCalledWith({ dark: true, accent: "#0a84ff" });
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
      system: { dark: true, accent: "#0a84ff" },
    });
    const next: Appearance = { ...DEFAULT_APPEARANCE, mode: "light" };
    source.set(next);
    f.nativeTheme.shouldUseDarkColors = false;
    f.nativeTheme.emit("updated");
    expect(seen).toEqual([
      { appearance: next, system: { dark: true, accent: "#0a84ff" } },
      { appearance: next, system: { dark: false, accent: "#0a84ff" } },
    ]);
    source.dispose();
    expect(f.nativeTheme.listenerCount("updated")).toBe(0);
    f.nativeTheme.emit("updated");
    expect(seen).toHaveLength(2);
  });
});
