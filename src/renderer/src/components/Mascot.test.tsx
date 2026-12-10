import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Mood } from "@/lib/mood";
import { Mascot } from "./Mascot";

let savedAnimate: PropertyDescriptor | undefined;

function withoutWebAnimations() {
  savedAnimate = Object.getOwnPropertyDescriptor(Element.prototype, "animate");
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
  return (next: boolean) => {
    query.matches = next;
    for (const [, listener] of query.addEventListener.mock.calls) listener({ matches: next });
  };
}

afterEach(() => {
  cleanup();
  if (savedAnimate) Object.defineProperty(Element.prototype, "animate", savedAnimate);
  else Reflect.deleteProperty(Element.prototype, "animate");
  savedAnimate = undefined;
  vi.unstubAllGlobals();
});

const PARTS: Array<[Mood, string | null]> = [
  ["busy", "wake"],
  ["needs-you", "alert"],
  ["done", null],
  ["off", "fin-low"],
];

describe("Mascot", () => {
  it.each(PARTS)("renders the %s drawing", (mood, part) => {
    stubMatchMedia(false);
    const { container } = render(<Mascot mood={mood} />);
    const slot = container.querySelector('[data-slot="mascot"]');
    expect(slot?.getAttribute("data-mood")).toBe(mood);
    if (part) expect(container.querySelector(`[data-part="${part}"]`)).not.toBeNull();
  });

  it.each(["busy", "needs-you", "done", "off"] as const)("draws the wave for %s", (mood) => {
    stubMatchMedia(false);
    const { container } = render(<Mascot mood={mood} />);
    expect(container.querySelector('[data-part="wave"]')).not.toBeNull();
  });

  it.each([
    ["busy", false],
    ["needs-you", false],
    ["done", false],
    ["off", false],
    ["busy", true],
    ["off", true],
  ] as const)(
    "keeps every %s layer at its own size inside a button (reduce motion %s)",
    (mood, reduce) => {
      stubMatchMedia(reduce);
      const { container } = render(<Mascot mood={mood} />);
      const svgs = [...container.querySelectorAll("svg")];
      expect(svgs.length).toBeGreaterThan(0);
      for (const svg of svgs)
        expect(svg.getAttribute("class") ?? "").toMatch(/(^|\s)size-\[22px\]/);
    },
  );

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
    expect(slot.querySelector("svg")?.getAttribute("style")).toBeNull();
  });

  it("swaps instantly after Reduce Motion turns on while running", () => {
    const change = stubMatchMedia(false);
    const { container, rerender } = render(<Mascot mood="busy" />);
    act(() => change(true));
    rerender(<Mascot mood="needs-you" />);
    const slot = container.querySelector('[data-slot="mascot"]') as HTMLElement;
    expect(slot.querySelectorAll("svg")).toHaveLength(1);
    expect(slot.querySelector('[data-part="alert"]')).not.toBeNull();
    expect(slot.querySelector("svg")?.getAttribute("style")).toBeNull();
  });

  it("bobs the fin and ripples the wave while busy", () => {
    stubMatchMedia(false);
    const { container } = render(<Mascot mood="busy" />);
    expect(container.querySelector('[data-part="fin"].loop-bob')).not.toBeNull();
    expect(
      container.querySelector('[data-part="wave-clip"] [data-part="wave"].loop-ripple'),
    ).not.toBeNull();
  });

  it.each(["needs-you", "done", "off"] as const)("is still when %s", (mood) => {
    stubMatchMedia(false);
    const { container } = render(<Mascot mood={mood} />);
    expect(container.querySelector(".loop-bob")).toBeNull();
    expect(container.querySelector(".loop-ripple")).toBeNull();
  });
});
