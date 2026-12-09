import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgentRow } from "../../../shared/agents";
import { Nudge } from "./Nudge";

afterEach(cleanup);

const NOW = 1_800_000_000_000;

const agent: AgentRow = {
  key: "a",
  state: "needs-you",
  failed: false,
  title: "checkout fix",
  repo: "api",
  worktree: "main",
  lastMessage: "Which migration should I keep?",
  updatedAt: NOW - 2 * 60_000,
  terminal: "term_a",
  sessionId: null,
};

function mount(count: number, onShow = () => undefined, onDismiss = () => undefined) {
  render(<Nudge agent={agent} count={count} now={NOW} onShow={onShow} onDismiss={onDismiss} />);
}

describe("Nudge", () => {
  it("shows the title, the place, the time and the question", () => {
    mount(1);
    const region = screen.getByRole("region", { name: "Dorsal nudge" });
    expect(region.textContent).toContain("checkout fix");
    expect(region.textContent).toContain("api · main");
    expect(region.textContent).toContain("2m");
    expect(screen.getByText("Which migration should I keep?")).not.toBeNull();
  });

  it("count 1 says needs you", () => {
    mount(1);
    expect(screen.getByText("needs you")).not.toBeNull();
  });

  it("count 3 shows 3 and need you", () => {
    mount(3);
    expect(screen.getByText("3")).not.toBeNull();
    expect(screen.getByText("need you")).not.toBeNull();
  });

  it("Show in list calls onShow", () => {
    const onShow = vi.fn();
    mount(1, onShow);
    fireEvent.click(screen.getByRole("button", { name: "Show in list" }));
    expect(onShow).toHaveBeenCalledTimes(1);
  });

  it("Dismiss calls onDismiss", () => {
    const onDismiss = vi.fn();
    mount(1, undefined, onDismiss);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
