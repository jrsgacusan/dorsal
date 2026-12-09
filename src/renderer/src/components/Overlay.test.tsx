import { cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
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

type Props = Partial<ComponentProps<typeof Overlay>>;

function renderOverlay(props: Props = {}) {
  return render(
    <Overlay
      view={view}
      setSize={() => undefined}
      setExpanded={() => undefined}
      visibility={{ visible: true, seq: 0 }}
      onSettled={() => undefined}
      {...props}
    />,
  );
}

function endTransition(element: Element, propertyName: string) {
  const event = createEvent.transitionEnd(element);
  Object.defineProperty(event, "propertyName", { value: propertyName });
  fireEvent(element, event);
}

function shape() {
  const element = document.querySelector('[data-slot="shape"]');
  if (!(element instanceof HTMLElement)) throw new Error("no shape");
  return element;
}

describe("Overlay", () => {
  it("clicking the pill expands and calls setExpanded(true)", () => {
    const setExpanded = vi.fn();
    renderOverlay({ setExpanded });
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    expect(setExpanded).toHaveBeenCalledTimes(1);
    expect(setExpanded).toHaveBeenCalledWith(true);
    expect(screen.getByRole("region", { name: "Dorsal agents" })).not.toBeNull();
  });

  it("collapsing calls setExpanded(false)", () => {
    const setExpanded = vi.fn();
    renderOverlay({ setExpanded });
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    fireEvent.click(screen.getByRole("button", { name: "Collapse to the tab" }));
    expect(setExpanded).toHaveBeenLastCalledWith(false);
    expect(setExpanded).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("region", { name: "Dorsal agents" })).toBeNull();
    expect(screen.getByRole("button", { name: /Show agents/ })).not.toBeNull();
  });

  it("Escape in the list collapses it", () => {
    const setExpanded = vi.fn();
    renderOverlay({ setExpanded });
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    fireEvent.keyDown(screen.getByRole("region", { name: "Dorsal agents" }), { key: "Escape" });
    expect(setExpanded).toHaveBeenLastCalledWith(false);
  });

  it("reports its size through setSize, rounded up and only when it changes", () => {
    const setSize = vi.fn();
    renderOverlay({ setSize });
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
    renderOverlay();
    expect(screen.getByRole("status").textContent).toBe("1 agent working");
  });

  it("marks the shape visible or hidden", () => {
    const { rerender } = renderOverlay();
    expect(shape().dataset.visible).toBe("true");
    rerender(
      <Overlay
        view={view}
        setSize={() => undefined}
        setExpanded={() => undefined}
        visibility={{ visible: false, seq: 1 }}
        onSettled={() => undefined}
      />,
    );
    expect(shape().dataset.visible).toBe("false");
  });

  it("reports a settled hide with its sequence", () => {
    const onSettled = vi.fn();
    renderOverlay({ visibility: { visible: false, seq: 3 }, onSettled });
    endTransition(shape(), "opacity");
    expect(onSettled).toHaveBeenCalledTimes(1);
    expect(onSettled).toHaveBeenCalledWith(3);
  });

  it("ignores transitions of other properties and of children", () => {
    const onSettled = vi.fn();
    renderOverlay({ visibility: { visible: false, seq: 3 }, onSettled });
    endTransition(shape(), "transform");
    const child = shape().querySelector("button");
    if (!child) throw new Error("no child");
    endTransition(child, "opacity");
    expect(onSettled).not.toHaveBeenCalled();
  });

  it("does not report while visible", () => {
    const onSettled = vi.fn();
    renderOverlay({ onSettled });
    endTransition(shape(), "opacity");
    expect(onSettled).not.toHaveBeenCalled();
  });

  it("collapses the list after a settled hide", () => {
    const setExpanded = vi.fn();
    const onSettled = vi.fn();
    const { rerender } = renderOverlay({ setExpanded, onSettled });
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    expect(screen.getByRole("region", { name: "Dorsal agents" })).not.toBeNull();
    rerender(
      <Overlay
        view={view}
        setSize={() => undefined}
        setExpanded={setExpanded}
        visibility={{ visible: false, seq: 2 }}
        onSettled={onSettled}
      />,
    );
    endTransition(shape(), "opacity");
    expect(onSettled).toHaveBeenCalledWith(2);
    expect(screen.queryByRole("region", { name: "Dorsal agents" })).toBeNull();
    expect(screen.getByRole("button", { name: /Show agents/ })).not.toBeNull();
    expect(setExpanded).toHaveBeenLastCalledWith(false);
  });

  it("sets the motion settings as custom properties", () => {
    renderOverlay();
    expect(shape().style.getPropertyValue("--motion-open-ms")).toBe("360ms");
    expect(shape().style.getPropertyValue("--motion-close-ms")).toBe("240ms");
  });
});
