import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgentRow, AgentState, AgentsView } from "../../../shared/agents";
import type { Layout } from "../../../shared/layout";
import { Pill } from "./Pill";

const TAB: Layout = { anchor: "menu-bar", shape: "tab", maxHeight: 600, notch: null };
const NOTCH: Layout = {
  anchor: "menu-bar",
  shape: "notch",
  maxHeight: 589,
  notch: { width: 185, height: 32, chin: 26 },
};
const CAPSULE: Layout = { anchor: "corner", shape: "capsule", maxHeight: 944, notch: null };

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
    terminal: null,
  }));
  return { status: "ready", agents, at: 0 };
}

describe("Pill", () => {
  it("is one labelled button that offers to show the agents", () => {
    render(
      <Pill
        layout={TAB}
        view={ready("done", "done")}
        expanded={false}
        onToggle={() => undefined}
      />,
    );
    const button = screen.getByRole("button", {
      name: "Dorsal: All 2 agents done. Show agents",
    });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.textContent).toContain("All done");
  });

  it("offers to hide the agents when expanded", () => {
    render(<Pill layout={TAB} view={ready("working")} expanded onToggle={() => undefined} />);
    const button = screen.getByRole("button", { name: "Dorsal: 1 agent working. Hide agents" });
    expect(button.getAttribute("aria-expanded")).toBe("true");
  });

  it("shows the amber counter, need you and the working count", () => {
    render(
      <Pill
        layout={TAB}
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
        layout={TAB}
        view={{ status: "orca-not-running", message: "Orca isn't running" }}
        expanded={false}
        onToggle={() => undefined}
      />,
    );
    expect(screen.getByRole("button").textContent).toContain("Orca not running");
  });

  it("calls onToggle once per click", () => {
    const onToggle = vi.fn();
    render(<Pill layout={TAB} view={ready("done")} expanded={false} onToggle={onToggle} />);
    fireEvent.click(screen.getByRole("button"));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("has no title attribute", () => {
    render(<Pill layout={TAB} view={ready("done")} expanded={false} onToggle={() => undefined} />);
    expect(screen.getByRole("button").hasAttribute("title")).toBe(false);
  });

  it("holds the mascot slot and the grey check", () => {
    render(<Pill layout={TAB} view={ready("done")} expanded={false} onToggle={() => undefined} />);
    const button = screen.getByRole("button");
    expect(button.querySelector('[data-slot="mascot"]')).not.toBeNull();
    expect(button.querySelector('svg circle[stroke="#71747D"]')).not.toBeNull();
  });

  it("the notch pill is the notch's width with content in the chin", () => {
    render(
      <Pill
        layout={NOTCH}
        view={ready("needs-you", "needs-you")}
        expanded={false}
        onToggle={() => undefined}
      />,
    );
    const button = screen.getByRole("button");
    expect(button.style.width).toBe("185px");
    expect(button.style.height).toBe("58px");
    const housing = button.querySelector('[data-slot="housing"]') as HTMLElement;
    const chin = button.querySelector('[data-slot="chin"]') as HTMLElement;
    expect(housing.getAttribute("aria-hidden")).toBe("true");
    expect(housing.style.height).toBe("32px");
    expect(housing.textContent).toBe("");
    expect(chin.style.height).toBe("26px");
    expect(chin.querySelector('[data-slot="mascot"]')).not.toBeNull();
    expect(chin.textContent).toContain("2");
    expect(chin.textContent).toContain("need you");
    expect(housing.querySelector('[data-slot="mascot"]')).toBeNull();
    expect(button.className).toContain("bg-black");
    expect(button.className).toContain("rounded-b-[14px]");
    expect(button.className).not.toContain("before:");
  });

  it("the capsule is round on all corners", () => {
    render(
      <Pill layout={CAPSULE} view={ready("done")} expanded={false} onToggle={() => undefined} />,
    );
    const classes = screen.getByRole("button").className.split(" ");
    expect(classes).toContain("rounded-full");
    expect(classes).toContain(
      "shadow-[0_2px_6px_rgba(0,0,0,0.4),0_0_0_1px_rgba(255,255,255,0.08)]",
    );
    expect(classes).not.toContain("rounded-t-none");
    expect(classes.some((name) => name.startsWith("before:"))).toBe(false);
  });

  it("the tab keeps today's look", () => {
    render(<Pill layout={TAB} view={ready("done")} expanded={false} onToggle={() => undefined} />);
    const classes = screen.getByRole("button").className.split(" ");
    expect(classes).toContain("rounded-t-none");
    expect(classes).toContain("rounded-b-[16px]");
    expect(classes).toContain("h-[34px]");
  });
});
