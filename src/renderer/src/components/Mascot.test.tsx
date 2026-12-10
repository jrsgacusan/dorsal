import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Mood } from "@/lib/mood";
import { Mascot } from "./Mascot";

function withoutWebAnimations() {
  vi.stubGlobal("Animation", undefined);
  Object.defineProperty(Element.prototype, "animate", { value: undefined, configurable: true });
}

function stubMatchMedia(matches: boolean) {
  const query = {
    matches,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => query),
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const PARTS: Array<[Mood, string | null]> = [
  ["busy", "wake"],
  ["needs-you", "alert"],
  ["done", null],
  ["off", "fin-low"],
];

describe("Mascot", () => {
  it("renders the mood it is given", () => {
    stubMatchMedia(false);
    for (const [mood, part] of PARTS) {
      const { container, unmount } = render(<Mascot mood={mood} />);
      const slot = container.querySelector('[data-slot="mascot"]');
      expect(slot?.getAttribute("data-mood")).toBe(mood);
      if (part) expect(container.querySelector(`[data-part="${part}"]`)).not.toBeNull();
      unmount();
    }
  });

  it("does not animate on first mount", () => {
    stubMatchMedia(false);
    const { container } = render(<Mascot mood="busy" />);
    const svg = container.querySelector("svg") as SVGElement;
    expect(["", "1"]).toContain(svg.style.opacity);
  });

  it("keeps the same element when the mood is unchanged", () => {
    stubMatchMedia(false);
    const { container, rerender } = render(<Mascot mood="busy" />);
    const first = container.querySelector("svg");
    rerender(<Mascot mood="busy" />);
    expect(container.querySelector("svg")).toBe(first);
  });

  it("swaps to the new mood's drawing when the mood changes", async () => {
    stubMatchMedia(false);
    withoutWebAnimations();
    const { container, rerender } = render(<Mascot mood="busy" />);
    rerender(<Mascot mood="needs-you" />);
    expect(container.querySelector('[data-part="alert"]')).not.toBeNull();
  });

  it("swaps instantly with Reduce Motion on", () => {
    stubMatchMedia(true);
    const { container, rerender } = render(<Mascot mood="busy" />);
    act(() => {
      rerender(<Mascot mood="needs-you" />);
    });
    const slot = container.querySelector('[data-slot="mascot"]') as HTMLElement;
    expect(slot.querySelectorAll("svg")).toHaveLength(1);
    expect(slot.querySelector('[data-part="alert"]')).not.toBeNull();
  });
});
