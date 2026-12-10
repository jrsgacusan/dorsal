import { useJavaScriptAnimations } from "../test/motion";
import {
  act,
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MotionGlobalConfig } from "motion/react";
import type { ComponentProps, ElementType, ReactElement } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { collapsedLayout } from "../../../main/overlay/placement";
import type { AgentRow, AgentsView } from "../../../shared/agents";
import type { Layout } from "../../../shared/layout";
import {
  CHAT_WAIT_MS,
  CLOSE_SPRING,
  COLLAPSE_CONTENT_FADE,
  COLLAPSE_CONTENT_MS,
  COLLAPSE_LAND_MS,
  FADE_IN,
  FADE_OUT,
  FILLET_FADE_IN,
  INSTANT,
  OPEN_MS,
  OPEN_SPRING,
  PILL_FADE_IN,
  RELOCATE_DEADLINE_MS,
  SKIM_MOTION,
} from "../../../shared/motion";
import { DEFAULT_APPEARANCE } from "../../../shared/theme";
import { PULSE } from "@/lib/nudge";
import { createReplyStore } from "@/lib/replies";
import { Overlay } from "./Overlay";

const shapeTransitions = vi.hoisted(() => [] as unknown[]);
const slotProps = vi.hoisted(() => new Map<string, Record<string, unknown>[]>());

const pulseGate = vi.hoisted(() => ({
  hold: false,
  start: vi.fn(),
  cancel: vi.fn(),
  release: null as (() => void) | null,
}));

vi.mock("motion/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("motion/react")>();
  const { createElement, forwardRef, useMemo } = await import("react");
  const record = (Base: ElementType) =>
    forwardRef<HTMLElement, Record<string, unknown>>((props, ref) => {
      const slot = props["data-slot"];
      if (typeof slot === "string") {
        slotProps.set(slot, [...(slotProps.get(slot) ?? []), props]);
        if (slot === "shape") shapeTransitions.push(props.transition);
      }
      return createElement(Base, { ...props, ref });
    });
  const Recording = record(actual.motion.div as ElementType);
  const RecordingSpan = record(actual.motion.span as ElementType);
  const motion = new Proxy(actual.motion, {
    get: (target, key) => {
      if (key === "div") return Recording;
      if (key === "span") return RecordingSpan;
      return Reflect.get(target, key);
    },
  });
  const useAnimate = () => {
    const [scope, animate] = actual.useAnimate();
    const wrapped = useMemo(
      () =>
        ((element: Element, keyframes: Record<string, unknown>, options: unknown) => {
          if ("scale" in keyframes) {
            pulseGate.start(element, keyframes, options);
            if (pulseGate.hold) {
              const held = new Promise<undefined>((resolve) => {
                pulseGate.release = () => resolve(undefined);
              });
              return Object.assign(held, { cancel: pulseGate.cancel, stop: () => undefined });
            }
          }
          return (animate as (...args: unknown[]) => unknown)(element, keyframes, options);
        }) as unknown as typeof animate,
      [animate],
    );
    return [scope, wrapped] as typeof actual.useAnimate extends () => infer R ? R : never;
  };
  return { ...actual, motion, useAnimate };
});

const BASE = {
  displays: [{ id: 1, label: "LG", main: true, connected: true }],
  placement: { anchor: "menu-bar", displayId: null, displayLabel: null } as const,
  settingsRequest: 0,
  onSettingsOpened: () => undefined,
  onPlacementChange: () => undefined,
  onOpen: async () => ({ ok: true as const }),
  onClose: async () => ({ ok: true as const }),
  conversation: { status: "loading" } as const,
  onChatOpen: () => undefined,
  onLink: () => undefined,
  visibility: { visible: true, seq: 0 },
  onSettled: () => undefined,
  relocate: 0,
  onRelocated: () => undefined,
  setInteractive: () => undefined,
  nudge: null,
  onDismissNudge: () => undefined,
  onSeen: () => undefined,
  replies: createReplyStore(async () => ({ ok: true as const })),
  setKeyboard: () => undefined,
  menu: { view: { status: "off" } as const, pick: async () => ({ ok: true as const }) },
  menuAnswers: false,
  onMenuAnswersChange: () => undefined,
  onRename: async () => ({ ok: true as const }),
  appearance: DEFAULT_APPEARANCE,
  system: { dark: true, accent: null, reduceTransparency: false },
  onAppearanceChange: () => Promise.resolve(),
  onDraft: () => undefined,
};
const TAB: Layout = { anchor: "menu-bar", shape: "tab", maxHeight: 600, notch: null };
const NOTCH: Layout = {
  anchor: "menu-bar",
  shape: "notch",
  maxHeight: 589,
  notch: { width: 185, height: 32, chin: 26 },
};
const CAPSULE: Layout = { anchor: "corner", shape: "capsule", maxHeight: 944, notch: null };

useJavaScriptAnimations();

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});

beforeEach(() => {
  pulseGate.hold = false;
  pulseGate.release = null;
  pulseGate.start.mockClear();
  pulseGate.cancel.mockClear();
  sessionStorage.clear();
  slotProps.clear();
  shapeTransitions.length = 0;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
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
      sessionId: null,
      menu: false,
      agent: "claude",
    },
  ],
  at: 0,
};

type Props = Partial<ComponentProps<typeof Overlay>>;

function renderOverlay(props: Props = {}) {
  return render(
    <Overlay {...BASE} layout={TAB} view={view} setExpanded={() => undefined} {...props} />,
  );
}

function stubReduce(matches: boolean) {
  const query = {
    matches,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => query),
  );
  return (next: boolean) => {
    query.matches = next;
    for (const [, listener] of query.addEventListener.mock.calls) listener({ matches: next });
  };
}

function endTransition(element: Element, propertyName: string) {
  const event = createEvent.transitionEnd(element);
  Object.defineProperty(event, "propertyName", { value: propertyName });
  fireEvent(element, event);
}

function shape() {
  const element = document.querySelector('[data-slot="frame"]');
  if (!(element instanceof HTMLElement)) throw new Error("no shape");
  return element;
}

function drawn() {
  const element = document.querySelector('[data-slot="shape"]');
  if (!(element instanceof HTMLElement)) throw new Error("no drawn shape");
  return element;
}

const OPENED_MS = OPEN_MS + FADE_IN.delay * 1000 + 50;

function openListAndSettle() {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
  act(() => {
    vi.advanceTimersByTime(OPENED_MS);
  });
  vi.useRealTimers();
}

function last(slot: string) {
  const props = slotProps.get(slot)?.at(-1);
  if (!props) throw new Error(`no ${slot}`);
  return props;
}

function lastTwo(slot: string) {
  const all = slotProps.get(slot) ?? [];
  if (all.length < 2) throw new Error(`fewer than two ${slot}`);
  return all.slice(-2);
}

function content() {
  const element = document.querySelector('[data-slot="content"]');
  if (!(element instanceof HTMLElement)) throw new Error("no content");
  return element;
}

function contentInset(element: Element) {
  const wrapper = element.closest<HTMLElement>('[data-slot="content"]');
  return Number.parseFloat(wrapper?.style.paddingTop ?? "");
}

function scrollHeightLimit(region: HTMLElement) {
  const viewport = region.querySelector<HTMLElement>('[data-slot="scroll-viewport"]');
  return Number.parseFloat(viewport?.style.maxHeight ?? "");
}

function sessionView(): AgentsView {
  return {
    status: "ready",
    agents: [
      {
        key: "opening-k",
        state: "working",
        failed: false,
        title: "checkout fix",
        repo: "api",
        worktree: "main",
        lastMessage: "",
        updatedAt: null,
        terminal: "term_k",
        sessionId: "session-k",
        menu: false,
        agent: "claude",
      },
    ],
    at: 0,
  };
}

function landCollapse(ms: number = COLLAPSE_LAND_MS) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

function settleSwitch() {
  act(() => {
    vi.advanceTimersByTime(COLLAPSE_CONTENT_MS + CHAT_WAIT_MS);
  });
}

