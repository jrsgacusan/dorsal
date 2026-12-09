import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgentRow, AgentState, AgentsView } from "../../../shared/agents";
import { Pill } from "./Pill";

afterEach(cleanup);

function ready(...states: AgentState[]): AgentsView {
  const agents: AgentRow[] = states.map((state, index) => ({
    key: `k${index}`,
    state,
    failed: false,
    title: "t",
    repo: "r",
    worktree: "w",
    lastMessage: "",
    updatedAt: null,
  }));
  return { status: "ready", agents, at: 0 };
}

describe("Pill", () => {
  it("is one labelled button that offers to show the agents", () => {
    render(<Pill view={ready("done", "done")} expanded={false} onToggle={() => undefined} />);
    const button = screen.getByRole("button", {
      name: "Dorsal: All 2 agents done. Show agents",
    });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.textContent).toContain("All done");
  });

  it("offers to hide the agents when expanded", () => {
    render(<Pill view={ready("working")} expanded onToggle={() => undefined} />);
    const button = screen.getByRole("button", { name: "Dorsal: 1 agent working. Hide agents" });
    expect(button.getAttribute("aria-expanded")).toBe("true");
  });

  it("shows the amber counter, need you and the working count", () => {
    render(
      <Pill
        view={ready("needs-you", "needs-you", "working", "working", "working")}
        expanded={false}
        onToggle={() => undefined}
      />,
    );
    const button = screen.getByRole("button");
    expect(button.textContent).toContain("2");
    expect(button.textContent).toContain("need you");
    expect(button.textContent).toContain("3 working");
  });

  it("shows Orca not running", () => {
    render(
      <Pill
        view={{ status: "orca-not-running", message: "Orca isn't running" }}
        expanded={false}
        onToggle={() => undefined}
      />,
    );
    expect(screen.getByRole("button").textContent).toContain("Orca not running");
  });

  it("calls onToggle once per click", () => {
    const onToggle = vi.fn();
    render(<Pill view={ready("done")} expanded={false} onToggle={onToggle} />);
    fireEvent.click(screen.getByRole("button"));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("has no title attribute", () => {
    render(<Pill view={ready("done")} expanded={false} onToggle={() => undefined} />);
    expect(screen.getByRole("button").hasAttribute("title")).toBe(false);
  });

  it("holds the mascot slot and the grey check", () => {
    render(<Pill view={ready("done")} expanded={false} onToggle={() => undefined} />);
    const button = screen.getByRole("button");
    expect(button.querySelector('[data-slot="mascot"]')).not.toBeNull();
    expect(button.querySelector('svg circle[stroke="#71747D"]')).not.toBeNull();
  });
});
