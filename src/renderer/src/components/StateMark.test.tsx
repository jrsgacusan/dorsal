import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { StateMark, markKind } from "./StateMark";
afterEach(cleanup);
describe("StateMark", () => {
  it("updates the mark immediately and keeps the working arc still", () => {
    const { container, rerender } = render(<StateMark kind="working" />);
    expect(container.querySelector('[data-part="arc"]')).not.toBeNull();
    expect(container.querySelector(".loop-spin")).toBeNull();
    const slot = container.firstElementChild;
    rerender(<StateMark kind="needs-you" />);
    expect(container.firstElementChild).toBe(slot);
    expect(container.querySelectorAll("[data-mark]")).toHaveLength(1);
    expect(container.querySelector('[data-mark="needs-you"]')).not.toBeNull();
    expect(markKind("done", true)).toBe("failed");
  });
  it("keeps the caller's size class on the slot", () => {
    const { container } = render(<StateMark kind="done" className="size-3.5" />);
    const slot = container.querySelector('[data-slot="state-mark"]');
    expect(slot?.classList.contains("size-3.5")).toBe(true);
  });
});