function relocating() {
  const element = document.querySelector('[data-slot="relocate"]');
  if (!(element instanceof HTMLElement)) throw new Error("no relocate layer");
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

  it("collapsing calls setExpanded(false)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const setExpanded = vi.fn();
    renderOverlay({ setExpanded });
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    fireEvent.click(screen.getByRole("button", { name: "Collapse to the tab" }));
    landCollapse();
    expect(setExpanded).toHaveBeenLastCalledWith(false);
    expect(setExpanded).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
    await waitFor(() => expect(screen.queryByRole("region", { name: "Dorsal agents" })).toBeNull());
    expect(screen.getByRole("button", { name: /Show agents/ })).not.toBeNull();
  });

  it("Escape in the list collapses it", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const setExpanded = vi.fn();
    renderOverlay({ setExpanded });
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    fireEvent.keyDown(screen.getByRole("region", { name: "Dorsal agents" }), { key: "Escape" });
    landCollapse();
    expect(setExpanded).toHaveBeenLastCalledWith(false);
  });

  it("keeps the keyboard until the shape lands after typing in a reply", async () => {
    const setKeyboard = vi.fn();
    const asking: AgentRow = {
      key: "q",
      state: "needs-you",
      failed: false,
      title: "checkout fix",
      repo: "api",
      worktree: "main",
      lastMessage: "Which migration should I keep?",
      updatedAt: 1000,
      terminal: "term_q",
      sessionId: null,
      menu: false,
      agent: "claude",
    };
    renderOverlay({
      view: { status: "ready", agents: [asking], at: 5000 },
      nudge: { agent: asking, id: "q:1000" },
      setKeyboard,
    });
    await waitFor(() =>
      expect(screen.queryByRole("region", { name: "Dorsal nudge" })).not.toBeNull(),
    );
    fireEvent.pointerDown(screen.getByRole("textbox", { name: "Reply to checkout fix" }));
    expect(setKeyboard).toHaveBeenLastCalledWith(true);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    landCollapse(COLLAPSE_LAND_MS - 1);
    expect(setKeyboard).not.toHaveBeenCalledWith(false);
    landCollapse(1);
    expect(setKeyboard).toHaveBeenLastCalledWith(false);
  });

  it("makes the fading content inert", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    renderOverlay();
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    const region = () => screen.getByRole("region", { name: "Dorsal agents" });
    expect(region().closest("[inert]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Collapse to the tab" }));
    landCollapse(COLLAPSE_CONTENT_MS - 1);
    expect(region().closest("[inert]")).not.toBeNull();
    landCollapse(1);
    expect(screen.getByRole("button", { name: /Show agents/ }).closest("[inert]")).toBeNull();
  });

  it("releases the keyboard if the overlay unmounts mid-collapse", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const setExpanded = vi.fn();
    const { unmount } = renderOverlay({ setExpanded });
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    fireEvent.click(screen.getByRole("button", { name: "Collapse to the tab" }));
    landCollapse(COLLAPSE_CONTENT_MS + 20);
    expect(setExpanded).not.toHaveBeenCalledWith(false);
    unmount();
    expect(setExpanded).toHaveBeenLastCalledWith(false);
  });

  it("shows a nudge that arrived while the list was fading out", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const asking: AgentRow = {
      key: "q",
      state: "needs-you",
      failed: false,
      title: "checkout fix",
      repo: "api",
      worktree: "main",
      lastMessage: "Which migration should I keep?",
      updatedAt: 1000,
      terminal: "term_q",
      sessionId: null,
      menu: false,
      agent: "claude",
    };
    const askingView: AgentsView = { status: "ready", agents: [asking], at: 5000 };
    const { rerender } = render(
      <Overlay {...BASE} layout={TAB} view={askingView} setExpanded={() => undefined} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    fireEvent.click(screen.getByRole("button", { name: "Collapse to the tab" }));
    landCollapse(50);
    rerender(
      <Overlay
        {...BASE}
        layout={TAB}
        view={askingView}
        setExpanded={() => undefined}
        nudge={{ agent: asking, id: "q:1000" }}
      />,
    );
    landCollapse(COLLAPSE_CONTENT_MS);
    vi.useRealTimers();
    await waitFor(() =>
      expect(screen.queryByRole("region", { name: "Dorsal nudge" })).not.toBeNull(),
    );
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

  it("collapses the list after a settled hide", async () => {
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
        setExpanded={setExpanded}
        visibility={{ visible: false, seq: 2 }}
        onSettled={onSettled}
      />,
    );
    endTransition(shape(), "opacity");
    expect(onSettled).toHaveBeenCalledWith(2);
    await waitFor(() => expect(screen.queryByRole("region", { name: "Dorsal agents" })).toBeNull());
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

  it("collapses when shown again while still expanded", async () => {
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
          setExpanded={setExpanded}
          visibility={visibility}
        />,
      );
    }
    await waitFor(() => expect(screen.queryByRole("region", { name: "Dorsal agents" })).toBeNull());
    expect(setExpanded).toHaveBeenLastCalledWith(false);
  });

  it("sets the motion settings as custom properties", () => {
    renderOverlay();
    expect(shape().style.getPropertyValue("--motion-open-ms")).toBe("360ms");
    expect(shape().style.getPropertyValue("--motion-close-ms")).toBe("225ms");
  });

  it("the shape draws the theme edge", () => {
    renderOverlay();
    expect(drawn().style.boxShadow).toContain("var(--color-edge)");
  });

  it("the capsule keeps its shadow with the edge", () => {
    renderOverlay({ layout: CAPSULE });
    expect(drawn().style.boxShadow).toContain("rgba(0,0,0,0.4)");
    expect(drawn().style.boxShadow).toContain("var(--color-edge)");
  });

  it("the capsule root has an 8 pt inset", () => {
    const { container } = render(
      <Overlay {...BASE} layout={CAPSULE} view={view} setExpanded={() => undefined} />,
    );
    const inset = container.querySelector('[data-slot="inset"]') as HTMLElement;
    expect(inset.className.split(" ")).toContain("p-2");
    cleanup();
    const tab = render(
      <Overlay {...BASE} layout={TAB} view={view} setExpanded={() => undefined} />,
    );
    const tabInset = tab.container.querySelector('[data-slot="inset"]') as HTMLElement;
    expect(tabInset.className.split(" ")).toContain("px-2.5");
  });

  it("keeps the same top inset around the corner shape in pill and list", () => {
    const { container } = render(
      <Overlay {...BASE} layout={CAPSULE} view={view} setExpanded={() => undefined} />,
    );
    const inset = container.querySelector('[data-slot="inset"]') as HTMLElement;
    const pillClasses = inset.className;
    expect(pillClasses.split(" ")).toContain("p-2");
    openListAndSettle();
    const listInset = container.querySelector('[data-slot="inset"]') as HTMLElement;
    expect(listInset.className).toBe(pillClasses);
  });

  it("the collapsed notch pill has no inset", () => {
    const { container } = render(
      <Overlay {...BASE} layout={NOTCH} view={view} setExpanded={() => undefined} />,
    );
    const inset = container.querySelector('[data-slot="inset"]') as HTMLElement;
    expect(inset.className).toBe("");
  });

  it("the expanded list on a notch display keeps the fillet inset", () => {
    const { container } = render(
      <Overlay {...BASE} layout={NOTCH} view={view} setExpanded={() => undefined} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    const inset = container.querySelector('[data-slot="inset"]') as HTMLElement;
    expect(inset.className.split(" ")).toContain("px-2.5");
  });

  it.each([
    { left: 540, right: 730, height: 24 },
    { left: 670, right: 888, height: 42 },
  ])("keeps the agent count below an off-center camera with a $height pt safe area", (notch) => {
    const bounds = { x: 0, y: 0, width: 1440, height: 980 };
    const layout = collapsedLayout(
      { id: 1, label: "Built-in", bounds, workArea: bounds, notch },
      "menu-bar",
    );
    renderOverlay({ layout });
    const pill = screen.getByRole("button", { name: /Show agents/ });
    expect(contentInset(pill)).toBe(0);
    expect(pill.querySelector<HTMLElement>('[data-slot="housing"]')?.style.height).toBe(
      `${notch.height}px`,
    );
    expect(pill.querySelector<HTMLElement>('[data-slot="chin"]')?.style.height).toBe("26px");
    fireEvent.click(pill);
    const count = screen.getByText("1 agent", { selector: "header span" });
    expect(contentInset(count)).toBe(notch.height);
    expect(scrollHeightLimit(screen.getByRole("region", { name: "Dorsal agents" }))).toBe(
      layout.maxHeight - notch.height - 80,
    );
  });

  it.each([TAB, CAPSULE])("keeps the expanded $shape header at its normal height", (layout) => {
    renderOverlay({ layout });
    openListAndSettle();
    expect(contentInset(screen.getByText("1 agent", { selector: "header span" }))).toBe(0);
  });

  it("keeps settings below the camera and reserves the same space from its viewport", () => {
    renderOverlay({ layout: NOTCH, settingsRequest: 1 });
    const settings = screen.getByRole("region", { name: "Settings" });
    expect(contentInset(settings)).toBe(32);
    expect(scrollHeightLimit(settings)).toBe(489);
  });

  it("open-settings shows the settings view and takes the keyboard", () => {
    const setExpanded = vi.fn();
    const { rerender } = render(
      <Overlay {...BASE} layout={TAB} view={view} setExpanded={setExpanded} />,
    );
    expect(setExpanded).not.toHaveBeenCalled();
    rerender(
      <Overlay {...BASE} settingsRequest={1} layout={TAB} view={view} setExpanded={setExpanded} />,
    );
    expect(screen.getByRole("region", { name: "Settings" })).not.toBeNull();
    expect(setExpanded).toHaveBeenCalledTimes(1);
    expect(setExpanded).toHaveBeenCalledWith(true);
  });

  it("the settings panel shows the Appearance group", () => {
    const setExpanded = vi.fn();
    const { rerender } = render(
      <Overlay {...BASE} layout={TAB} view={view} setExpanded={setExpanded} />,
    );
    rerender(
      <Overlay {...BASE} settingsRequest={1} layout={TAB} view={view} setExpanded={setExpanded} />,
    );
    expect(screen.getByRole("heading", { name: "Appearance" })).not.toBeNull();
    expect(screen.getByRole("radio", { name: "Midnight theme" })).not.toBeNull();
  });

  it("closing settings returns to the pill and gives the keyboard back", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const setExpanded = vi.fn();
    const { rerender } = render(
      <Overlay {...BASE} layout={TAB} view={view} setExpanded={setExpanded} />,
    );
    rerender(
      <Overlay {...BASE} settingsRequest={1} layout={TAB} view={view} setExpanded={setExpanded} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Close settings" }));
    landCollapse();
    expect(setExpanded).toHaveBeenLastCalledWith(false);
    vi.useRealTimers();
    await waitFor(() => expect(screen.queryByRole("region", { name: "Settings" })).toBeNull());
    expect(screen.getByRole("button", { name: /Show agents/ })).not.toBeNull();
  });

  it("the same settings request does not reopen settings after closing", async () => {
    const setExpanded = vi.fn();
    const props = {
      ...BASE,
      settingsRequest: 1,
      layout: TAB,
      view,
      setExpanded,
    };
    const { rerender } = render(<Overlay {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Close settings" }));
    rerender(<Overlay {...props} />);
    await waitFor(() => expect(screen.queryByRole("region", { name: "Settings" })).toBeNull());
  });

  it("the list header opens settings and takes the keyboard", async () => {
    const setExpanded = vi.fn();
    const onSettingsOpened = vi.fn();
    render(
      <Overlay
        {...BASE}
        onSettingsOpened={onSettingsOpened}
        layout={TAB}
        view={view}
        setExpanded={setExpanded}
      />,
    );
    openListAndSettle();
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.getByRole("region", { name: "Settings" })).not.toBeNull();
    await waitFor(() => expect(screen.queryByRole("region", { name: "Dorsal agents" })).toBeNull());
    expect(setExpanded).toHaveBeenLastCalledWith(true);
    expect(onSettingsOpened).toHaveBeenCalledTimes(1);
  });

  it("open-settings while the list is open switches to settings", async () => {
    const onSettingsOpened = vi.fn();
    const props = {
      ...BASE,
      onSettingsOpened,
      layout: TAB,
      view,
      setExpanded: () => undefined,
    };
    const { rerender } = render(<Overlay {...props} />);
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    rerender(<Overlay {...props} settingsRequest={1} />);
    expect(screen.getByRole("region", { name: "Settings" })).not.toBeNull();
    await waitFor(() => expect(screen.queryByRole("region", { name: "Dorsal agents" })).toBeNull());
    expect(onSettingsOpened).toHaveBeenCalledTimes(1);
  });

  it("draws one shape around every view", async () => {
    renderOverlay();
    expect(drawn().hasAttribute("data-interactive")).toBe(true);
    expect(drawn().contains(screen.getByRole("button", { name: /Show agents/ }))).toBe(true);
    openListAndSettle();
    expect(drawn().contains(screen.getByRole("region", { name: "Dorsal agents" }))).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(drawn().contains(screen.getByRole("region", { name: "Settings" }))).toBe(true);
    expect(document.querySelectorAll('[data-slot="shape"]')).toHaveLength(1);
  });

  it("clicking the shape while it opens reverses to the pill", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const setExpanded = vi.fn();
    renderOverlay({ setExpanded });
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    expect(setExpanded).toHaveBeenLastCalledWith(true);
    fireEvent.click(content());
    landCollapse();
    expect(setExpanded).toHaveBeenLastCalledWith(false);
    expect(setExpanded).toHaveBeenCalledTimes(2);
  });

  it("still collapses on a click on the shape's empty area while opening", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const setExpanded = vi.fn();
    renderOverlay({ setExpanded });
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    fireEvent.click(content());
    landCollapse();
    expect(setExpanded).toHaveBeenLastCalledWith(false);
  });

  it("fades the list out and holds its place until the conversation is ready", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const onChatOpen = vi.fn();
    const { rerender } = renderOverlay({ view: sessionView(), onChatOpen });
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    act(() => {
      vi.advanceTimersByTime(OPENED_MS);
    });
    fireEvent.click(screen.getByRole("listitem"));
    expect(onChatOpen).toHaveBeenLastCalledWith("session-k");
    expect(last("content").animate).toEqual({ opacity: 0, transition: COLLAPSE_CONTENT_FADE });
    act(() => {
      vi.advanceTimersByTime(COLLAPSE_CONTENT_MS);
    });
    expect(screen.queryByRole("region", { name: "Chat with checkout fix" })).toBeNull();
    expect(screen.getByRole("region", { name: "Dorsal agents" })).not.toBeNull();
    rerender(
      <Overlay
        {...BASE}
        layout={TAB}
        view={sessionView()}
        setExpanded={() => undefined}
        onChatOpen={onChatOpen}
        conversation={{
          status: "ready",
          turns: [{ role: "agent", text: "on it" }],
          limited: false,
          at: 1,
        }}
      />,
    );
    expect(screen.getByRole("region", { name: "Chat with checkout fix" })).not.toBeNull();
    expect(screen.getByText("on it")).not.toBeNull();
  });

  it("shows the chat anyway once the wait for the conversation runs out", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    renderOverlay({ view: sessionView() });
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    act(() => {
      vi.advanceTimersByTime(OPENED_MS);
    });
    fireEvent.click(screen.getByRole("listitem"));
    act(() => {
      vi.advanceTimersByTime(COLLAPSE_CONTENT_MS + CHAT_WAIT_MS - 1);
    });
    expect(screen.queryByRole("region", { name: "Chat with checkout fix" })).toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByRole("region", { name: "Chat with checkout fix" })).not.toBeNull();
  });

  it("opens a row's chat when clicked right after the overlay opens", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const setExpanded = vi.fn();
    renderOverlay({ view: sessionView(), setExpanded });
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    act(() => {
      vi.advanceTimersByTime(100);
    });
    fireEvent.click(screen.getByRole("listitem"));
    settleSwitch();
    expect(screen.getByRole("region", { name: "Chat with checkout fix" })).not.toBeNull();
    expect(setExpanded).not.toHaveBeenCalledWith(false);
  });

  it("lets Open in Orca right after opening reach the button", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const onOpen = vi.fn(async () => ({ ok: true as const }));
    renderOverlay({ view: sessionView(), onOpen });
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    act(() => {
      vi.advanceTimersByTime(100);
    });
    fireEvent.click(screen.getByRole("button", { name: "Open in Orca: checkout fix" }));
    expect(onOpen).toHaveBeenCalledWith("term_k");
  });

  it("does not run the clicked control while reversing the open", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const onSettingsOpened = vi.fn();
    renderOverlay({ onSettingsOpened });
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    fireEvent.click(content());
    expect(onSettingsOpened).not.toHaveBeenCalled();
  });

  it("clicks inside the list after the open finishes act normally", async () => {
    const setExpanded = vi.fn();
    renderOverlay({ setExpanded });
    openListAndSettle();
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.getByRole("region", { name: "Settings" })).not.toBeNull();
    expect(setExpanded).not.toHaveBeenCalledWith(false);
  });

  it("rechecks click-through under a still pointer while the chat opens, so Back is clickable", () => {
    vi.useFakeTimers({
      toFake: [
        "setTimeout",
        "clearTimeout",
        "requestAnimationFrame",
        "cancelAnimationFrame",
        "performance",
      ],
    });
    const setInteractive = vi.fn();
    const agent = {
      key: "back-test",
      state: "working" as const,
      failed: false,
      title: "checkout fix",
      repo: "api",
      worktree: "main",
      lastMessage: "",
      updatedAt: null,
      terminal: "term_k",
      sessionId: "session-k",
      menu: false,
      agent: "claude" as const,
    };
    renderOverlay({ view: { status: "ready", agents: [agent], at: 0 }, setInteractive });
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    act(() => {
      vi.advanceTimersByTime(OPENED_MS);
    });
    fireEvent.pointerMove(document.body, { clientX: 5, clientY: 5 });
    let clickedAt = Number.POSITIVE_INFINITY;
    Object.defineProperty(document, "elementFromPoint", {
      value: () =>
        performance.now() >= clickedAt + 16
          ? screen.queryByRole("button", { name: "Back to all agents" })
          : null,
      configurable: true,
    });
    try {
      fireEvent.click(screen.getByRole("listitem"));
      settleSwitch();
      clickedAt = performance.now();
      act(() => {
        vi.advanceTimersByTime(32);
      });
      expect(setInteractive).toHaveBeenLastCalledWith(true);
    } finally {
      Reflect.deleteProperty(document, "elementFromPoint");
    }
  });

  it("keeps the list mounted and fading until the content time, then shows the pill", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    renderOverlay();
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    fireEvent.click(screen.getByRole("button", { name: "Collapse to the tab" }));
    landCollapse(COLLAPSE_CONTENT_MS - 1);
    expect(screen.getByRole("region", { name: "Dorsal agents" })).not.toBeNull();
    const fade = last("content").animate as { opacity: number; transition: unknown };
    expect(fade.opacity).toBe(0);
    expect(fade.transition).toEqual(COLLAPSE_CONTENT_FADE);
    landCollapse(1);
    expect(screen.getByRole("button", { name: /Show agents/ })).not.toBeNull();
    const fades = (slotProps.get("content") ?? []).map(
      (props) => (props.animate as { transition: unknown }).transition,
    );
    expect(fades).toContainEqual(PILL_FADE_IN);
  });

  it("gives the keyboard back only after the shape lands", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const setExpanded = vi.fn();
    renderOverlay({ setExpanded });
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    fireEvent.click(screen.getByRole("button", { name: "Collapse to the tab" }));
    landCollapse(COLLAPSE_LAND_MS - 1);
    expect(setExpanded).not.toHaveBeenCalledWith(false);
    landCollapse(1);
    expect(setExpanded.mock.calls.filter(([expanded]) => expanded === false)).toHaveLength(1);
  });

  it("cancels a running collapse when the overlay reopens", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const setExpanded = vi.fn();
    const { rerender } = render(
      <Overlay {...BASE} layout={TAB} view={view} setExpanded={setExpanded} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    fireEvent.click(screen.getByRole("button", { name: "Collapse to the tab" }));
    landCollapse(100);
    rerender(
      <Overlay {...BASE} settingsRequest={1} layout={TAB} view={view} setExpanded={setExpanded} />,
    );
    landCollapse(COLLAPSE_LAND_MS * 2);
    expect(screen.getByRole("region", { name: "Settings" })).not.toBeNull();
    expect(setExpanded).not.toHaveBeenCalledWith(false);
  });

  it("cancels the keyboard release when the pill is clicked again before the shape lands", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const setExpanded = vi.fn();
    renderOverlay({ setExpanded });
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    fireEvent.click(screen.getByRole("button", { name: "Collapse to the tab" }));
    landCollapse(COLLAPSE_CONTENT_MS + 20);
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    landCollapse(COLLAPSE_LAND_MS * 2);
    expect(setExpanded).toHaveBeenLastCalledWith(true);
    expect(setExpanded).not.toHaveBeenCalledWith(false);
    expect(screen.getByRole("region", { name: "Dorsal agents" })).not.toBeNull();
  });

  it("clears collapse timers when the overlay hides", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const setExpanded = vi.fn();
    const { rerender } = render(
      <Overlay {...BASE} layout={TAB} view={view} setExpanded={setExpanded} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    fireEvent.click(screen.getByRole("button", { name: "Collapse to the tab" }));
    landCollapse(50);
    rerender(
      <Overlay
        {...BASE}
        visibility={{ visible: false, seq: 1 }}
        layout={TAB}
        view={view}
        setExpanded={setExpanded}
      />,
    );
    landCollapse(COLLAPSE_LAND_MS * 2);
    expect(setExpanded).not.toHaveBeenCalledWith(false);
    expect(screen.getByRole("region", { name: "Dorsal agents" })).not.toBeNull();
    expect((last("content").animate as { opacity: number }).opacity).toBe(1);
  });

  it("releases the keyboard at once when the overlay hides after the pill showed", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const setExpanded = vi.fn();
    const { rerender } = render(
      <Overlay {...BASE} layout={TAB} view={view} setExpanded={setExpanded} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    fireEvent.click(screen.getByRole("button", { name: "Collapse to the tab" }));
    landCollapse(COLLAPSE_CONTENT_MS + 20);
    rerender(
      <Overlay
        {...BASE}
        visibility={{ visible: false, seq: 1 }}
        layout={TAB}
        view={view}
        setExpanded={setExpanded}
      />,
    );
    expect(setExpanded).toHaveBeenLastCalledWith(false);
    landCollapse(COLLAPSE_LAND_MS * 2);
    expect(setExpanded.mock.calls.filter(([expanded]) => expanded === false)).toHaveLength(1);
  });

  it("collapses the same way from settings", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const setExpanded = vi.fn();
    const { rerender } = render(
      <Overlay {...BASE} layout={TAB} view={view} setExpanded={setExpanded} />,
    );
    rerender(
      <Overlay {...BASE} settingsRequest={1} layout={TAB} view={view} setExpanded={setExpanded} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Close settings" }));
    landCollapse(COLLAPSE_CONTENT_MS - 1);
    expect(screen.getByRole("region", { name: "Settings" })).not.toBeNull();
    expect(setExpanded).not.toHaveBeenCalledWith(false);
    landCollapse(1);
    expect(screen.getByRole("button", { name: /Show agents/ })).not.toBeNull();
    landCollapse(COLLAPSE_LAND_MS);
    expect(setExpanded).toHaveBeenLastCalledWith(false);
  });

  it("with Reduce Motion, fades the content and sizes the shape instantly", () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({
        matches: true,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      })),
    );
    try {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      const setExpanded = vi.fn();
      renderOverlay({ setExpanded });
      fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
      fireEvent.click(screen.getByRole("button", { name: "Collapse to the tab" }));
      landCollapse(COLLAPSE_CONTENT_MS - 1);
      const fade = last("content").animate as { opacity: number; transition: unknown };
      expect(fade.opacity).toBe(0);
      expect(fade.transition).toEqual(COLLAPSE_CONTENT_FADE);
      expect(shapeTransitions.at(-1)).toEqual(INSTANT);
      expect(setExpanded).not.toHaveBeenCalledWith(false);
      landCollapse(2);
      expect(setExpanded).toHaveBeenLastCalledWith(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("clips the shape's content without making it scrollable", () => {
    renderOverlay();
    const wrapper = content().parentElement as HTMLElement;
    expect(wrapper.classList.contains("overflow-clip")).toBe(true);
    expect(wrapper.classList.contains("overflow-hidden")).toBe(false);
  });

  it("fades out on relocate, reports relocated, and fades back in on the new layout", async () => {
    const onRelocated = vi.fn();
    const { rerender } = renderOverlay({ onRelocated });
    rerender(
      <Overlay
        {...BASE}
        layout={TAB}
        view={view}
        setExpanded={() => undefined}
        relocate={1}
        onRelocated={onRelocated}
      />,
    );
    await waitFor(() => expect(onRelocated).toHaveBeenCalledWith(1));
    expect(onRelocated).toHaveBeenCalledTimes(1);
    expect(relocating().style.opacity).toBe("0");
    rerender(
      <Overlay
        {...BASE}
        layout={{ ...TAB }}
        view={view}
        setExpanded={() => undefined}
        relocate={1}
        onRelocated={onRelocated}
      />,
    );
    await waitFor(() => expect(relocating().style.opacity).toBe("1"));
    expect(onRelocated).toHaveBeenCalledTimes(1);
  });

  it("fades back in when the new layout lands in the same commit as the relocate", async () => {
    const onRelocated = vi.fn();
    const { rerender } = renderOverlay({ onRelocated });
    rerender(
      <Overlay
        {...BASE}
        layout={{ ...TAB }}
        view={view}
        setExpanded={() => undefined}
        relocate={1}
        onRelocated={onRelocated}
      />,
    );
    await waitFor(() => expect(onRelocated).toHaveBeenCalledWith(1));
    await waitFor(() => expect(relocating().style.opacity).toBe("1"));
    expect(onRelocated).toHaveBeenCalledTimes(1);
  });

  it("fades back in after the deadline when no layout arrives", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const onRelocated = vi.fn();
    const { rerender } = renderOverlay({ onRelocated });
    rerender(
      <Overlay
        {...BASE}
        layout={TAB}
        view={view}
        setExpanded={() => undefined}
        relocate={1}
        onRelocated={onRelocated}
      />,
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    });
    expect(onRelocated).toHaveBeenCalledWith(1);
    expect(relocating().style.opacity).toBe("0");
    await act(async () => {
      vi.advanceTimersByTime(RELOCATE_DEADLINE_MS);
      await Promise.resolve();
    });
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    });
    expect(relocating().style.opacity).toBe("1");
  });

  it("closes with the undelayed close spring", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    renderOverlay();
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    fireEvent.click(screen.getByRole("button", { name: "Collapse to the tab" }));
    landCollapse();
    expect(shapeTransitions.at(-1)).toEqual(CLOSE_SPRING);
  });

  it("reverses an open with no delay", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    renderOverlay();
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    fireEvent.click(content());
    landCollapse();
    expect(shapeTransitions.at(-1)).toEqual(CLOSE_SPRING);
  });

  it("layout children use the shape's transition", async () => {
    renderOverlay({ layout: TAB });
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    for (const fillet of lastTwo("fillet")) expect(fillet.transition).toEqual(OPEN_SPRING);
    expect(last("content").transition).toEqual(OPEN_SPRING);
    fireEvent.click(screen.getByRole("button", { name: "Collapse to the tab" }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Dorsal agents" })).toBeNull());
    for (const fillet of lastTwo("fillet")) expect(fillet.transition).toEqual(CLOSE_SPRING);
    expect(last("content").transition).toEqual(CLOSE_SPRING);
  });

  it("Reduce Motion makes every layout child instant", () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({
        matches: true,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      })),
    );
    try {
      renderOverlay({ layout: TAB });
      fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
      for (const fillet of lastTwo("fillet")) expect(fillet.transition).toEqual(INSTANT);
      expect(last("content").transition).toEqual(INSTANT);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("Reduce Motion collapses with an instant shape, fillets and content", async () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({
        matches: true,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      })),
    );
    try {
      renderOverlay({ layout: TAB });
      fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
      fireEvent.click(screen.getByRole("button", { name: "Collapse to the tab" }));
      await waitFor(() =>
        expect(screen.queryByRole("region", { name: "Dorsal agents" })).toBeNull(),
      );
      expect(shapeTransitions.at(-1)).toEqual(INSTANT);
      for (const fillet of lastTwo("fillet")) expect(fillet.transition).toEqual(INSTANT);
      expect(last("content").transition).toEqual(INSTANT);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("closing settings collapses with the undelayed close spring", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const setExpanded = vi.fn();
    const { rerender } = render(
      <Overlay {...BASE} layout={TAB} view={view} setExpanded={setExpanded} />,
    );
    rerender(
      <Overlay {...BASE} settingsRequest={1} layout={TAB} view={view} setExpanded={setExpanded} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Close settings" }));
    landCollapse();
    expect(shapeTransitions.at(-1)).toEqual(CLOSE_SPRING);
  });

  it("the pill content fades in with the collapse", async () => {
    renderOverlay();
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    const fade = () => (last("content").animate as { transition: unknown }).transition;
    expect(fade()).toEqual(FADE_IN);
    fireEvent.click(screen.getByRole("button", { name: "Collapse to the tab" }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Dorsal agents" })).toBeNull());
    expect(fade()).toEqual(PILL_FADE_IN);
  });

  it("notch fillets stay mounted and only fade", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    renderOverlay({ layout: NOTCH });
    expect(document.querySelectorAll('[data-slot="fillet"]').length).toBe(2);
    for (const fillet of lastTwo("fillet")) {
      expect((fillet.animate as { opacity: number }).opacity).toBe(0);
      expect(fillet.initial).toBe(false);
    }
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    for (const fillet of lastTwo("fillet")) {
      expect((fillet.animate as { opacity: number }).opacity).toBe(1);
      expect((fillet.animate as { transition: unknown }).transition).toEqual(FILLET_FADE_IN);
      expect(fillet.exit).toBeUndefined();
    }
    fireEvent.click(screen.getByRole("button", { name: "Collapse to the tab" }));
    landCollapse();
    for (const fillet of lastTwo("fillet")) {
      expect((fillet.animate as { opacity: number }).opacity).toBe(0);
      expect((fillet.animate as { transition: unknown }).transition).toEqual(FADE_OUT);
    }
    expect(document.querySelectorAll('[data-slot="fillet"]').length).toBe(2);
  });

  it("the corner capsule has no fillets", () => {
    renderOverlay({ layout: CAPSULE });
    fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
    expect(document.querySelectorAll('[data-slot="fillet"]').length).toBe(0);
  });

  it("does not report a relocation after unmounting", async () => {
    const onRelocated = vi.fn();
    const { rerender, unmount } = renderOverlay({ onRelocated });
    rerender(
      <Overlay
        {...BASE}
        layout={TAB}
        view={view}
        setExpanded={() => undefined}
        relocate={1}
        onRelocated={onRelocated}
      />,
    );
    unmount();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(onRelocated).not.toHaveBeenCalled();
  });

  it("switches the shape to instant size changes when Reduce Motion turns on while it runs", () => {
    const listeners = new Set<(event: { matches: boolean }) => void>();
    const query = {
      matches: false,
      addEventListener: (_type: string, listener: (event: { matches: boolean }) => void) => {
        listeners.add(listener);
      },
      removeEventListener: (_type: string, listener: (event: { matches: boolean }) => void) => {
        listeners.delete(listener);
      },
    };
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => query),
    );
    try {
      renderOverlay();
      fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
      expect(shapeTransitions.at(-1)).toEqual(OPEN_SPRING);
      act(() => {
        query.matches = true;
        for (const listener of listeners) listener({ matches: true });
      });
      expect(shapeTransitions.at(-1)).toEqual(INSTANT);
      act(() => {
        query.matches = false;
        for (const listener of listeners) listener({ matches: false });
      });
      expect(shapeTransitions.at(-1)).toEqual(OPEN_SPRING);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("grows from the top right in the corner", () => {
    renderOverlay({ layout: CAPSULE });
    expect(drawn().style.transformOrigin).toContain("right");
    cleanup();
    renderOverlay({ layout: TAB });
    expect(drawn().style.transformOrigin).not.toContain("right");
  });

  describe("chat", () => {
    let counter = 0;
    let chatView: AgentsView;

    beforeEach(() => {
      counter += 1;
      chatView = {
        status: "ready",
        agents: [
          {
            key: `chat-${counter}`,
            state: "working",
            failed: false,
            title: "checkout fix",
            repo: "api",
            worktree: "main",
            lastMessage: "",
            updatedAt: null,
            terminal: "term_k",
            sessionId: "session-k",
            menu: false,
            agent: "claude",
          },
        ],
        at: 0,
      };
    });

    async function openChat(props: Props = {}) {
      const utils = renderOverlay({ view: chatView, ...props });
      fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, OPENED_MS));
      });
      fireEvent.click(screen.getByRole("listitem"));
      await screen.findByRole("region", { name: /^Chat with / });
      return utils;
    }

    function listViewport(): HTMLElement {
      const root = screen
        .getByRole("region", { name: "Dorsal agents" })
        .querySelector('[data-slot="scroll-area"]');
      return root?.firstElementChild as HTMLElement;
    }

    async function openChatWithScroll(top: number) {
      const utils = renderOverlay({ view: chatView });
      fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, OPENED_MS));
      });
      const viewport = listViewport();
      viewport.scrollTop = top;
      fireEvent.scroll(viewport);
      fireEvent.click(screen.getByRole("listitem"));
      await screen.findByRole("region", { name: /^Chat with / });
      return utils;
    }

    it("the chat view gets a reply box for its agent", async () => {
      await openChat();
      expect(screen.getByRole("textbox", { name: "Reply to checkout fix" })).not.toBeNull();
    });

    it("restores replies in the same chat when a limit clears and Orca assigns a new terminal key", async () => {
      if (chatView.status !== "ready" || !chatView.agents[0]) throw new Error("missing fixture");
      const original = chatView.agents[0];
      const limited: AgentRow = {
        ...original,
        state: "rate-limited",
        failed: true,
        terminal: null,
        rateLimit: { message: "Resets at 11 pm" },
      };
      const replies = createReplyStore(async () => ({ ok: true as const }));
      const onOpen = vi.fn(async () => ({ ok: true as const }));
      const { rerender } = await openChat({
        view: { status: "ready", agents: [limited], at: 1 },
        replies,
        onOpen,
      });
      expect(screen.queryByRole("textbox")).toBeNull();
      const restored = { ...original, key: "term_resumed", terminal: "term_resumed" };
      rerender(
        <Overlay
          {...BASE}
          layout={TAB}
          setExpanded={() => undefined}
          view={{ status: "ready", agents: [restored], at: 2 }}
          replies={replies}
          onOpen={onOpen}
        />,
      );
      fireEvent.change(screen.getByRole("textbox", { name: "Reply to checkout fix" }), {
        target: { value: "Continue" },
      });
      expect(replies.get("term_resumed").draft).toBe("Continue");
      fireEvent.click(screen.getByRole("button", { name: "Open in Orca" }));
      expect(onOpen).toHaveBeenCalledWith("term_resumed");
      rerender(
        <Overlay
          {...BASE}
          layout={TAB}
          setExpanded={() => undefined}
          view={{
            status: "ready",
            agents: [{ ...restored, sessionId: "different-session" }],
            at: 3,
          }}
          replies={replies}
          onOpen={onOpen}
        />,
      );
      expect(screen.queryByRole("textbox")).toBeNull();
    });

    it("keeps chat below the camera and reserves the same space from the conversation viewport", async () => {
      await openChat({ layout: NOTCH });
      const chat = screen.getByRole("region", { name: "Chat with checkout fix" });
      expect(contentInset(chat)).toBe(32);
      expect(scrollHeightLimit(chat)).toBe(317);
    });

    it("a draft survives going back to the list and into the chat again", async () => {
      const replies = createReplyStore(async () => ({ ok: true as const }));
      await openChat({ replies });
      fireEvent.change(screen.getByRole("textbox", { name: "Reply to checkout fix" }), {
        target: { value: "round on the total" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Back to all agents" }));
      await waitFor(() =>
        expect(screen.queryByRole("region", { name: "Chat with checkout fix" })).toBeNull(),
      );
      await waitFor(() => expect(screen.getByRole("listitem")).not.toBeNull());
      fireEvent.click(screen.getByRole("listitem"));
      const field = await screen.findByRole("textbox", { name: "Reply to checkout fix" });
      expect((field as HTMLTextAreaElement).value).toBe("round on the total");
    });

    it("opening a row shows the chat and reports the session", async () => {
      const onChatOpen = vi.fn();
      const setExpanded = vi.fn();
      await openChat({ onChatOpen, setExpanded });
      expect(screen.getByRole("region", { name: "Chat with checkout fix" })).not.toBeNull();
      expect(onChatOpen).toHaveBeenCalledTimes(1);
      expect(onChatOpen).toHaveBeenLastCalledWith("session-k");
      expect(setExpanded).not.toHaveBeenCalledWith(false);
    });

    it("shows the conversation it is given", async () => {
      await openChat({
        conversation: {
          status: "ready",
          turns: [{ role: "agent", text: "all done" }],
          limited: false,
          at: 1,
        },
      });
      expect(screen.getByText("all done")).not.toBeNull();
    });

    it("Back returns to the list and closes the conversation", async () => {
      const onChatOpen = vi.fn();
      await openChat({ onChatOpen });
      fireEvent.click(screen.getByRole("button", { name: "Back to all agents" }));
      expect(onChatOpen).toHaveBeenLastCalledWith("session-k");
      await waitFor(() => expect(onChatOpen).toHaveBeenLastCalledWith(null));
      await waitFor(() =>
        expect(screen.queryByRole("region", { name: "Chat with checkout fix" })).toBeNull(),
      );
      expect(screen.getByRole("region", { name: "Dorsal agents" })).not.toBeNull();
    });

    it("collapsing from the list after the chat fades first, then shows the pill", async () => {
      const setExpanded = vi.fn();
      await openChat({ setExpanded });
      fireEvent.click(screen.getByRole("button", { name: "Back to all agents" }));
      await waitFor(() =>
        expect(screen.getByRole("region", { name: "Dorsal agents" })).not.toBeNull(),
      );
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      fireEvent.click(screen.getByRole("button", { name: "Collapse to the tab" }));
      landCollapse(COLLAPSE_CONTENT_MS - 1);
      expect(screen.getByRole("region", { name: "Dorsal agents" })).not.toBeNull();
      landCollapse(COLLAPSE_LAND_MS);
      expect(setExpanded).toHaveBeenLastCalledWith(false);
    });

    it("Escape in the chat returns to the list, not the pill", async () => {
      const setExpanded = vi.fn();
      await openChat({ setExpanded });
      fireEvent.keyDown(screen.getByRole("region", { name: "Chat with checkout fix" }), {
        key: "Escape",
      });
      await waitFor(() =>
        expect(screen.queryByRole("region", { name: "Chat with checkout fix" })).toBeNull(),
      );
      expect(screen.getByRole("region", { name: "Dorsal agents" })).not.toBeNull();
      expect(setExpanded).not.toHaveBeenCalledWith(false);
    });

    it("returns to the same list scroll after the chat", async () => {
      await openChatWithScroll(120);
      fireEvent.keyDown(screen.getByRole("region", { name: "Chat with checkout fix" }), {
        key: "Escape",
      });
      await waitFor(() =>
        expect(screen.getByRole("region", { name: "Dorsal agents" })).not.toBeNull(),
      );
      expect(listViewport().scrollTop).toBe(120);
      fireEvent.click(screen.getByRole("button", { name: "Collapse to the tab" }));
      await waitFor(() =>
        expect(screen.queryByRole("region", { name: "Dorsal agents" })).toBeNull(),
      );
      fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
      await waitFor(() =>
        expect(screen.getByRole("region", { name: "Dorsal agents" })).not.toBeNull(),
      );
      expect(listViewport().scrollTop).toBe(0);
    });

    it("returns to the list on Back right after the chat opens, 20 times in a row", async () => {
      const setExpanded = vi.fn();
      renderOverlay({ view: chatView, setExpanded });
      fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, OPENED_MS));
      });
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      for (let round = 0; round < 20; round += 1) {
        fireEvent.click(screen.getByRole("listitem"));
        settleSwitch();
        if (round % 2 === 1) landCollapse(100);
        fireEvent.click(screen.getByRole("button", { name: "Back to all agents" }));
        settleSwitch();
        expect(screen.getByRole("region", { name: "Dorsal agents" })).not.toBeNull();
      }
      expect(setExpanded).not.toHaveBeenCalledWith(false);
    });

    it("returns to the list on Escape mid-transition", async () => {
      const setExpanded = vi.fn();
      await openChat({ setExpanded });
      fireEvent.keyDown(screen.getByRole("region", { name: "Chat with checkout fix" }), {
        key: "Escape",
      });
      await screen.findByRole("region", { name: "Dorsal agents" });
      expect(setExpanded).not.toHaveBeenCalledWith(false);
    });

    it("opens a row's chat when its preview text is clicked within 100 ms of opening", () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      const base = chatView.status === "ready" ? chatView.agents[0] : undefined;
      if (!base) throw new Error("no agent");
      const withPreview: AgentsView = {
        status: "ready",
        agents: [{ ...base, lastMessage: "Rounding the checkout total" }],
        at: 0,
      };
      renderOverlay({ view: withPreview });
      fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
      landCollapse(50);
      const [preview] = screen.getAllByText("Rounding the checkout total");
      if (!preview) throw new Error("no preview");
      fireEvent.click(preview);
      settleSwitch();
      expect(screen.getByRole("region", { name: "Chat with checkout fix" })).not.toBeNull();
    });

    it("closes the conversation when the overlay hides", async () => {
      const onChatOpen = vi.fn();
      const { rerender } = await openChat({ onChatOpen });
      rerender(
        <Overlay
          {...BASE}
          layout={TAB}
          view={chatView}
          setExpanded={() => undefined}
          onChatOpen={onChatOpen}
          visibility={{ visible: false, seq: 1 }}
        />,
      );
      endTransition(shape(), "opacity");
      expect(onChatOpen).toHaveBeenLastCalledWith(null);
    });

    it("keeps showing the agent after it leaves the list", async () => {
      const { rerender } = await openChat();
      rerender(
        <Overlay
          {...BASE}
          layout={TAB}
          view={{ status: "ready", agents: [], at: 1 }}
          setExpanded={() => undefined}
        />,
      );
      expect(screen.getByRole("region", { name: "Chat with checkout fix" })).not.toBeNull();
    });

    it("a row without a session does not open chat", () => {
      const onChatOpen = vi.fn();
      renderOverlay({ onChatOpen });
      openListAndSettle();
      fireEvent.click(screen.getByRole("listitem"));
      expect(screen.queryByRole("region", { name: /Chat with/ })).toBeNull();
      expect(onChatOpen).not.toHaveBeenCalled();
    });
  });

  describe("nudge", () => {
    const asking: AgentRow = {
      key: "q",
      state: "needs-you",
      failed: false,
      title: "checkout fix",
      repo: "api",
      worktree: "main",
      lastMessage: "Which migration should I keep?",
      updatedAt: 1000,
      terminal: "term_q",
      sessionId: null,
      menu: false,
      agent: "claude",
    };
    const askingView: AgentsView = { status: "ready", agents: [asking], at: 5000 };
    const nudge = { agent: asking, id: "q:1000" };

    function nudged(props: Props = {}) {
      return renderOverlay({ view: askingView, nudge, ...props });
    }

    const nudgeRegion = () => screen.queryByRole("region", { name: "Dorsal nudge" });

    it("shows the nudge and question below the camera when an agent needs you", async () => {
      nudged({ layout: NOTCH });
      const region = await screen.findByRole("region", { name: "Dorsal nudge" });
      expect(contentInset(region)).toBe(32);
      expect(region.contains(screen.getByText("Which migration should I keep?"))).toBe(true);
    });

    it("shows the same nudge again after the overlay hides and reappears", async () => {
      const { container, rerender } = nudged();
      await waitFor(() => expect(nudgeRegion()).not.toBeNull());
      const props = { ...BASE, layout: TAB, view: askingView, nudge, setExpanded: () => undefined };
      rerender(<Overlay {...props} visibility={{ visible: false, seq: 1 }} />);
      const frame = container.querySelector('[data-slot="frame"]');
      if (!frame) throw new Error("no frame");
      endTransition(frame, "opacity");
      await waitFor(() => expect(nudgeRegion()).toBeNull());
      rerender(<Overlay {...props} visibility={{ visible: true, seq: 2 }} />);
      await waitFor(() => expect(nudgeRegion()).not.toBeNull());
      expect(pulseGate.start).toHaveBeenCalledTimes(1);
      expect(nudgeRegion()?.querySelector("[data-gesture]")).toBeNull();
    });

    it("the nudge gets a reply box for its agent", async () => {
      const replies = createReplyStore(async () => ({ ok: true as const }));
      nudged({ replies });
      await waitFor(() => expect(nudgeRegion()).not.toBeNull());
      const field = screen.getByRole("textbox", { name: "Reply to checkout fix" });
      fireEvent.change(field, { target: { value: "keep the new one" } });
      expect(replies.get("q").draft).toBe("keep the new one");
    });

    it("leaving the nudge with the keyboard held releases it", async () => {
      const setKeyboard = vi.fn();
      nudged({ setKeyboard });
      await waitFor(() => expect(nudgeRegion()).not.toBeNull());
      fireEvent.pointerDown(screen.getByRole("textbox", { name: "Reply to checkout fix" }));
      expect(setKeyboard).toHaveBeenLastCalledWith(true);
      fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
      await waitFor(() => expect(nudgeRegion()).toBeNull());
      await waitFor(() => expect(setKeyboard).toHaveBeenLastCalledWith(false));
      expect(setKeyboard).toHaveBeenCalledTimes(2);
    });

    it("the nudge going away with the keyboard held releases it", async () => {
      const setKeyboard = vi.fn();
      const { rerender } = nudged({ setKeyboard });
      await waitFor(() => expect(nudgeRegion()).not.toBeNull());
      fireEvent.pointerDown(screen.getByRole("textbox", { name: "Reply to checkout fix" }));
      rerender(
        <Overlay
          {...BASE}
          layout={TAB}
          view={askingView}
          setExpanded={() => undefined}
          setKeyboard={setKeyboard}
          nudge={null}
        />,
      );
      await waitFor(() => expect(nudgeRegion()).toBeNull());
      expect(setKeyboard).toHaveBeenLastCalledWith(false);
    });

    it("does not release a keyboard it never took", async () => {
      const setKeyboard = vi.fn();
      nudged({ setKeyboard });
      await waitFor(() => expect(nudgeRegion()).not.toBeNull());
      fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
      await waitFor(() => expect(nudgeRegion()).toBeNull());
      expect(setKeyboard).not.toHaveBeenCalled();
    });

    it("shows the nudge with no pulse when Reduce Motion is on", async () => {
      stubReduce(true);
      nudged();
      await waitFor(() => expect(nudgeRegion()).not.toBeNull());
      expect(screen.getByText("Which migration should I keep?")).not.toBeNull();
      expect(pulseGate.start).not.toHaveBeenCalled();
      expect(document.querySelector("[data-gesture]")).toBeNull();
    });

    it("opens the nudge quietly if Reduce Motion turns on during the pulse", async () => {
      const change = stubReduce(false);
      pulseGate.hold = true;
      nudged();
      expect(pulseGate.start).toHaveBeenCalledOnce();
      act(() => change(true));
      expect(pulseGate.cancel).toHaveBeenCalledOnce();
      expect(nudgeRegion()).not.toBeNull();
      await act(async () => pulseGate.release?.());
      act(() => change(false));
      expect(nudgeRegion()?.querySelector("[data-gesture]")).toBeNull();
      expect(pulseGate.start).toHaveBeenCalledOnce();
    });

    it("pulses the pill three times over 1.8 seconds before Skim breaches inside the nudge", async () => {
      pulseGate.hold = true;
      const { container } = nudged();
      expect(pulseGate.start).toHaveBeenCalledWith(
        container.querySelector('[data-slot="pulse"]'),
        { scale: PULSE.scale },
        PULSE.transition,
      );
      expect(nudgeRegion()).toBeNull();
      expect(screen.getByRole("button", { name: /Show agents/ })).not.toBeNull();
      expect(container.querySelector('[data-gesture="breach"]')).toBeNull();
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      await act(async () => pulseGate.release?.());
      const mascot = nudgeRegion()?.querySelector('[data-slot="mascot"]');
      expect(mascot?.getAttribute("data-gesture")).toBe("breach");
      act(() => {
        vi.advanceTimersByTime(SKIM_MOTION.breach.duration * 1000 - 1);
      });
      expect(mascot?.getAttribute("data-gesture")).toBe("breach");
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(mascot?.getAttribute("data-gesture")).toBeNull();
      expect(nudgeRegion()).not.toBeNull();
    });

    it("deduplicates the pulse and breach on repeat questions and remembers the breach across remounts", async () => {
      const { rerender, unmount } = nudged();
      await waitFor(() =>
        expect(nudgeRegion()?.querySelector('[data-gesture="breach"]')).toBeTruthy(),
      );
      const current = nudgeRegion()?.querySelector('[data-slot="mascot"]');
      const update = (notification: typeof nudge | null) =>
        rerender(
          <Overlay
            {...BASE}
            layout={TAB}
            view={{ ...askingView, at: 2 } as AgentsView}
            setExpanded={() => undefined}
            nudge={notification}
          />,
        );
      update(nudge);
      expect(nudgeRegion()?.querySelector('[data-slot="mascot"]')).toBe(current);
      update(null);
      await waitFor(() => expect(nudgeRegion()).toBeNull());
      update(nudge);
      await waitFor(() => expect(nudgeRegion()).not.toBeNull());
      expect(nudgeRegion()?.querySelector("[data-gesture]")).toBeNull();
      expect(pulseGate.start).toHaveBeenCalledTimes(1);
      unmount();
      nudged();
      await waitFor(() => expect(nudgeRegion()).not.toBeNull());
      expect(nudgeRegion()?.querySelector("[data-gesture]")).toBeNull();
    });

    it.each([
      { enabled: false, still: false },
      { enabled: true, still: true },
    ])(
      "keeps the pulse, question and reply with Skim enabled=$enabled and still=$still",
      async ({ enabled, still }) => {
        nudged({
          appearance: {
            ...DEFAULT_APPEARANCE,
            skim: { ...DEFAULT_APPEARANCE.skim, enabled, still },
          },
        });
        await waitFor(() => expect(nudgeRegion()).not.toBeNull());
        expect(Boolean(nudgeRegion()?.querySelector('[data-slot="mascot"]'))).toBe(enabled);
        expect(nudgeRegion()?.querySelector("[data-gesture]")).toBeNull();
        expect(screen.getByRole("textbox", { name: "Reply to checkout fix" })).not.toBeNull();
        expect(pulseGate.start).toHaveBeenCalledTimes(1);
      },
    );

    it("showing the nudge never calls setExpanded", async () => {
      const setExpanded = vi.fn();
      nudged({ setExpanded });
      await waitFor(() => expect(nudgeRegion()).not.toBeNull());
      expect(setExpanded).not.toHaveBeenCalled();
    });

    it("Dismiss shrinks back to the pill and calls onDismissNudge", async () => {
      const setExpanded = vi.fn();
      const onDismissNudge = vi.fn();
      nudged({ setExpanded, onDismissNudge });
      await waitFor(() => expect(nudgeRegion()).not.toBeNull());
      fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
      expect(onDismissNudge).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(nudgeRegion()).toBeNull());
      expect(screen.getByRole("button", { name: /Show agents/ })).not.toBeNull();
      expect(setExpanded).not.toHaveBeenCalled();
    });

    it("dismissing the nudge fades the content, then shows the pill", async () => {
      const onDismissNudge = vi.fn();
      nudged({ onDismissNudge });
      await waitFor(() => expect(nudgeRegion()).not.toBeNull());
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
      landCollapse(COLLAPSE_CONTENT_MS - 1);
      expect(nudgeRegion()).not.toBeNull();
      expect((last("content").animate as { opacity: number }).opacity).toBe(0);
      landCollapse(1);
      expect(screen.getByRole("button", { name: /Show agents/ })).not.toBeNull();
      expect(onDismissNudge).toHaveBeenCalledTimes(1);
    });

    it("dismissing the nudge closes with the undelayed spring", async () => {
      nudged();
      await waitFor(() => expect(nudgeRegion()).not.toBeNull());
      fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, COLLAPSE_CONTENT_MS + 50));
      });
      expect(shapeTransitions.at(-1)).toEqual(CLOSE_SPRING);
    });

    it("Show in list marks the agent seen, opens the list and focuses that row", async () => {
      const setExpanded = vi.fn();
      const onSeen = vi.fn();
      const onDismissNudge = vi.fn();
      nudged({ setExpanded, onSeen, onDismissNudge });
      await waitFor(() => expect(nudgeRegion()).not.toBeNull());
      fireEvent.click(screen.getByRole("button", { name: "Show in list" }));
      expect(onSeen).toHaveBeenCalledWith(asking);
      expect(onDismissNudge).toHaveBeenCalledTimes(1);
      expect(setExpanded).toHaveBeenCalledWith(true);
      await waitFor(() => expect(screen.getByRole("listitem")).toBe(document.activeElement));
    });

    it("clears the nudge back to the pill when nudge becomes null", async () => {
      const setExpanded = vi.fn();
      const { rerender } = nudged({ setExpanded });
      await waitFor(() => expect(nudgeRegion()).not.toBeNull());
      rerender(
        <Overlay {...BASE} layout={TAB} view={askingView} setExpanded={setExpanded} nudge={null} />,
      );
      await waitFor(() => expect(nudgeRegion()).toBeNull());
      expect(screen.getByRole("button", { name: /Show agents/ })).not.toBeNull();
      expect(setExpanded).not.toHaveBeenCalled();
    });

    it("does not open the nudge while hidden", async () => {
      nudged({ visibility: { visible: false, seq: 1 } });
      await act(async () => undefined);
      expect(nudgeRegion()).toBeNull();
      expect(pulseGate.start).not.toHaveBeenCalled();
      expect(document.querySelector("[data-gesture]")).toBeNull();
      expect(screen.getByRole("button", { name: /Show agents/ })).not.toBeNull();
    });

    it("cancels the pulse when the user dismisses the pending nudge by opening the list", async () => {
      pulseGate.hold = true;
      const onDismissNudge = vi.fn();
      nudged({ onDismissNudge });
      expect(pulseGate.start).toHaveBeenCalledTimes(1);
      fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
      expect(onDismissNudge).toHaveBeenCalledTimes(1);
      expect(pulseGate.cancel).toHaveBeenCalledOnce();
      await act(async () => pulseGate.release?.());
      expect(nudgeRegion()).toBeNull();
      expect(screen.getByRole("region", { name: "Dorsal agents" })).not.toBeNull();
    });

    it("leaves the list open when a new question arrives while reading", async () => {
      const { rerender } = renderOverlay();
      fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
      await screen.findByRole("region", { name: "Dorsal agents" });
      rerender(
        <Overlay
          {...BASE}
          layout={TAB}
          view={askingView}
          setExpanded={() => undefined}
          nudge={nudge}
        />,
      );
      expect(nudgeRegion()).toBeNull();
      expect(screen.getByRole("region", { name: "Dorsal agents" })).not.toBeNull();
    });
  });

  describe("selection prompt", () => {
    const waiting: AgentRow = {
      key: "k",
      state: "needs-you",
      failed: false,
      title: "checkout fix",
      repo: "api",
      worktree: "main",
      lastMessage: "Which colour?",
      updatedAt: 1,
      terminal: "term_k",
      sessionId: "s-k",
      menu: true,
      agent: "claude",
    };
    const viewAt = (updatedAt: number): AgentsView => ({
      status: "ready",
      agents: [{ ...waiting, updatedAt }],
      at: updatedAt,
    });
    const pick = vi.fn(async () => ({ ok: true as const }));

    function overlayAt(updatedAt: number, setExpanded: () => void, props: Props = {}) {
      return (
        <Overlay
          {...BASE}
          layout={TAB}
          view={viewAt(updatedAt)}
          setExpanded={setExpanded}
          {...props}
        />
      );
    }

    async function openWaitingChat(props: Props = {}) {
      const setExpanded = vi.fn();
      const utils = render(overlayAt(1, setExpanded, props));
      fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, OPENED_MS));
      });
      fireEvent.click(screen.getByRole("listitem"));
      await screen.findByRole("region", { name: "Chat with checkout fix" });
      return { ...utils, setExpanded };
    }

    function repoll(rerender: (ui: ReactElement) => void, setExpanded: () => void, props: Props) {
      for (let updatedAt = 2; updatedAt <= 7; updatedAt += 1) {
        rerender(overlayAt(updatedAt, setExpanded, props));
      }
    }

    it("the list stays open while a waiting agent changes every poll", () => {
      const setExpanded = vi.fn();
      const { rerender } = render(overlayAt(1, setExpanded));
      fireEvent.click(screen.getByRole("button", { name: /Show agents/ }));
      repoll(rerender, setExpanded, {});
      expect(setExpanded.mock.calls).toEqual([[true]]);
      expect(screen.getByRole("region", { name: "Dorsal agents" })).not.toBeNull();
    });

    it("the chat shows Answer in Orca for a prompt Dorsal cannot answer", async () => {
      const props: Props = { menu: { view: { status: "none" }, pick }, menuAnswers: true };
      const { rerender, setExpanded } = await openWaitingChat(props);
      expect(screen.getByRole("button", { name: "Answer in Orca" })).not.toBeNull();
      repoll(rerender, setExpanded, props);
      expect(setExpanded.mock.calls).toEqual([[true]]);
      expect(screen.getByRole("button", { name: "Answer in Orca" })).not.toBeNull();
    });

    it("the chat shows menu answers for a single-select prompt", async () => {
      const props: Props = {
        menu: {
          view: {
            status: "ready",
            menu: {
              question: "Which colour?",
              options: [{ key: "1", label: "Green", detail: "" }],
              signature: "sig",
            },
          },
          pick,
        },
        menuAnswers: true,
      };
      await openWaitingChat(props);
      fireEvent.click(screen.getByRole("button", { name: "Answer Green" }));
      expect(pick).toHaveBeenCalledWith("1", "sig");
    });

    it("the nudge shows Answer in Orca for a waiting agent", async () => {
      const setExpanded = vi.fn();
      renderOverlay({
        view: viewAt(1),
        nudge: { agent: waiting, id: "k:1" },
        setExpanded,
      });
      await screen.findByRole("region", { name: "Dorsal nudge" });
      expect(screen.getByRole("button", { name: "Answer in Orca" })).not.toBeNull();
      expect(setExpanded).not.toHaveBeenCalled();
    });
  });
});

