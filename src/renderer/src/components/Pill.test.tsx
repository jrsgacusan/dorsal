import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Pill } from "./Pill";

afterEach(cleanup);

describe("Pill", () => {
  it("renders the idle all done pill as one labelled button", () => {
    render(<Pill />);
    const button = screen.getByRole("button", { name: "Dorsal: all agents done" });
    expect(button.textContent).toContain("All done");
  });

  it("has no title attribute", () => {
    render(<Pill />);
    const button = screen.getByRole("button", { name: "Dorsal: all agents done" });
    expect(button.hasAttribute("title")).toBe(false);
  });

  it("holds the mascot slot and the grey ring", () => {
    render(<Pill />);
    const button = screen.getByRole("button", { name: "Dorsal: all agents done" });
    expect(button.querySelector('[data-slot="mascot"]')).not.toBeNull();
    expect(button.querySelector('svg circle[stroke="#71747D"]')).not.toBeNull();
  });
});
