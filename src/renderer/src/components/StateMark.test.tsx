import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MotionConfig } from "motion/react";
import { StateMark, type MarkKind } from "./StateMark";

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
}

afterEach(() => {
  cleanup();
  if (savedAnimate) Object.defineProperty(Element.prototype, "animate", savedAnimate);
  else Reflect.deleteProperty(Element.prototype, "animate");
  savedAnimate = undefined;
  vi.unstubAllGlobals();
});

describe("StateMark", () => {
  it("spins only the working arc", () => {
    stubMatchMedia(false);
    const { container, unmount } = render(<StateMark kind="working" />);
    const arc = container.querySelector('[data-part="arc"]');
    expect(arc?.classList.contains("loop-spin")).toBe(true);
    expect(container.querySelectorAll(".loop-spin")).toHaveLength(1);
    unmount();
    for (const kind of ["needs-you", "done", "your-turn", "failed"] as MarkKind[]) {
      const view = render(<StateMark kind={kind} />);
      expect(view.container.querySelector(".loop-spin")).toBeNull();
      view.unmount();
    }
  });

  it("does not pop on first mount", () => {
    stubMatchMedia(false);
    const { container } = render(<StateMark kind="working" />);
    const pop = container.querySelector('[data-slot="state-mark"] > span') as HTMLElement;
    expect(pop.style.opacity).not.toBe("0");
  });

  it("keeps only the newest mark after quick changes", async () => {
    stubMatchMedia(false);
    withoutWebAnimations();
    const { container, rerender } = render(<StateMark kind="working" />);
    await act(async () => {
      rerender(<StateMark kind="needs-you" />);
    });
    await act(async () => {
      rerender(<StateMark kind="done" />);
    });
    await waitFor(() => expect(container.querySelectorAll("[data-mark]")).toHaveLength(1));
    expect(container.querySelector("[data-mark]")?.getAttribute("data-mark")).toBe("done");
  });

  it("animates from working to needs-you instead of swapping", async () => {
    stubMatchMedia(false);
    const { container, rerender } = render(<StateMark kind="working" />);
    rerender(<StateMark kind="needs-you" />);
    expect(container.querySelector('[data-mark="working"]')).not.toBeNull();
    expect(container.querySelector('[data-mark="needs-you"]')).not.toBeNull();
    await waitFor(() => expect(container.querySelector('[data-mark="working"]')).toBeNull());
    expect(container.querySelector('[data-mark="needs-you"]')).not.toBeNull();
    expect(container.querySelector(".loop-spin")).toBeNull();
  });

  it("only fades a state change under Reduce Motion", async () => {
    stubMatchMedia(false);
    const { container, rerender } = render(
      <MotionConfig reducedMotion="always">
        <StateMark kind="working" />
      </MotionConfig>,
    );
    rerender(
      <MotionConfig reducedMotion="always">
        <StateMark kind="done" />
      </MotionConfig>,
    );
    const entering = container.querySelector('[data-mark="done"]')?.closest("span") as HTMLElement;
    await waitFor(() => expect(entering.style.transform).not.toContain("scale(0.6)"));
    await waitFor(() => expect(container.querySelector('[data-mark="working"]')).toBeNull());
    expect(container.querySelectorAll("[data-mark]")).toHaveLength(1);
    expect(container.querySelector('[data-mark="done"]')).not.toBeNull();
  });

  it("keeps the caller's size class on the slot", () => {
    stubMatchMedia(false);
    const { container } = render(<StateMark kind="done" className="size-3.5" />);
    const slot = container.querySelector('[data-slot="state-mark"]');
    expect(slot?.classList.contains("size-3.5")).toBe(true);
  });
});