describe("loops", () => {
  it("runs loops while visible", () => {
    stubReduce(false);
    renderOverlay();
    expect(shape().hasAttribute("data-loops")).toBe(true);
    expect(shape().style.getPropertyValue("--loop-spin")).toBe("1s");
  });

  it("stops loops while hidden", () => {
    stubReduce(false);
    renderOverlay({ visibility: { visible: false, seq: 1 } });
    expect(shape().hasAttribute("data-loops")).toBe(false);
  });

  it("stops and restarts loops as the overlay hides and shows", () => {
    stubReduce(false);
    const { rerender } = renderOverlay({ visibility: { visible: true, seq: 1 } });
    expect(shape().hasAttribute("data-loops")).toBe(true);
    rerender(
      <Overlay
        {...BASE}
        layout={TAB}
        view={view}
        setExpanded={() => undefined}
        visibility={{ visible: false, seq: 2 }}
      />,
    );
    expect(shape().hasAttribute("data-loops")).toBe(false);
    rerender(
      <Overlay
        {...BASE}
        layout={TAB}
        view={view}
        setExpanded={() => undefined}
        visibility={{ visible: true, seq: 3 }}
      />,
    );
    expect(shape().hasAttribute("data-loops")).toBe(true);
  });

  it("stops loops under Reduce Motion", () => {
    stubReduce(true);
    renderOverlay();
    expect(shape().hasAttribute("data-loops")).toBe(false);
  });

  it("stops loops when Reduce Motion turns on", () => {
    const change = stubReduce(false);
    renderOverlay();
    expect(shape().hasAttribute("data-loops")).toBe(true);
    act(() => change(true));
    expect(shape().hasAttribute("data-loops")).toBe(false);
  });
});
