import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgentRow, AgentState, AgentsView } from "../../../shared/agents";
import type { Layout } from "../../../shared/layout";
import { useJavaScriptAnimations } from "../test/motion";
import { Pill } from "./Pill";

useJavaScriptAnimations();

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
    sessionId: null,
    menu: false,
    agent: "claude",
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

  it("puts the counter and the amber need you text in one counter element", () => {
    render(
      <Pill
        layout={TAB}
        view={ready("needs-you", "needs-you")}
        expanded={false}
        onToggle={() => undefined}
      />,
    );
    const counter = screen.getByRole("button").querySelector('[data-slot="counter"]');
    expect(counter?.textContent).toContain("2");
    const text = Array.from(counter?.querySelectorAll("span") ?? []).find(
      (span) => span.textContent === "need you",
    );
    expect(text?.classList.contains("text-amber")).toBe(true);
  });

  it("has no counter element when nothing needs you", () => {
    render(
      <Pill layout={TAB} view={ready("working")} expanded={false} onToggle={() => undefined} />,
    );
    expect(screen.getByRole("button").querySelector('[data-slot="counter"]')).toBeNull();
  });

  it("shows working and limited counts together, then the limit mark when work stops", () => {
    const props = { layout: TAB, expanded: false, onToggle: () => undefined };
    const { rerender } = render(<Pill {...props} view={ready("working", "rate-limited")} />);
    expect(
      screen.getByRole("button", { name: /1 agent working, 1 rate limited/ }).textContent,
    ).toContain("1 working · 1 limited");
    rerender(<Pill {...props} view={ready("rate-limited")} />);
    const button = screen.getByRole("button", { name: /1 agent reached its rate limit/ });
    expect(button.textContent).toContain("Limit reached");
    expect(button.querySelector('[data-mark="rate-limited"]')).not.toBeNull();
    expect(button.querySelector('[data-slot="counter"]')).toBeNull();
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
    const mascot = button.querySelector('[data-slot="mascot"]');
    expect(mascot).not.toBeNull();
    expect(mascot?.getAttribute("data-mood")).toBe("done");
    expect(mascot?.getAttribute("height")).toBe("28");
    expect(mascot?.getAttribute("viewBox")).toBe("0 -3 64 64");
    expect(button.classList.contains("flex")).toBe(true);
    expect(button.classList.contains("h-[34px]")).toBe(true);
    expect(button.querySelector('svg circle[stroke="var(--color-done)"]')).not.toBeNull();
  });

  it("gives the mascot the busy mood while agents work", () => {
    render(
      <Pill layout={TAB} view={ready("working")} expanded={false} onToggle={() => undefined} />,
    );
    const mascot = screen.getByRole("button").querySelector('[data-slot="mascot"]');
    expect(mascot?.getAttribute("data-mood")).toBe("busy");
  });

  it("gives the mascot the off mood when Orca is not running", () => {
    render(
      <Pill
        layout={TAB}
        view={{ status: "orca-not-running", message: "" }}
        expanded={false}
        onToggle={() => undefined}
      />,
    );
    const mascot = screen.getByRole("button").querySelector('[data-slot="mascot"]');
    expect(mascot?.getAttribute("data-mood")).toBe("off");
  });

  it("gives the mascot the needs-you mood when an agent needs you", () => {
    render(
      <Pill
        layout={TAB}
        view={ready("needs-you", "working")}
        expanded={false}
        onToggle={() => undefined}
      />,
    );
    const mascot = screen.getByRole("button").querySelector('[data-slot="mascot"]');
    expect(mascot?.getAttribute("data-mood")).toBe("needs-you");
  });

  it("distinguishes a read error from a question", () => {
    render(
      <Pill
        layout={TAB}
        view={{ status: "error", message: "" }}
        expanded={false}
        onToggle={() => undefined}
      />,
    );
    const mascot = screen.getByRole("button").querySelector('[data-slot="mascot"]');
    expect(mascot?.getAttribute("data-mood")).toBe("error");
  });

  it("gives the notch mascot the pill's mood", () => {
    render(
      <Pill layout={NOTCH} view={ready("working")} expanded={false} onToggle={() => undefined} />,
    );
    const chin = screen.getByRole("button").querySelector('[data-slot="chin"]');
    const mascot = chin?.querySelector('[data-slot="mascot"]');
    expect(mascot?.getAttribute("data-mood")).toBe("busy");
    expect(mascot?.getAttribute("height")).toBe("24");
    expect(mascot?.classList.contains("size-6")).toBe(true);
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
    expect(button.className).not.toContain("bg-black");
    expect(button.className).not.toContain("before:");
  });

  it("has no own background or fillets, the shape draws them", () => {
    for (const layout of [TAB, NOTCH, CAPSULE]) {
      render(
        <Pill layout={layout} view={ready("done")} expanded={false} onToggle={() => undefined} />,
      );
      const classes = screen.getByRole("button").className.split(" ");
      expect(classes).not.toContain("bg-tab");
      expect(classes).not.toContain("bg-black");
      expect(classes.some((name) => name.startsWith("before:"))).toBe(false);
      expect(classes.some((name) => name.startsWith("after:"))).toBe(false);
      expect(classes.some((name) => name.startsWith("shadow-"))).toBe(false);
      cleanup();
    }
  });

  it("draws the keyboard focus ring inside the pill so the shape cannot clip it", () => {
    for (const layout of [TAB, NOTCH, CAPSULE]) {
      render(
        <Pill layout={layout} view={ready("done")} expanded={false} onToggle={() => undefined} />,
      );
      expect(screen.getByRole("button").className.split(" ")).toContain("focus-visible:ring-inset");
      cleanup();
    }
  });

  it("keeps the tab's size", () => {
    render(<Pill layout={TAB} view={ready("done")} expanded={false} onToggle={() => undefined} />);
    expect(screen.getByRole("button").className.split(" ")).toContain("h-[34px]");
  });

  it("rotates the working arc and lets busy Skim bob and ripple", () => {
    const { container } = render(
      <Pill layout={TAB} view={ready("working")} expanded={false} onToggle={() => undefined} />,
    );
    expect(container.querySelector(".loop-spin")).not.toBeNull();
    expect(container.querySelector(".loop-bob")).not.toBeNull();
    expect(container.querySelector(".loop-ripple")).not.toBeNull();
  });

  it("is still when no agent works", () => {
    const { container } = render(
      <Pill layout={TAB} view={ready("done")} expanded={false} onToggle={() => undefined} />,
    );
    expect(container.querySelector(".loop-spin")).toBeNull();
    expect(container.querySelector(".loop-bob")).toBeNull();
    expect(container.querySelector(".loop-ripple")).toBeNull();
  });
});
