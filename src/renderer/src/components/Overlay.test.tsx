import { cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentsView } from "../../../shared/agents";
import type { Layout } from "../../../shared/layout";
import { Overlay } from "./Overlay";

const BASE = {
  displays: [{ id: 1, label: "LG", main: true, connected: true }],
  placement: { anchor: "menu-bar", displayId: null, displayLabel: null } as const,
  settingsRequest: 0,
  onSettingsOpened: () => undefined,
  onPlacementChange: () => undefined,
  onOpen: async () => ({ ok: true as const }),
  visibility: { visible: true, seq: 0 },
  onSettled: () => undefined,
};
const TAB: Layout = { anchor: "menu-bar", shape: "tab", maxHeight: 600, notch: null };
const NOTCH: Layout = {
  anchor: "menu-bar",
  shape: "notch",
  maxHeight: 589,
  notch: { width: 185, height: 32, chin: 26 },
};
const CAPSULE: Layout = { anchor: "corner", shape: "capsule", maxHeight: 944, notch: null };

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
      terminal: null,
    },
  ],
  at: 0,
};

type Props = Partial<ComponentProps<typeof Overlay>>;

function renderOverlay(props: Props = {}) {
  return render(
    <Overlay
      {...BASE}
      layout={TAB}
      view={view}
      setSize={() => undefined}
      setExpanded={() => undefined}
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
        {...BASE}
        layout={TAB}
        view={view}
        setSize={() => undefined}
        setExpanded={() => undefined}
        visibility={{ visible: false, seq: 1 }}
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
        {...BASE}
        layout={TAB}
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

  it("collapses before reporting a settled hide", () => {
    const calls: string[] = [];
    const setExpanded = vi.fn((next: boolean) => calls.push(`setExpanded(${next})`));
    const onSettled = vi.fn((seq: number) => calls.push(`onSettled(${seq})`));
    const { rerender } = renderOverlay({ setExpanded, onSettled });
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    calls.length = 0;
    rerender(
      <Overlay
        {...BASE}
        layout={TAB}
        view={view}
        setSize={() => undefined}
        setExpanded={setExpanded}
        visibility={{ visible: false, seq: 2 }}
        onSettled={onSettled}
      />,
    );
    endTransition(shape(), "opacity");
    expect(calls).toEqual(["setExpanded(false)", "onSettled(2)"]);
  });

  it("a collapsed hide settles without collapsing", () => {
    const setExpanded = vi.fn();
    const onSettled = vi.fn();
    renderOverlay({ setExpanded, onSettled, visibility: { visible: false, seq: 1 } });
    endTransition(shape(), "opacity");
    expect(onSettled).toHaveBeenCalledWith(1);
    expect(setExpanded).not.toHaveBeenCalled();
  });

  it("reports the sequence of the latest hide", () => {
    const onSettled = vi.fn();
    const { rerender } = renderOverlay({ onSettled, visibility: { visible: false, seq: 3 } });
    for (const visibility of [
      { visible: true, seq: 4 },
      { visible: false, seq: 5 },
    ]) {
      rerender(
        <Overlay
          {...BASE}
          layout={TAB}
          view={view}
          setSize={() => undefined}
          setExpanded={() => undefined}
          visibility={visibility}
          onSettled={onSettled}
        />,
      );
    }
    endTransition(shape(), "opacity");
    expect(onSettled).toHaveBeenCalledTimes(1);
    expect(onSettled).toHaveBeenCalledWith(5);
  });

  it("collapses when shown again while still expanded", () => {
    const setExpanded = vi.fn();
    const { rerender } = renderOverlay({ setExpanded });
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    for (const visibility of [
      { visible: false, seq: 1 },
      { visible: true, seq: 2 },
    ]) {
      rerender(
        <Overlay
          {...BASE}
          layout={TAB}
          view={view}
          setSize={() => undefined}
          setExpanded={setExpanded}
          visibility={visibility}
        />,
      );
    }
    expect(screen.queryByRole("region", { name: "Dorsal agents" })).toBeNull();
    expect(setExpanded).toHaveBeenLastCalledWith(false);
  });

  it("sets the motion settings as custom properties", () => {
    renderOverlay();
    expect(shape().style.getPropertyValue("--motion-open-ms")).toBe("360ms");
    expect(shape().style.getPropertyValue("--motion-close-ms")).toBe("240ms");
  });

  it("the capsule root has an 8 pt inset", () => {
    const { container } = render(
      <Overlay
        {...BASE}
        layout={CAPSULE}
        view={view}
        setSize={() => undefined}
        setExpanded={() => undefined}
      />,
    );
    const inset = container.querySelector('[data-slot="inset"]') as HTMLElement;
    expect(inset.className.split(" ")).toContain("p-2");
    cleanup();
    const tab = render(
      <Overlay
        {...BASE}
        layout={TAB}
        view={view}
        setSize={() => undefined}
        setExpanded={() => undefined}
      />,
    );
    const tabInset = tab.container.querySelector('[data-slot="inset"]') as HTMLElement;
    expect(tabInset.className.split(" ")).toContain("px-2.5");
  });

  it("the collapsed notch pill has no inset", () => {
    const { container } = render(
      <Overlay
        {...BASE}
        layout={NOTCH}
        view={view}
        setSize={() => undefined}
        setExpanded={() => undefined}
      />,
    );
    const inset = container.querySelector('[data-slot="inset"]') as HTMLElement;
    expect(inset.className).toBe("");
  });

  it("the expanded list on a notch display keeps the fillet inset", () => {
    const { container } = render(
      <Overlay
        {...BASE}
        layout={NOTCH}
        view={view}
        setSize={() => undefined}
        setExpanded={() => undefined}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    const inset = container.querySelector('[data-slot="inset"]') as HTMLElement;
    expect(inset.className.split(" ")).toContain("px-2.5");
  });

  it("open-settings shows the settings view and takes the keyboard", () => {
    const setExpanded = vi.fn();
    const { rerender } = render(
      <Overlay
        {...BASE}
        layout={TAB}
        view={view}
        setSize={() => undefined}
        setExpanded={setExpanded}
      />,
    );
    expect(setExpanded).not.toHaveBeenCalled();
    rerender(
      <Overlay
        {...BASE}
        settingsRequest={1}
        layout={TAB}
        view={view}
        setSize={() => undefined}
        setExpanded={setExpanded}
      />,
    );
    expect(screen.getByRole("region", { name: "Placement settings" })).not.toBeNull();
    expect(setExpanded).toHaveBeenCalledTimes(1);
    expect(setExpanded).toHaveBeenCalledWith(true);
  });

  it("closing settings returns to the pill and gives the keyboard back", () => {
    const setExpanded = vi.fn();
    const { rerender } = render(
      <Overlay
        {...BASE}
        layout={TAB}
        view={view}
        setSize={() => undefined}
        setExpanded={setExpanded}
      />,
    );
    rerender(
      <Overlay
        {...BASE}
        settingsRequest={1}
        layout={TAB}
        view={view}
        setSize={() => undefined}
        setExpanded={setExpanded}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Close placement settings" }));
    expect(setExpanded).toHaveBeenLastCalledWith(false);
    expect(screen.queryByRole("region", { name: "Placement settings" })).toBeNull();
    expect(screen.getByRole("button", { name: /Show agents/ })).not.toBeNull();
  });

  it("the same settings request does not reopen settings after closing", () => {
    const setExpanded = vi.fn();
    const props = {
      ...BASE,
      settingsRequest: 1,
      layout: TAB,
      view,
      setSize: () => undefined,
      setExpanded,
    };
    const { rerender } = render(<Overlay {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Close placement settings" }));
    rerender(<Overlay {...props} />);
    expect(screen.queryByRole("region", { name: "Placement settings" })).toBeNull();
  });

  it("the list header opens settings and takes the keyboard", () => {
    const setExpanded = vi.fn();
    const onSettingsOpened = vi.fn();
    render(
      <Overlay
        {...BASE}
        onSettingsOpened={onSettingsOpened}
        layout={TAB}
        view={view}
        setSize={() => undefined}
        setExpanded={setExpanded}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    fireEvent.click(screen.getByRole("button", { name: "Placement settings" }));
    expect(screen.getByRole("region", { name: "Placement settings" })).not.toBeNull();
    expect(screen.queryByRole("region", { name: "Dorsal agents" })).toBeNull();
    expect(setExpanded).toHaveBeenLastCalledWith(true);
    expect(onSettingsOpened).toHaveBeenCalledTimes(1);
  });

  it("open-settings while the list is open switches to settings", () => {
    const onSettingsOpened = vi.fn();
    const props = {
      ...BASE,
      onSettingsOpened,
      layout: TAB,
      view,
      setSize: () => undefined,
      setExpanded: () => undefined,
    };
    const { rerender } = render(<Overlay {...props} />);
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    rerender(<Overlay {...props} settingsRequest={1} />);
    expect(screen.getByRole("region", { name: "Placement settings" })).not.toBeNull();
    expect(screen.queryByRole("region", { name: "Dorsal agents" })).toBeNull();
    expect(onSettingsOpened).toHaveBeenCalledTimes(1);
  });
});
