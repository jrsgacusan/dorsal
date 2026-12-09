import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";

type Listener = (event: { matches: boolean }) => void;

function stubMatchMedia(initial: boolean) {
  const listeners = new Set<Listener>();
  const addEventListener = vi.fn((_type: string, listener: Listener) => {
    listeners.add(listener);
  });
  const removeEventListener = vi.fn((_type: string, listener: Listener) => {
    listeners.delete(listener);
  });
  const query = { matches: initial, addEventListener, removeEventListener };
  const matchMedia = vi.fn(() => query);
  vi.stubGlobal("matchMedia", matchMedia);
  return {
    matchMedia,
    addEventListener,
    removeEventListener,
    listeners,
    change: (matches: boolean) => {
      query.matches = matches;
      for (const listener of listeners) listener({ matches });
    },
  };
}

function Harness() {
  return <div data-testid="value">{String(usePrefersReducedMotion())}</div>;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("usePrefersReducedMotion", () => {
  it("reads the preference on mount", () => {
    const media = stubMatchMedia(true);
    const { getByTestId } = render(<Harness />);
    expect(media.matchMedia).toHaveBeenCalledWith("(prefers-reduced-motion: reduce)");
    expect(getByTestId("value").textContent).toBe("true");
  });

  it("updates when the preference changes", () => {
    const media = stubMatchMedia(false);
    const { getByTestId } = render(<Harness />);
    expect(getByTestId("value").textContent).toBe("false");
    act(() => media.change(true));
    expect(getByTestId("value").textContent).toBe("true");
    act(() => media.change(false));
    expect(getByTestId("value").textContent).toBe("false");
  });

  it("stops listening on unmount", () => {
    const media = stubMatchMedia(false);
    const { unmount } = render(<Harness />);
    expect(media.listeners.size).toBe(1);
    unmount();
    expect(media.removeEventListener).toHaveBeenCalledWith("change", expect.any(Function));
    expect(media.listeners.size).toBe(0);
  });
});
