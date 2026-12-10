import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_APPEARANCE, PRESETS } from "../../../shared/theme";
import type { AppearanceState, Palette } from "../../../shared/theme";
import { useTheme } from "./useTheme";

type Options = { onData: (state: AppearanceState) => void; onError: (error: Error) => void };

const captured = vi.hoisted(() => ({ options: undefined as unknown }));

vi.mock("@/lib/trpc", () => ({
  useTRPC: () => ({
    appearance: {
      onChange: {
        subscriptionOptions: (_input: unknown, options: unknown) => {
          captured.options = options;
          return { options };
        },
      },
    },
  }),
}));

vi.mock("@trpc/tanstack-react-query", () => ({
  useSubscription: () => undefined,
}));

const DARK: AppearanceState = {
  appearance: DEFAULT_APPEARANCE,
  system: { dark: true, accent: null, reduceTransparency: false },
};

function push(state: AppearanceState) {
  act(() => (captured.options as Options).onData(state));
}

function token(name: string): string {
  return document.documentElement.style.getPropertyValue(name);
}

beforeEach(() => {
  captured.options = undefined;
  document.documentElement.removeAttribute("style");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("useTheme", () => {
  it("returns null until the first state arrives", () => {
    const { result } = renderHook(() => useTheme(null));
    expect(result.current).toBeNull();
    expect(token("--color-tab")).toBe("");
    push(DARK);
    expect(result.current).toEqual(DARK);
  });

  it("writes the preset tokens onto the root", () => {
    renderHook(() => useTheme(null));
    push(DARK);
    expect(token("--color-tab")).toBe("#0a0a0b");
    push({ ...DARK, appearance: { ...DEFAULT_APPEARANCE, preset: "graphite" } });
    expect(token("--color-tab")).toBe("#1b1c1f");
  });

  it("a draft palette wins over the saved theme", () => {
    const draft: Palette = { ...(PRESETS[0] as (typeof PRESETS)[number]).dark, bg: "#123456" };
    const { rerender } = renderHook(({ palette }) => useTheme(palette), {
      initialProps: { palette: null as Palette | null },
    });
    push(DARK);
    expect(token("--color-tab")).toBe("#0a0a0b");
    rerender({ palette: draft });
    expect(token("--color-tab")).toBe("#123456");
    rerender({ palette: null });
    expect(token("--color-tab")).toBe("#0a0a0b");
  });

  it("system mode follows system.dark", () => {
    renderHook(() => useTheme(null));
    push({
      appearance: { ...DEFAULT_APPEARANCE, mode: "system" },
      system: { dark: false, accent: null, reduceTransparency: false },
    });
    expect(token("--color-tab")).toBe("#f7f7f9");
  });

  it("sets color-scheme", () => {
    renderHook(() => useTheme(null));
    push(DARK);
    expect(document.documentElement.style.colorScheme).toBe("dark");
    push({ ...DARK, appearance: { ...DEFAULT_APPEARANCE, mode: "light" } });
    expect(document.documentElement.style.colorScheme).toBe("light");
  });

  it("falls back to the default theme when the subscription errors", () => {
    const { result } = renderHook(() => useTheme(null));
    expect(result.current).toBeNull();
    act(() => (captured.options as Options).onError(new Error("down")));
    expect(result.current).toEqual(DARK);
    expect(token("--color-tab")).toBe("#0a0a0b");
  });

  it("keeps the received state when the subscription errors later", () => {
    const { result } = renderHook(() => useTheme(null));
    const light: AppearanceState = {
      appearance: { ...DEFAULT_APPEARANCE, mode: "light" },
      system: { dark: true, accent: null, reduceTransparency: false },
    };
    push(light);
    act(() => (captured.options as Options).onError(new Error("down")));
    expect(result.current).toEqual(light);
  });

  it("the system accent follows system.accent", () => {
    renderHook(() => useTheme(null));
    push({
      appearance: { ...DEFAULT_APPEARANCE, accent: "system" },
      system: { dark: true, accent: "#ff0000", reduceTransparency: false },
    });
    expect(token("--color-accent")).toBe("#ff0000");
    expect(token("--color-focus")).toBe("#ff0000");
  });

  it("glass writes translucent tokens and an edge", () => {
    renderHook(() => useTheme(null));
    push({ ...DARK, appearance: { ...DEFAULT_APPEARANCE, preset: "glass" } });
    expect(token("--color-tab")).toContain("color-mix");
    expect(token("--color-edge")).not.toBe("transparent");
  });

  it("reduce transparency makes glass solid", () => {
    renderHook(() => useTheme(null));
    push({
      appearance: { ...DEFAULT_APPEARANCE, preset: "glass" },
      system: { dark: true, accent: null, reduceTransparency: true },
    });
    expect(token("--color-tab")).toBe("#0b0d12");
    expect(token("--color-edge")).toBe("transparent");
  });

  it("switching from glass to midnight resets the edge", () => {
    renderHook(() => useTheme(null));
    push({ ...DARK, appearance: { ...DEFAULT_APPEARANCE, preset: "glass" } });
    push(DARK);
    expect(token("--color-edge")).toBe("transparent");
    expect(token("--color-tab")).toBe("#0a0a0b");
  });

  it("a draft palette is solid even when glass is saved", () => {
    const draft: Palette = { ...(PRESETS[0] as (typeof PRESETS)[number]).dark, bg: "#123456" };
    renderHook(() => useTheme(draft));
    push({ ...DARK, appearance: { ...DEFAULT_APPEARANCE, preset: "glass" } });
    expect(token("--color-edge")).toBe("transparent");
    expect(token("--color-tab")).toBe("#123456");
  });
});
