import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentsView } from "../../../shared/agents";
import { Overlay } from "./Overlay";

type Entry = { contentRect: { width: number; height: number } };

let observed: Array<(entries: Entry[]) => void> = [];

class FakeResizeObserver {
  constructor(callback: (entries: Entry[]) => void) {
    observed.push(callback);
  }
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  observed = [];
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const view: AgentsView = {
  status: "ready",
  agents: [
    {
      key: "k",
      state: "working",
      failed: false,
      title: "checkout fix",
      repo: "api",
      worktree: "main",
      lastMessage: "",
      updatedAt: null,
    },
  ],
  at: 0,
};

describe("Overlay", () => {
  it("clicking the pill expands and calls setExpanded(true)", () => {
    const setExpanded = vi.fn();
    render(<Overlay view={view} setSize={() => undefined} setExpanded={setExpanded} />);
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    expect(setExpanded).toHaveBeenCalledTimes(1);
    expect(setExpanded).toHaveBeenCalledWith(true);
    expect(screen.getByRole("region", { name: "Dorsal agents" })).not.toBeNull();
  });

  it("collapsing calls setExpanded(false)", () => {
    const setExpanded = vi.fn();
    render(<Overlay view={view} setSize={() => undefined} setExpanded={setExpanded} />);
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    fireEvent.click(screen.getByRole("button", { name: "Collapse to the tab" }));
    expect(setExpanded).toHaveBeenLastCalledWith(false);
    expect(setExpanded).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("region", { name: "Dorsal agents" })).toBeNull();
    expect(screen.getByRole("button", { name: /Show agents/ })).not.toBeNull();
  });

  it("Escape in the list collapses it", () => {
    const setExpanded = vi.fn();
    render(<Overlay view={view} setSize={() => undefined} setExpanded={setExpanded} />);
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    fireEvent.keyDown(screen.getByRole("region", { name: "Dorsal agents" }), { key: "Escape" });
    expect(setExpanded).toHaveBeenLastCalledWith(false);
  });

  it("reports its size through setSize, rounded up and only when it changes", () => {
    const setSize = vi.fn();
    render(<Overlay view={view} setSize={setSize} setExpanded={() => undefined} />);
    expect(observed).toHaveLength(1);
    const report = observed[0] as (entries: Entry[]) => void;
    report([{ contentRect: { width: 200.2, height: 33.1 } }]);
    report([{ contentRect: { width: 200.2, height: 33.1 } }]);
    expect(setSize).toHaveBeenCalledTimes(1);
    expect(setSize).toHaveBeenCalledWith({ width: 201, height: 34 });
    report([{ contentRect: { width: 420, height: 300 } }]);
    expect(setSize).toHaveBeenLastCalledWith({ width: 420, height: 300 });
  });

  it("announces the summary", () => {
    render(<Overlay view={view} setSize={() => undefined} setExpanded={() => undefined} />);
    expect(screen.getByRole("status").textContent).toBe("1 agent working");
  });
});
