import { useJavaScriptAnimations } from "../test/motion";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MotionGlobalConfig } from "motion/react";
import type { ElementType } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { AgentRow, AgentsView } from "../../../shared/agents";
import type { Layout } from "../../../shared/layout";
import { INSTANT, OPEN_SPRING } from "../../../shared/motion";
import { AgentList } from "./AgentList";

const stateMarkSpy = vi.hoisted(() => vi.fn());

const rowProps = vi.hoisted(
  () => [] as { transition: unknown; initial: unknown; animate: unknown; layoutId: unknown }[],
);

vi.mock("motion/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("motion/react")>();
  const { createElement, forwardRef } = await import("react");
  const Li = actual.motion.li as ElementType;
  const Recording = forwardRef<HTMLLIElement, Record<string, unknown>>((props, ref) => {
    rowProps.push({
      transition: props.transition,
      initial: props.initial,
      animate: props.animate,
      layoutId: props.layoutId,
    });
    return createElement(Li, { ...props, ref });
  });
  const motion = new Proxy(actual.motion, {
    get: (target, key) => (key === "li" ? Recording : Reflect.get(target, key)),
  });
  return { ...actual, motion };
});

vi.mock("@/components/StateMark", async () => {
  const actual =
    await vi.importActual<typeof import("@/components/StateMark")>("@/components/StateMark");
  return {
    ...actual,
    StateMark: (props: Parameters<typeof actual.StateMark>[0]) => {
      stateMarkSpy(props.kind);
      return actual.StateMark(props);
    },
  };
});

useJavaScriptAnimations();

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});

const TAB: Layout = { anchor: "menu-bar", shape: "tab", maxHeight: 600, notch: null };
const CAPSULE: Layout = { anchor: "corner", shape: "capsule", maxHeight: 944, notch: null };

afterEach(() => {
  cleanup();
  stateMarkSpy.mockClear();
});

const AT = 1_800_000_000_000;

function row(overrides: Partial<AgentRow> & Pick<AgentRow, "key" | "state">): AgentRow {
  return {
    failed: false,
    title: `title ${overrides.key}`,
    repo: "api",
    worktree: "checkout-fix",
    lastMessage: `message ${overrides.key}`,
    updatedAt: AT - 4 * 60_000,
    terminal: `term_${overrides.key}`,
    sessionId: `session_${overrides.key}`,
    menu: false,
    agent: "claude",
    ...overrides,
  };
}

function ready(...agents: AgentRow[]): Extract<AgentsView, { status: "ready" }> {
  return { status: "ready", agents, at: AT };
}

function scrollViewport(container: HTMLElement): HTMLElement {
  const root = container.querySelector('[data-slot="scroll-area"]');
  return root?.firstElementChild as HTMLElement;
}

const noOpen = async () => ({ ok: true as const });

const noClose = async () => ({ ok: true as const });

const noChat = () => undefined;
const noSeen = () => undefined;

const mixed = ready(
  row({ key: "d1", state: "done" }),
  row({ key: "w1", state: "working" }),
  row({ key: "n1", state: "needs-you" }),
  row({ key: "n2", state: "needs-you" }),
);

describe("AgentList", () => {
  it("renders groups in the order Needs you, Working, Done and hides empty groups", () => {
    render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={mixed}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(["Needs you 2", "Working 1", "Done 1"]);
    cleanup();
    render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={ready(row({ key: "w1", state: "working" }))}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Working 1",
    ]);
  });

  it("fades rows out bottom first when leaving", () => {
    rowProps.length = 0;
    render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={ready(
          row({ key: "n1", state: "needs-you" }),
          row({ key: "w1", state: "working" }),
          row({ key: "d1", state: "done" }),
        )}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
        leaving
      />,
    );
    const delayOf = (key: string) => {
      const props = rowProps.findLast((entry) => entry.layoutId === key);
      const animate = props?.animate as { opacity: number; transition: { delay: number } };
      expect(animate.opacity).toBe(0);
      return animate.transition.delay;
    };
    expect(delayOf("d1")).toBe(0);
    expect(delayOf("w1")).toBeCloseTo(0.02, 10);
    expect(delayOf("n1")).toBeCloseTo(0.04, 10);
  });

  it("fades already-mounted rows when leaving starts", () => {
    rowProps.length = 0;
    const view = ready(
      row({ key: "n1", state: "needs-you" }),
      row({ key: "w1", state: "working" }),
      row({ key: "d1", state: "done" }),
    );
    const list = (leaving: boolean) => (
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={view}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
        leaving={leaving}
      />
    );
    const { rerender } = render(list(false));
    rerender(list(true));
    const delayOf = (key: string) => {
      const props = rowProps.findLast((entry) => entry.layoutId === key);
      const animate = props?.animate as { opacity: number; transition: { delay: number } };
      expect(animate.opacity).toBe(0);
      return animate.transition.delay;
    };
    expect(delayOf("d1")).toBe(0);
    expect(delayOf("w1")).toBeCloseTo(0.02, 10);
    expect(delayOf("n1")).toBeCloseTo(0.04, 10);
  });

  describe("with eleven agents", () => {
    const eleven = ready(
      row({ key: "n1", state: "needs-you" }),
      ...["w1", "w2", "w3"].map((key) => row({ key, state: "working" as const })),
      ...["d1", "d2", "d3", "d4", "d5", "d6", "d7"].map((key) =>
        row({ key, state: "done" as const }),
      ),
    );

    function renderEleven(focusKey: string | null = null) {
      return render(
        <AgentList
          onSeen={noSeen}
          onOpen={noOpen}
          onClose={noClose}
          onChat={noChat}
          layout={TAB}
          view={eleven}
          focusKey={focusKey}
          onCollapse={() => undefined}
          onOpenSettings={() => undefined}
        />,
      );
    }

    it("shows the header and its collapse button with 11 agents", () => {
      const { container } = renderEleven();
      expect(screen.getByRole("button", { name: "Collapse to the tab" })).not.toBeNull();
      expect(screen.getByRole("button", { name: "Settings" })).not.toBeNull();
      const header = container.querySelector("header") as HTMLElement;
      const area = container.querySelector('[data-slot="scroll-area"]') as HTMLElement;
      expect(header.compareDocumentPosition(area) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("shows every group's heading, the first included", () => {
      renderEleven();
      expect(screen.getByRole("heading", { name: "Needs you 1" })).not.toBeNull();
      expect(screen.getByRole("heading", { name: "Working 3" })).not.toBeNull();
      expect(screen.getByRole("heading", { name: "Done 7" })).not.toBeNull();
    });

    it("focuses the list without scrolling any ancestor", () => {
      const focus = vi.spyOn(HTMLElement.prototype, "focus");
      try {
        renderEleven();
        expect(focus).toHaveBeenCalledWith({ preventScroll: true });
        for (const call of focus.mock.calls) expect(call[0]).toEqual({ preventScroll: true });
      } finally {
        focus.mockRestore();
      }
    });

    it("reveals a focused row inside the list only", () => {
      const scrollIntoView = vi.fn();
      Object.defineProperty(Element.prototype, "scrollIntoView", {
        value: scrollIntoView,
        configurable: true,
      });
      const sizes = { offsetTop: 500, offsetHeight: 40, clientHeight: 100 };
      for (const [name, value] of Object.entries(sizes)) {
        Object.defineProperty(HTMLElement.prototype, name, {
          get(this: HTMLElement) {
            return this.tagName === "LI" || name === "clientHeight" ? value : 0;
          },
          configurable: true,
        });
      }
      try {
        const { container } = renderEleven("d7");
        expect(scrollIntoView).not.toHaveBeenCalled();
        expect(scrollViewport(container).scrollTop).toBe(440);
      } finally {
        Reflect.deleteProperty(Element.prototype, "scrollIntoView");
        for (const name of Object.keys(sizes)) {
          Reflect.deleteProperty(HTMLElement.prototype, name);
        }
      }
    });

    it("does not scroll when the focused row has no offset parent", () => {
      const sizes = { offsetTop: 500, offsetHeight: 40, clientHeight: 100 };
      for (const [name, value] of Object.entries(sizes)) {
        Object.defineProperty(HTMLElement.prototype, name, {
          get(this: HTMLElement) {
            return this.tagName === "LI" || name === "clientHeight" ? value : 0;
          },
          configurable: true,
        });
      }
      Object.defineProperty(HTMLElement.prototype, "offsetParent", {
        get: () => null,
        configurable: true,
      });
      try {
        const { container } = renderEleven("d7");
        expect(scrollViewport(container).scrollTop).toBe(0);
      } finally {
        for (const name of [...Object.keys(sizes), "offsetParent"]) {
          Reflect.deleteProperty(HTMLElement.prototype, name);
        }
      }
    });
  });

  it("shows a Markdown preview as plain text", () => {
    const message =
      "**#21 done:** run `pnpm check`, see [the PR](https://x.y/1)\n\n| a | b |\n| - | - |\n| c | d |";
    const { container } = render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={ready(row({ key: "w1", state: "working", lastMessage: message }))}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    const text = container.querySelector("p")?.textContent ?? "";
    expect(text).toContain("#21 done: run pnpm check, see the PR a b c d");
    for (const mark of ["**", "`", "](", "|"]) expect(text).not.toContain(mark);
  });

  it("shows a needs-you row's trailing question whole, below a one-line context", () => {
    const lastMessage =
      "I ran the whole suite and two auth tests failed after the token change. Should I fix the auth tests or skip them for now?";
    render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={ready(row({ key: "n1", state: "needs-you", lastMessage }))}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    const item = screen.getByRole("listitem");
    const target = document.getElementById(
      item.getAttribute("aria-describedby") ?? "",
    ) as HTMLElement;
    const question = within(target).getByText("Should I fix the auth tests or skip them for now?");
    expect(question.className).not.toContain("line-clamp");
    const context = within(target).getByText(
      "I ran the whole suite and two auth tests failed after the token change.",
    );
    expect(context.className).toContain("line-clamp-1");
    expect(target.textContent).toBe(lastMessage);
    const sheen = item.querySelector('[data-slot="shine"] p');
    expect(sheen?.innerHTML).toBe(target.innerHTML);
  });

  it("renders no preview paragraph when the message has no text", () => {
    const { container } = render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={ready(row({ key: "d1", state: "done", lastMessage: "" }))}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    expect(container.querySelector("li p")).toBeNull();
  });

  it("orders the groups Needs you, Your turn, Working, Done", () => {
    render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={ready(
          row({ key: "d1", state: "done" }),
          row({ key: "w1", state: "working" }),
          row({ key: "t1", state: "your-turn" }),
          row({ key: "n1", state: "needs-you" }),
        )}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(["Needs you 1", "Your turn 1", "Working 1", "Done 1"]);
  });

  describe("seen", () => {
    const turn = row({ key: "t1", state: "your-turn" });

    function renderTurn(onSeen: (agent: AgentRow) => void, focusKey?: string | null) {
      render(
        <AgentList
          onSeen={onSeen}
          focusKey={focusKey}
          onOpen={noOpen}
          onClose={noClose}
          onChat={noChat}
          layout={TAB}
          view={ready(turn, row({ key: "w1", state: "working" }))}
          onCollapse={() => undefined}
          onOpenSettings={() => undefined}
        />,
      );
    }

    it("clicking a row marks it seen", () => {
      const onSeen = vi.fn();
      renderTurn(onSeen);
      fireEvent.click(screen.getAllByRole("listitem")[0] as HTMLElement);
      expect(onSeen).toHaveBeenCalledWith(turn);
    });

    it("Enter on a focused row marks it seen", () => {
      const onSeen = vi.fn();
      renderTurn(onSeen);
      fireEvent.keyDown(screen.getAllByRole("listitem")[0] as HTMLElement, { key: "Enter" });
      expect(onSeen).toHaveBeenCalledWith(turn);
    });

    it("Space on a focused row marks it seen", () => {
      const onSeen = vi.fn();
      renderTurn(onSeen);
      fireEvent.keyDown(screen.getAllByRole("listitem")[0] as HTMLElement, { key: " " });
      expect(onSeen).toHaveBeenCalledWith(turn);
    });

    it("Open in Orca does not mark the row seen from the list", () => {
      const onSeen = vi.fn();
      renderTurn(onSeen);
      fireEvent.click(screen.getByRole("button", { name: "Open in Orca: title t1" }));
      fireEvent.keyDown(screen.getByRole("button", { name: "Open in Orca: title t1" }), {
        key: "Enter",
      });
      expect(onSeen).not.toHaveBeenCalled();
    });

    it("focusKey focuses that row when the list opens", () => {
      renderTurn(vi.fn(), "t1");
      expect(document.activeElement).toBe(screen.getAllByRole("listitem")[0]);
    });

    it("without a focusKey the section takes focus", () => {
      renderTurn(vi.fn());
      expect(document.activeElement).toBe(screen.getByRole("region", { name: "Dorsal agents" }));
    });
  });

  it("each row shows title, repo · worktree, time and the last message", () => {
    render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={ready(row({ key: "a", state: "working" }))}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    const item = screen.getByRole("listitem");
    expect(item.textContent).toContain("title a");
    expect(item.textContent).toContain("api · checkout-fix");
    expect(item.textContent).toContain("4m");
    expect(item.textContent).toContain("message a");
    expect(screen.getByRole("listitem", { name: "title a working api · checkout-fix 4m" })).toBe(
      item,
    );
  });

  it("a row's description is its last message", () => {
    render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={ready(row({ key: "a", state: "working" }))}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    const item = screen.getByRole("listitem");
    const describedBy = item.getAttribute("aria-describedby");
    expect(describedBy).not.toBeNull();
    const target = document.getElementById(describedBy ?? "")?.cloneNode(true) as HTMLElement;
    for (const hidden of target.querySelectorAll('[aria-hidden="true"]')) hidden.remove();
    expect(target.textContent).toBe("message a");
    expect(item.hasAttribute("aria-label")).toBe(false);
    expect(item.getAttribute("aria-labelledby")?.split(" ")).not.toContain(describedBy);
  });

  it("rows draw a solid focus ring", () => {
    render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={mixed}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    const classes = screen.getAllByRole("listitem").map((item) => item.className.split(" "));
    for (const list of classes) {
      expect(list).toContain("focus-visible:outline-solid");
      expect(list).toContain("outline-hidden");
      expect(list).not.toContain("outline-none");
    }
    const panel = screen.getByRole("region", { name: "Dorsal agents" });
    expect(panel.className.split(" ")).not.toContain("outline-none");
  });

  it("drops the time clause from the row label without a timestamp", () => {
    render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={ready(row({ key: "a", state: "needs-you", updatedAt: null }))}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    expect(
      screen.getByRole("listitem", { name: "title a needs you api · checkout-fix" }),
    ).not.toBeNull();
  });

  it("every row is focusable", () => {
    render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={mixed}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    for (const item of screen.getAllByRole("listitem")) expect(item.tabIndex).toBe(0);
  });

  it("a failed run shows the crossed ring", () => {
    render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={ready(row({ key: "f", state: "done", failed: true }))}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    const item = screen.getByRole("listitem");
    expect(item.querySelector('[data-mark="failed"]')).not.toBeNull();
    expect(item.getAttribute("aria-labelledby")).not.toBeNull();
    expect(screen.getByRole("listitem", { name: /failed/ })).toBe(item);
  });

  it("shows No agents running in Orca when empty", () => {
    render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={ready()}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    expect(screen.getByText("No agents running in Orca")).not.toBeNull();
  });

  it("shows Loading agents… while loading", () => {
    render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={{ status: "loading" }}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    expect(screen.getByText("Loading agents…")).not.toBeNull();
  });

  it("shows Orca isn't running", () => {
    render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={{ status: "orca-not-running", message: "Orca isn't running" }}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    expect(screen.getByText("Orca isn't running")).not.toBeNull();
    expect(screen.getByText("Dorsal checks again every few seconds")).not.toBeNull();
  });

  it("shows the not-installed hint", () => {
    render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={{ status: "orca-not-running", message: "Orca CLI not found" }}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    expect(screen.getByText("Orca CLI not found")).not.toBeNull();
    expect(screen.getByText("Install Orca, or set ORCA_CLI_PATH")).not.toBeNull();
    expect(screen.queryByText("Dorsal checks again every few seconds")).toBeNull();
  });

  it("shows Can't read Orca with the message", () => {
    render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={{ status: "error", message: "Orca timed out" }}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    expect(screen.getByText("Can't read Orca")).not.toBeNull();
    expect(screen.getByText("Orca timed out")).not.toBeNull();
  });

  it("Escape and the Collapse to the tab button call onCollapse", () => {
    const onCollapse = vi.fn();
    render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={mixed}
        onCollapse={onCollapse}
        onOpenSettings={() => undefined}
      />,
    );
    fireEvent.keyDown(screen.getAllByRole("listitem")[0] as HTMLElement, { key: "Escape" });
    expect(onCollapse).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Collapse to the tab" }));
    expect(onCollapse).toHaveBeenCalledTimes(2);
  });

  it("the header has a Settings button", () => {
    const onOpenSettings = vi.fn();
    render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={mixed}
        onCollapse={() => undefined}
        onOpenSettings={onOpenSettings}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it("ignores other keys", () => {
    const onCollapse = vi.fn();
    render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={mixed}
        onCollapse={onCollapse}
        onOpenSettings={() => undefined}
      />,
    );
    fireEvent.keyDown(screen.getAllByRole("listitem")[0] as HTMLElement, { key: "a" });
    expect(onCollapse).not.toHaveBeenCalled();
  });

  it("Escape collapses when focus is on the body", () => {
    const onCollapse = vi.fn();
    render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={mixed}
        onCollapse={onCollapse}
        onOpenSettings={() => undefined}
      />,
    );
    (document.activeElement as HTMLElement | null)?.blur();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onCollapse).toHaveBeenCalledTimes(1);
  });

  it("Escape collapses after the focused row is removed", () => {
    const onCollapse = vi.fn();
    const { rerender } = render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={mixed}
        onCollapse={onCollapse}
        onOpenSettings={() => undefined}
      />,
    );
    (screen.getAllByRole("listitem")[0] as HTMLElement).focus();
    rerender(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={{ status: "orca-not-running", message: "Orca isn't running" }}
        onCollapse={onCollapse}
        onOpenSettings={() => undefined}
      />,
    );
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onCollapse).toHaveBeenCalledTimes(1);
  });

  it("other keys do nothing", () => {
    const onCollapse = vi.fn();
    render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={mixed}
        onCollapse={onCollapse}
        onOpenSettings={() => undefined}
      />,
    );
    fireEvent.keyDown(document.body, { key: "a" });
    expect(onCollapse).not.toHaveBeenCalled();
  });

  it("the listener is removed on unmount", () => {
    const onCollapse = vi.fn();
    const { unmount } = render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={mixed}
        onCollapse={onCollapse}
        onOpenSettings={() => undefined}
      />,
    );
    unmount();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onCollapse).not.toHaveBeenCalled();
  });

  it("Tab moves through every row in order", () => {
    render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={mixed}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    const region = screen.getByRole("region", { name: "Dorsal agents" });
    const stops = Array.from(region.querySelectorAll<HTMLElement>("[tabindex='0'], button"));
    const items = within(region).getAllByRole("listitem");
    expect(stops).toEqual([
      screen.getByRole("button", { name: "Settings" }),
      screen.getByRole("button", { name: "Collapse to the tab" }),
      ...items.flatMap((item) => [
        item,
        within(item).getByRole("button", { name: /^Open in Orca/ }),
        within(item).getByRole("button", { name: /^Close agent:/ }),
      ]),
    ]);
    expect(items.map((item) => item.textContent?.includes("title"))).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect(items.map((item) => item.querySelector('[id$="-title"]')?.textContent)).toEqual([
      "title n1",
      "title n2",
      "title w1",
      "title d1",
    ]);
    for (const stop of stops) {
      stop.focus();
      expect(document.activeElement).toBe(stop);
    }
  });

  it("the body is capped by the layout's maxHeight", () => {
    const { container } = render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={{ ...TAB, maxHeight: 500 }}
        view={mixed}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    const body = scrollViewport(container);
    expect(body.style.maxHeight).toBe("420px");
    cleanup();
    const capsule = render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={{ ...CAPSULE, maxHeight: 500 }}
        view={mixed}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    const capsuleBody = scrollViewport(capsule.container);
    expect(capsuleBody.style.maxHeight).toBe("404px");
  });

  it("leaves room for the header, padding and shadow inside the window in every layout", () => {
    const layouts: { layout: Layout; inset: number }[] = [
      {
        layout: { anchor: "menu-bar", shape: "notch", maxHeight: 589, notch: null },
        inset: 0,
      },
      { layout: { ...TAB, maxHeight: 600 }, inset: 0 },
      { layout: { ...CAPSULE, maxHeight: 886 }, inset: 16 },
    ];
    for (const { layout, inset } of layouts) {
      const { container } = render(
        <AgentList
          onSeen={noSeen}
          onOpen={noOpen}
          onClose={noClose}
          onChat={noChat}
          layout={layout}
          view={mixed}
          onCollapse={() => undefined}
          onOpenSettings={() => undefined}
        />,
      );
      const body = Number.parseFloat(scrollViewport(container).style.maxHeight);
      expect(body + 44 + 12 + 24 + inset).toBeLessThanOrEqual(layout.maxHeight);
      cleanup();
    }
  });

  it("draws no background, blur, radius, shadow or fillets of its own", () => {
    render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={CAPSULE}
        view={mixed}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    const classes = screen.getByRole("region", { name: "Dorsal agents" }).className.split(" ");
    expect(classes).toContain("w-[400px]");
    expect(classes).toContain("text-text-1");
    for (const name of classes) {
      expect(name).not.toMatch(/^(bg-|backdrop-|rounded|shadow|before:|after:)/);
    }
  });

  it("scrolls the body in the shared scroll area", () => {
    render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={mixed}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    const region = screen.getByRole("region", { name: "Dorsal agents" });
    expect(region.querySelector('[data-slot="scroll-area"]')).not.toBeNull();
  });

  it("lets message text be selected", () => {
    render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={ready(row({ key: "a", state: "working" }))}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    const message = document.querySelector('p[id$="-message"]');
    expect(message?.textContent).toContain("message a");
    expect(message?.classList.contains("select-text")).toBe(true);
  });

  describe("row updates", () => {
    function renderView(view: AgentsView) {
      return (
        <AgentList
          onSeen={noSeen}
          onOpen={noOpen}
          onClose={noClose}
          onChat={noChat}
          layout={TAB}
          view={view}
          onCollapse={() => undefined}
          onOpenSettings={() => undefined}
        />
      );
    }

    const first = ready(row({ key: "a", state: "working" }), row({ key: "b", state: "needs-you" }));

    it("does not re-render rows when the same snapshot arrives again", () => {
      const { rerender } = render(renderView({ ...first, at: 60_000 + AT }));
      const before = stateMarkSpy.mock.calls.length;
      expect(before).toBeGreaterThan(0);
      const copy = ready(...first.agents.map((agent) => ({ ...agent })));
      rerender(renderView({ ...copy, at: 61_000 + AT }));
      expect(stateMarkSpy.mock.calls.length).toBe(before);
    });

    it("re-renders only the row whose message changed", () => {
      const { rerender } = render(renderView(first));
      const before = stateMarkSpy.mock.calls.length;
      const changed = ready(
        ...first.agents.map((agent, index) =>
          index === 0 ? { ...agent, lastMessage: "new words" } : { ...agent },
        ),
      );
      rerender(renderView(changed));
      expect(stateMarkSpy.mock.calls.length).toBe(before + 1);
      const item = screen.getByRole("listitem", { description: "new words" });
      expect(item.querySelector('[data-slot="shine"]')?.textContent).toBe("new words");
      expect(screen.getAllByText("new words")).toHaveLength(2);
    });

    it("shows the provider notice and skips unchanged polls for pane-only limited rows", () => {
      const rateLimit = { message: "Usage resets at 18:00 UTC." };
      const openPane = { worktreeId: "wt", paneKey: "pane" };
      const limited = row({
        key: "limited",
        state: "rate-limited",
        failed: true,
        terminal: null,
        openPane,
        rateLimit,
      });
      const { rerender } = render(renderView(ready(limited)));
      expect(screen.getByRole("heading", { name: "Limit reached 1" })).not.toBeNull();
      const item = screen.getByRole("listitem", {
        name: /limit reached/,
        description: rateLimit.message,
      });
      expect(item.querySelector('[data-mark="rate-limited"]')).not.toBeNull();
      expect(within(item).getByRole("button", { name: "View chat: title limited" })).not.toBeNull();
      expect(item.querySelector('[data-slot="shine"]')?.textContent).toBe(rateLimit.message);
      expect(
        item.querySelector('[data-slot="shine"]')?.classList.contains("group-hover:block"),
      ).toBe(true);
      const before = stateMarkSpy.mock.calls.length;
      rerender(
        renderView(ready({ ...limited, rateLimit: { ...rateLimit }, openPane: { ...openPane } })),
      );
      expect(stateMarkSpy.mock.calls.length).toBe(before);
      rerender(
        renderView(ready({ ...limited, rateLimit: { message: "Usage resets at 19:00 UTC." } })),
      );
      expect(screen.getByRole("listitem", { description: "Usage resets at 19:00 UTC." })).toBe(
        item,
      );
    });

    it("keeps the previous completion visible below a shared account notice", () => {
      const agent = row({
        key: "shipped",
        state: "rate-limited",
        lastMessage: "Issue #40 shipped.",
        rateLimit: {
          source: "shared-account",
          message: "Shared Claude account limit · resets 11pm (Asia/Manila)",
        },
      });
      render(renderView(ready(agent)));
      const item = screen.getByRole("listitem", { description: agent.rateLimit?.message ?? "" });
      expect(within(item).getByText("Issue #40 shipped.")).not.toBeNull();
    });

    it("re-renders a row when any agent field changes", () => {
      const { rerender } = render(renderView(first));
      const before = stateMarkSpy.mock.calls.length;
      rerender(
        renderView(
          ready(
            ...first.agents.map((agent, index) =>
              index === 0 ? { ...agent, terminal: "term_other" } : { ...agent },
            ),
          ),
        ),
      );
      expect(stateMarkSpy.mock.calls.length).toBe(before + 1);
      rerender(
        renderView(
          ready(
            ...first.agents.map((agent, index) =>
              index === 0 ? { ...agent, terminal: "term_other", repo: "web" } : { ...agent },
            ),
          ),
        ),
      );
      expect(stateMarkSpy.mock.calls.length).toBe(before + 2);
    });

    it("a row that moves group does not fade in again", async () => {
      MotionGlobalConfig.skipAnimations = false;
      try {
        const { rerender } = render(renderView(ready(row({ key: "a", state: "working" }))));
        await waitFor(() =>
          expect(Number(screen.getByRole("listitem").style.opacity || 1)).toBe(1),
        );
        rerender(
          renderView(ready(row({ key: "a", state: "done" }), row({ key: "b", state: "done" }))),
        );
        for (const item of screen.getAllByRole("listitem")) {
          expect(Number(item.style.opacity || 1)).toBe(1);
        }
      } finally {
        MotionGlobalConfig.skipAnimations = true;
      }
    });

    it("drops row slides and the entrance offset under Reduce Motion", () => {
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
        rowProps.length = 0;
        render(renderView(first));
        expect(rowProps.at(-1)?.transition).toEqual(OPEN_SPRING);
        expect(rowProps.at(-1)?.initial).toEqual({ opacity: 0, y: 4 });
        rowProps.length = 0;
        act(() => {
          query.matches = true;
          for (const listener of listeners) listener({ matches: true });
        });
        expect(rowProps.length).toBeGreaterThan(0);
        expect(rowProps.at(-1)?.transition).toEqual(INSTANT);
        cleanup();
        rowProps.length = 0;
        render(renderView(first));
        expect(rowProps.at(-1)?.transition).toEqual(INSTANT);
        expect(rowProps.at(-1)?.initial).toEqual({ opacity: 0 });
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("skips the entrance stagger when told to", () => {
      rowProps.length = 0;
      render(
        <AgentList
          layout={TAB}
          view={first}
          entrance={false}
          onCollapse={() => undefined}
          onOpenSettings={() => undefined}
          onOpen={noOpen}
          onClose={noClose}
          onSeen={noSeen}
          onChat={noChat}
        />,
      );
      expect(rowProps.length).toBeGreaterThan(0);
      for (const props of rowProps) expect(props.initial).toBe(false);
      cleanup();
      rowProps.length = 0;
      render(renderView(first));
      expect(rowProps.at(-1)?.initial).toEqual({ opacity: 0, y: 4 });
    });

    it("keeps a row's key when it moves to another group", () => {
      const { rerender } = render(renderView(ready(row({ key: "a", state: "working" }))));
      expect(screen.queryByText(/^Working/)).not.toBeNull();
      rerender(renderView(ready(row({ key: "a", state: "done" }))));
      expect(screen.queryByText(/^Done/)).not.toBeNull();
      expect(screen.queryByText(/^Working/)).toBeNull();
    });
  });

  describe("Open in Orca", () => {
    function renderRow(
      agent: AgentRow,
      onOpen: (terminal: string) => Promise<{ ok: true } | { ok: false; message: string }>,
    ) {
      render(
        <AgentList
          onSeen={noSeen}
          layout={TAB}
          view={ready(agent)}
          onCollapse={() => undefined}
          onOpenSettings={() => undefined}
          onOpen={onOpen}
          onClose={noClose}
          onChat={noChat}
        />,
      );
    }

    const one = row({ key: "a", state: "working", terminal: "term_a" });

    it("shows Open in Orca for each row", () => {
      renderRow(one, noOpen);
      const button = screen.getByRole("button", { name: "Open in Orca: title a" });
      expect(screen.getByRole("listitem").classList.contains("group")).toBe(true);
      const wrapper = button.parentElement;
      for (const name of [
        "opacity-0",
        "group-hover:opacity-100",
        "group-focus-within:opacity-100",
        "absolute",
        "motion-reduce:transition-none",
      ]) {
        expect(wrapper?.classList.contains(name)).toBe(true);
      }
    });

    it("hides the time while the action shows", () => {
      renderRow(one, noOpen);
      const time = screen.getByText("4m");
      expect(time.classList.contains("group-hover:invisible")).toBe(true);
      expect(time.classList.contains("group-focus-within:invisible")).toBe(true);
    });

    it("opens the agent's terminal on click", () => {
      const onOpen = vi.fn(noOpen);
      renderRow(one, onOpen);
      fireEvent.click(screen.getByRole("button", { name: "Open in Orca: title a" }));
      expect(onOpen).toHaveBeenCalledTimes(1);
      expect(onOpen).toHaveBeenCalledWith("term_a");
    });

    it("opens with Enter from the keyboard", () => {
      renderRow(one, noOpen);
      const button = screen.getByRole("button", { name: "Open in Orca: title a" });
      expect(button.tagName).toBe("BUTTON");
      expect(button.getAttribute("type")).toBe("button");
      expect(button.getAttribute("aria-disabled")).not.toBe("true");
    });

    it("ignores a second click while opening", () => {
      const onOpen = vi.fn(() => new Promise<never>(() => undefined));
      renderRow(one, onOpen);
      const button = screen.getByRole("button", { name: "Open in Orca: title a" });
      fireEvent.click(button);
      fireEvent.click(button);
      expect(onOpen).toHaveBeenCalledTimes(1);
      expect(button.getAttribute("aria-disabled")).toBe("true");
    });

    it("shows an inline error with a retry", async () => {
      const onOpen = vi
        .fn<(terminal: string) => Promise<{ ok: true } | { ok: false; message: string }>>()
        .mockResolvedValueOnce({ ok: false, message: "terminal_handle_stale" })
        .mockResolvedValueOnce({ ok: true });
      renderRow(one, onOpen);
      fireEvent.click(screen.getByRole("button", { name: "Open in Orca: title a" }));
      expect(
        await screen.findByText("Couldn't open in Orca: terminal_handle_stale"),
      ).not.toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Retry" }));
      await waitFor(() => expect(screen.queryByText(/Couldn't open in Orca/)).toBeNull());
      expect(onOpen).toHaveBeenCalledTimes(2);
    });

    it("keeps focus on Retry while retrying", async () => {
      const onOpen = vi
        .fn<(terminal: string) => Promise<{ ok: true } | { ok: false; message: string }>>()
        .mockResolvedValueOnce({ ok: false, message: "x" })
        .mockImplementationOnce(() => new Promise<never>(() => undefined));
      renderRow(one, onOpen);
      fireEvent.click(screen.getByRole("button", { name: "Open in Orca: title a" }));
      const retry = await screen.findByRole("button", { name: "Retry" });
      retry.focus();
      fireEvent.click(retry);
      const after = screen.getByRole("button", { name: "Retry" });
      expect(after).toBe(retry);
      expect(after.getAttribute("aria-disabled")).toBe("true");
      expect(document.activeElement).toBe(after);
    });

    it("hides Retry once the agent has no terminal", async () => {
      const onOpen = vi
        .fn<(terminal: string) => Promise<{ ok: true } | { ok: false; message: string }>>()
        .mockResolvedValueOnce({ ok: false, message: "x" });
      const view = (terminal: string | null) => (
        <AgentList
          onSeen={noSeen}
          layout={TAB}
          view={ready(row({ key: "a", state: "working", terminal }))}
          onCollapse={() => undefined}
          onOpenSettings={() => undefined}
          onOpen={onOpen}
          onClose={noClose}
          onChat={noChat}
        />
      );
      const { rerender } = render(view("term_a"));
      fireEvent.click(screen.getByRole("button", { name: "Open in Orca: title a" }));
      expect(await screen.findByRole("button", { name: "Retry" })).not.toBeNull();
      rerender(view(null));
      expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    });

    it("switches between chat and terminal actions on the same row as handles change", () => {
      const agent = row({ key: "a", state: "working", terminal: null });
      const props = {
        onSeen: noSeen,
        layout: TAB,
        onCollapse: () => undefined,
        onOpenSettings: () => undefined,
        onOpen: noOpen,
        onClose: noClose,
        onChat: noChat,
      };
      const { rerender } = render(<AgentList {...props} view={ready(agent)} />);
      const item = screen.getByRole("listitem");
      expect(within(item).getByRole("button", { name: "Chat: title a" })).not.toBeNull();
      rerender(<AgentList {...props} view={ready({ ...agent, terminal: "term_a" })} />);
      expect(screen.getByRole("listitem")).toBe(item);
      expect(within(item).getByRole("button", { name: "Open in Orca: title a" })).not.toBeNull();
      expect(within(item).queryByRole("button", { name: "Chat: title a" })).toBeNull();
      rerender(<AgentList {...props} view={ready(agent)} />);
      expect(within(item).getByRole("button", { name: "Chat: title a" })).not.toBeNull();
      rerender(<AgentList {...props} view={ready({ ...agent, sessionId: null })} />);
      expect(within(item).getByRole("button", { name: "Copy title: title a" })).not.toBeNull();
    });
    it("marks the action busy while opening", () => {
      renderRow(one, () => new Promise<never>(() => undefined));
      const button = screen.getByRole("button", { name: "Open in Orca: title a" });
      fireEvent.click(button);
      expect(button.getAttribute("aria-busy")).toBe("true");
    });

    it("clamps a long error", async () => {
      renderRow(
        one,
        vi.fn(() => Promise.resolve({ ok: false as const, message: "long" })),
      );
      fireEvent.click(screen.getByRole("button", { name: "Open in Orca: title a" }));
      const text = await screen.findByText("Couldn't open in Orca: long");
      expect(text.classList.contains("line-clamp-2")).toBe(true);
    });

    it("shows the error when opening throws", async () => {
      const onOpen = vi.fn(() => Promise.reject(new Error("boom")));
      renderRow(one, onOpen);
      fireEvent.click(screen.getByRole("button", { name: "Open in Orca: title a" }));
      expect(await screen.findByText("Couldn't open in Orca: boom")).not.toBeNull();
    });
  });

  describe("Open chat", () => {
    function renderChatRow(
      agent: AgentRow,
      props: {
        onChat?: (key: string) => void;
        onSeen?: (agent: AgentRow) => void;
        onOpen?: (terminal: string) => Promise<{ ok: true } | { ok: false; message: string }>;
        onRename?: (key: string, title: string) => Promise<{ ok: true }>;
        initialScrollTop?: number;
        onScrollTopChange?: (top: number) => void;
      } = {},
    ) {
      return render(
        <AgentList
          layout={TAB}
          view={ready(agent)}
          onCollapse={() => undefined}
          onOpenSettings={() => undefined}
          onOpen={props.onOpen ?? noOpen}
          onClose={noClose}
          onChat={props.onChat ?? noChat}
          onRename={props.onRename}
          onSeen={props.onSeen ?? noSeen}
          initialScrollTop={props.initialScrollTop}
          onScrollTopChange={props.onScrollTopChange}
        />,
      );
    }

    const one = row({ key: "a", state: "working" });

    it("opens a pane by row key and preserves keyboard access to chat without terminal actions", async () => {
      const agent = { ...one, terminal: null, openPane: { worktreeId: "wt", paneKey: "pane" } };
      const onOpen = vi.fn(noOpen);
      const onChat = vi.fn();
      renderChatRow(agent, { onOpen, onChat, onRename: noOpen });
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Open in Orca: title a" }));
      });
      expect(onOpen).toHaveBeenCalledWith("a");
      expect(onChat).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "Chat: title a" })).not.toBeNull();
      expect(screen.queryByRole("button", { name: /Close agent/ })).toBeNull();
      expect(screen.queryByRole("button", { name: /Rename session/ })).toBeNull();
      fireEvent.keyDown(screen.getByRole("listitem"), { key: "Enter" });
      expect(onChat).toHaveBeenCalledWith("a");
    });

    it("keeps Copy title alongside Open in Orca for a pane without a chat session", () => {
      renderChatRow({
        ...one,
        sessionId: null,
        terminal: null,
        openPane: { worktreeId: "wt", paneKey: "pane" },
      });
      expect(screen.getByRole("button", { name: "Copy title: title a" })).not.toBeNull();
      expect(screen.getByRole("button", { name: "Open in Orca: title a" })).not.toBeNull();
    });

    it("opens a session-only row's chat and marks it seen once from the button", () => {
      const agent = { ...one, terminal: null };
      const onChat = vi.fn();
      const onSeen = vi.fn();
      renderChatRow(agent, { onChat, onSeen });
      const chat = screen.getByRole("button", { name: "Chat: title a" });
      chat.focus();
      fireEvent.keyDown(chat, { key: "Enter" });
      fireEvent.click(chat);
      expect(onChat.mock.calls).toEqual([[agent.key]]);
      expect(onSeen.mock.calls).toEqual([[agent]]);
    });

    it("copies a handleless row's title and announces success or failure without opening chat", async () => {
      const write = vi
        .spyOn(navigator.clipboard, "writeText")
        .mockRejectedValueOnce(new Error("Clipboard unavailable"))
        .mockResolvedValueOnce(undefined);
      try {
        const onSeen = vi.fn();
        const onChat = vi.fn();
        renderChatRow({ ...one, terminal: null, sessionId: null }, { onSeen, onChat });
        const button = screen.getByRole("button", { name: "Copy title: title a" });
        fireEvent.click(button);
        await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Copy failed"));
        fireEvent.click(button);
        await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Title copied"));
        expect(write.mock.calls).toEqual([[one.title], [one.title]]);
        expect(onChat).not.toHaveBeenCalled();
        expect(onSeen).not.toHaveBeenCalled();
      } finally {
        write.mockRestore();
      }
    });

    it("clicking a row opens its chat", () => {
      const onChat = vi.fn();
      renderChatRow(one, { onChat });
      fireEvent.click(screen.getByRole("listitem"));
      expect(onChat).toHaveBeenCalledTimes(1);
      expect(onChat).toHaveBeenCalledWith("a");
    });

    it("Enter on a focused row opens its chat", () => {
      const onChat = vi.fn();
      renderChatRow(one, { onChat });
      const item = screen.getByRole("listitem");
      item.focus();
      fireEvent.keyDown(item, { key: "Enter" });
      expect(onChat).toHaveBeenCalledWith("a");
      fireEvent.keyDown(item, { key: " " });
      expect(onChat).toHaveBeenCalledTimes(2);
    });

    it("other keys on a row do not open its chat", () => {
      const onChat = vi.fn();
      renderChatRow(one, { onChat });
      fireEvent.keyDown(screen.getByRole("listitem"), { key: "a" });
      expect(onChat).not.toHaveBeenCalled();
    });

    it("Enter on the Open in Orca button does not open the chat", () => {
      const onChat = vi.fn();
      renderChatRow(one, { onChat });
      fireEvent.keyDown(screen.getByRole("button", { name: "Open in Orca: title a" }), {
        key: "Enter",
      });
      expect(onChat).not.toHaveBeenCalled();
    });

    it("clicking Open in Orca does not open the chat", () => {
      const onChat = vi.fn();
      const onOpen = vi.fn(noOpen);
      renderChatRow(one, { onChat, onOpen });
      fireEvent.click(screen.getByRole("button", { name: "Open in Orca: title a" }));
      expect(onOpen).toHaveBeenCalledWith("term_a");
      expect(onChat).not.toHaveBeenCalled();
    });

    it("a row without a session does not open chat", () => {
      const onChat = vi.fn();
      renderChatRow(row({ key: "a", state: "working", sessionId: null }), { onChat });
      const item = screen.getByRole("listitem");
      fireEvent.click(item);
      fireEvent.keyDown(item, { key: "Enter" });
      expect(onChat).not.toHaveBeenCalled();
    });

    it("restores the saved scroll position", () => {
      const { container } = renderChatRow(one, { initialScrollTop: 120 });
      expect(scrollViewport(container).scrollTop).toBe(120);
    });

    it("reports the scroll position as it changes", () => {
      const onScrollTopChange = vi.fn();
      const { container } = renderChatRow(one, { onScrollTopChange });
      const viewport = scrollViewport(container);
      viewport.scrollTop = 64;
      fireEvent.scroll(viewport);
      expect(onScrollTopChange).toHaveBeenLastCalledWith(64);
    });
  });

  describe("rename", () => {
    function renderList(onRename = vi.fn(async () => ({ ok: true as const })), extra = {}) {
      const onChat = vi.fn();
      const onCollapse = vi.fn();
      const keyboard = vi.fn();
      render(
        <AgentList
          onSeen={noSeen}
          onOpen={noOpen}
          onClose={noClose}
          onChat={onChat}
          layout={TAB}
          view={ready(row({ key: "a", state: "working" }))}
          onCollapse={onCollapse}
          onOpenSettings={() => undefined}
          onRename={onRename}
          keyboard={keyboard}
          {...extra}
        />,
      );
      return { onRename, onChat, onCollapse, keyboard };
    }

    afterEach(() => {
      vi.useRealTimers();
    });

    it("the pencil opens a field with the title selected", () => {
      renderList();
      fireEvent.click(screen.getByRole("button", { name: "Rename session: title a" }));
      const input = screen.getByLabelText("Session title") as HTMLInputElement;
      expect(input.value).toBe("title a");
      expect(document.activeElement).toBe(input);
      expect(input.selectionEnd).toBe("title a".length);
    });

    it("a double-click on the title opens the field and not the chat", () => {
      vi.useFakeTimers();
      const { onChat } = renderList();
      const title = screen.getByText("title a");
      fireEvent.click(title);
      fireEvent.click(title);
      fireEvent.doubleClick(title);
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(screen.getByLabelText("Session title")).not.toBeNull();
      expect(onChat).not.toHaveBeenCalled();
    });

    it("a single click on the title still opens the chat after the double-click window", () => {
      vi.useFakeTimers();
      const { onChat } = renderList();
      fireEvent.click(screen.getByText("title a"));
      expect(onChat).not.toHaveBeenCalled();
      act(() => {
        vi.advanceTimersByTime(300);
      });
      expect(onChat).toHaveBeenCalledWith("a");
    });

    it("Escape in the field does not collapse the list", () => {
      const { onCollapse } = renderList();
      fireEvent.click(screen.getByRole("button", { name: "Rename session: title a" }));
      fireEvent.keyDown(screen.getByLabelText("Session title"), { key: "Escape" });
      expect(onCollapse).not.toHaveBeenCalled();
      expect(screen.queryByLabelText("Session title")).toBeNull();
    });

    it("clicking inside the field does not open the chat", () => {
      const { onChat } = renderList();
      fireEvent.click(screen.getByRole("button", { name: "Rename session: title a" }));
      fireEvent.click(screen.getByLabelText("Session title"));
      fireEvent.click(screen.getByText("Leave it empty to go back to Orca's automatic title."));
      expect(onChat).not.toHaveBeenCalled();
    });

    it("Enter calls onRename with the key and the new title", async () => {
      const { onRename, keyboard } = renderList();
      fireEvent.click(screen.getByRole("button", { name: "Rename session: title a" }));
      const input = screen.getByLabelText("Session title");
      fireEvent.change(input, { target: { value: "New" } });
      fireEvent.keyDown(input, { key: "Enter" });
      await waitFor(() => expect(onRename).toHaveBeenCalledWith("a", "New"));
      expect(keyboard).toHaveBeenCalledWith(true);
      await waitFor(() => expect(keyboard).toHaveBeenLastCalledWith(false));
    });

    function groupMoveProps(keyboard = vi.fn(), onCollapse = vi.fn()) {
      return {
        onSeen: noSeen,
        onOpen: noOpen,
        onClose: noClose,
        onChat: noChat,
        layout: TAB,
        onCollapse,
        onOpenSettings: () => undefined,
        onRename: async () => ({ ok: true as const }),
        keyboard,
      };
    }

    it("keeps the rename field and typed text when the row moves to another group", () => {
      const keyboard = vi.fn();
      const props = groupMoveProps(keyboard);
      const { rerender } = render(
        <AgentList {...props} view={ready(row({ key: "a", state: "working" }))} />,
      );
      fireEvent.click(screen.getByRole("button", { name: "Rename session: title a" }));
      fireEvent.change(screen.getByLabelText("Session title"), { target: { value: "Half typed" } });
      rerender(<AgentList {...props} view={ready(row({ key: "a", state: "done" }))} />);
      const input = screen.getByLabelText("Session title") as HTMLInputElement;
      expect(input.value).toBe("Half typed");
      expect(document.activeElement).toBe(input);
      expect(input.selectionStart).toBe("Half typed".length);
      expect(input.selectionEnd).toBe("Half typed".length);
      expect(keyboard).not.toHaveBeenCalledWith(false);
    });

    it("Escape after a group move cancels the rename and keeps the list open", () => {
      const onCollapse = vi.fn();
      const keyboard = vi.fn();
      const props = groupMoveProps(keyboard, onCollapse);
      const { rerender } = render(
        <AgentList {...props} view={ready(row({ key: "a", state: "working" }))} />,
      );
      fireEvent.click(screen.getByRole("button", { name: "Rename session: title a" }));
      rerender(<AgentList {...props} view={ready(row({ key: "a", state: "done" }))} />);
      fireEvent.keyDown(screen.getByLabelText("Session title"), { key: "Escape" });
      expect(onCollapse).not.toHaveBeenCalled();
      expect(screen.queryByLabelText("Session title")).toBeNull();
      expect(keyboard).toHaveBeenLastCalledWith(false);
    });

    it("keeps the keyboard taken when the editing row moves to another group", () => {
      const keyboard = vi.fn();
      const props = groupMoveProps(keyboard);
      const { rerender } = render(
        <AgentList {...props} view={ready(row({ key: "a", state: "working" }))} />,
      );
      fireEvent.click(screen.getByRole("button", { name: "Rename session: title a" }));
      expect(keyboard).toHaveBeenLastCalledWith(true);
      rerender(<AgentList {...props} view={ready(row({ key: "a", state: "done" }))} />);
      expect(keyboard).toHaveBeenLastCalledWith(true);
      expect(keyboard).not.toHaveBeenCalledWith(false);
    });

    it("gives the keyboard back when the editing row leaves the view", () => {
      const keyboard = vi.fn();
      const props = groupMoveProps(keyboard);
      const { rerender } = render(
        <AgentList
          {...props}
          view={ready(row({ key: "a", state: "working" }), row({ key: "b", state: "working" }))}
        />,
      );
      fireEvent.click(screen.getByRole("button", { name: "Rename session: title a" }));
      expect(keyboard).toHaveBeenLastCalledWith(true);
      rerender(<AgentList {...props} view={ready(row({ key: "b", state: "working" }))} />);
      expect(screen.queryByLabelText("Session title")).toBeNull();
      expect(keyboard).toHaveBeenLastCalledWith(false);
    });

    it("omits the rename action when the row has no terminal", () => {
      render(
        <AgentList
          onSeen={noSeen}
          onOpen={noOpen}
          onClose={noClose}
          onChat={noChat}
          layout={TAB}
          view={ready(row({ key: "a", state: "working", terminal: null }))}
          onCollapse={() => undefined}
          onOpenSettings={() => undefined}
          onRename={async () => ({ ok: true })}
        />,
      );
      expect(screen.queryByRole("button", { name: "Rename session: title a" })).toBeNull();
    });
  });

  describe("close", () => {
    type Closer = (key: string) => Promise<{ ok: true } | { ok: false; message: string }>;

    function renderRow(
      agent: AgentRow,
      props: { onClose?: Closer; onChat?: (key: string) => void; onCollapse?: () => void } = {},
    ) {
      return render(
        <AgentList
          onSeen={noSeen}
          layout={TAB}
          view={ready(agent)}
          onCollapse={props.onCollapse ?? (() => undefined)}
          onOpenSettings={() => undefined}
          onOpen={noOpen}
          onClose={props.onClose ?? noClose}
          onChat={props.onChat ?? noChat}
        />,
      );
    }

    const one = row({ key: "a", state: "working", terminal: "term_a" });
    const closeName = { name: "Close agent: title a" };

    function ask() {
      fireEvent.click(screen.getByRole("button", closeName));
    }

    it("shows a close button per row", () => {
      renderRow(one);
      expect(screen.getByRole("button", closeName)).toBeTruthy();
    });

    it("asks inside the row before closing", () => {
      const onClose = vi.fn(noClose);
      renderRow(one, { onClose });
      ask();
      const item = screen.getByRole("listitem");
      expect(within(item).getByText(/Close agent\?/)).toBeTruthy();
      expect(within(item).getByText("This stops it.")).toBeTruthy();
      expect(within(item).getByRole("button", { name: "Close" })).toBeTruthy();
      expect(document.activeElement).toBe(within(item).getByRole("button", { name: "Cancel" }));
      expect(onClose).not.toHaveBeenCalled();
    });

    it("cancels with Cancel and returns focus", () => {
      const onClose = vi.fn(noClose);
      renderRow(one, { onClose });
      ask();
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.queryByText(/Close agent\?/)).toBeNull();
      expect(document.activeElement).toBe(screen.getByRole("button", closeName));
      expect(onClose).not.toHaveBeenCalled();
    });

    it("cancels with Escape without collapsing the list", () => {
      const onCollapse = vi.fn();
      renderRow(one, { onCollapse });
      ask();
      fireEvent.keyDown(screen.getByRole("button", { name: "Cancel" }), { key: "Escape" });
      expect(screen.queryByText(/Close agent\?/)).toBeNull();
      expect(onCollapse).not.toHaveBeenCalled();
    });

    it("resets after 5 seconds", () => {
      vi.useFakeTimers();
      try {
        renderRow(one);
        ask();
        act(() => {
          vi.advanceTimersByTime(4999);
        });
        expect(screen.queryByText(/Close agent\?/)).not.toBeNull();
        act(() => {
          vi.advanceTimersByTime(1);
        });
        expect(screen.queryByText(/Close agent\?/)).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it("does not set state after unmount", () => {
      vi.useFakeTimers();
      const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
      try {
        const { unmount } = renderRow(one);
        ask();
        unmount();
        act(() => {
          vi.advanceTimersByTime(5000);
        });
        expect(errors).not.toHaveBeenCalled();
      } finally {
        errors.mockRestore();
        vi.useRealTimers();
      }
    });

    it("closes once and shows it is busy", () => {
      const onClose = vi.fn(() => new Promise<never>(() => undefined));
      renderRow(one, { onClose });
      ask();
      const confirm = screen.getByRole("button", { name: "Close" });
      fireEvent.click(confirm);
      fireEvent.click(confirm);
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledWith("a");
      const busy = screen.getByRole("button", { name: "Closing…" });
      expect(busy.getAttribute("aria-busy")).toBe("true");
      expect(busy.getAttribute("aria-disabled")).toBe("true");
      expect(screen.getByRole("button", { name: "Cancel" }).getAttribute("aria-disabled")).toBe(
        "true",
      );
    });

    it("shows the error and keeps the row", async () => {
      const onClose = vi
        .fn<Closer>()
        .mockResolvedValueOnce({ ok: false, message: "Orca CLI failed" })
        .mockImplementation(() => new Promise<never>(() => undefined));
      renderRow(one, { onClose });
      ask();
      fireEvent.click(screen.getByRole("button", { name: "Close" }));
      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toContain("Couldn't close: Orca CLI failed");
      expect(screen.getByText("title a")).toBeTruthy();
      fireEvent.click(within(alert).getByRole("button", { name: "Retry" }));
      expect(onClose).toHaveBeenCalledTimes(2);
      expect(onClose).toHaveBeenLastCalledWith("a");
      expect(screen.queryByText(/Close agent\?/)).not.toBeNull();
    });

    it("omits close for a row with no terminal", () => {
      renderRow(row({ key: "a", state: "working", terminal: null }));
      expect(screen.queryByRole("button", closeName)).toBeNull();
    });

    it("works by keyboard", () => {
      const onClose = vi.fn(noClose);
      renderRow(one, { onClose });
      const button = screen.getByRole("button", closeName);
      button.focus();
      fireEvent.click(button);
      const cancel = screen.getByRole("button", { name: "Cancel" });
      expect(document.activeElement).toBe(cancel);
      screen.getByRole("button", { name: "Close" }).focus();
      fireEvent.click(document.activeElement as Element);
      expect(onClose).toHaveBeenCalledWith("a");
    });

    async function confirmClose() {
      ask();
      fireEvent.click(screen.getByRole("button", { name: "Close" }));
      await act(async () => {
        await Promise.resolve();
      });
    }

    it("falls back to an error when the row stays after a successful close", async () => {
      vi.useFakeTimers();
      try {
        const onClose = vi.fn<Closer>().mockResolvedValue({ ok: true });
        renderRow(one, { onClose });
        await confirmClose();
        act(() => {
          vi.advanceTimersByTime(9999);
        });
        expect(screen.queryByRole("button", { name: "Closing…" })).not.toBeNull();
        act(() => {
          vi.advanceTimersByTime(1);
        });
        const alert = screen.getByRole("alert");
        expect(alert.textContent).toContain(
          "Couldn't close: Orca still lists this agent. Check Orca",
        );
        expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
        expect(screen.getByRole("button", closeName).getAttribute("aria-disabled")).not.toBe(
          "true",
        );
      } finally {
        vi.useRealTimers();
      }
    });

    it("leaves the list once the view drops the row after a successful close", async () => {
      vi.useFakeTimers();
      const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
      try {
        const onClose = vi.fn<Closer>().mockResolvedValue({ ok: true });
        const props = {
          onSeen: noSeen,
          layout: TAB,
          onCollapse: () => undefined,
          onOpenSettings: () => undefined,
          onOpen: noOpen,
          onClose,
          onChat: noChat,
        };
        const { rerender } = render(<AgentList {...props} view={ready(one)} />);
        await confirmClose();
        rerender(<AgentList {...props} view={ready()} />);
        expect(screen.queryByText("title a")).toBeNull();
        act(() => {
          vi.advanceTimersByTime(10000);
        });
        expect(screen.queryByRole("alert")).toBeNull();
        expect(errors).not.toHaveBeenCalled();
      } finally {
        errors.mockRestore();
        vi.useRealTimers();
      }
    });

    it("moves focus to Retry when a close fails", async () => {
      const onClose = vi.fn<Closer>().mockResolvedValue({ ok: false, message: "Orca CLI failed" });
      renderRow(one, { onClose });
      const button = screen.getByRole("button", closeName);
      button.focus();
      fireEvent.keyDown(button, { key: "Enter" });
      fireEvent.click(button);
      screen.getByRole("button", { name: "Close" }).focus();
      fireEvent.click(document.activeElement as Element);
      const alert = await screen.findByRole("alert");
      expect(document.activeElement).toBe(within(alert).getByRole("button", { name: "Retry" }));
    });

    it("shows the reason when onClose rejects", async () => {
      renderRow(one, { onClose: () => Promise.reject(new Error("boom")) });
      ask();
      fireEvent.click(screen.getByRole("button", { name: "Close" }));
      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toContain("Couldn't close: boom");
    });

    it("shows an unknown reason when onClose rejects with a non-error", async () => {
      renderRow(one, { onClose: () => Promise.reject("x") });
      ask();
      fireEvent.click(screen.getByRole("button", { name: "Close" }));
      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toContain("Couldn't close: Unknown error");
    });

    it("keeps closing when the confirm timer fires mid-close", () => {
      vi.useFakeTimers();
      try {
        renderRow(one, { onClose: () => new Promise<never>(() => undefined) });
        ask();
        act(() => {
          vi.advanceTimersByTime(4000);
        });
        fireEvent.click(screen.getByRole("button", { name: "Close" }));
        act(() => {
          vi.advanceTimersByTime(2000);
        });
        expect(screen.queryByRole("button", { name: "Closing…" })).not.toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it("cancels with Escape when focus is on the row during the confirm", () => {
      const onCollapse = vi.fn();
      renderRow(one, { onCollapse });
      ask();
      const item = screen.getByRole("listitem");
      item.focus();
      fireEvent.keyDown(item, { key: "Escape" });
      expect(screen.queryByText(/Close agent\?/)).toBeNull();
      expect(onCollapse).not.toHaveBeenCalled();
    });

    it("returns focus to the close button after the timeout", () => {
      vi.useFakeTimers();
      try {
        renderRow(one);
        ask();
        expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel" }));
        act(() => {
          vi.advanceTimersByTime(5000);
        });
        expect(document.activeElement).toBe(screen.getByRole("button", closeName));
      } finally {
        vi.useRealTimers();
      }
    });

    it("does not open the chat when the confirm is clicked", () => {
      const onChat = vi.fn();
      renderRow(one, { onChat });
      ask();
      fireEvent.click(screen.getByText("This stops it."));
      expect(onChat).not.toHaveBeenCalled();
    });
  });
});

describe("row interactions across agent states", () => {
  function renderList(...agents: AgentRow[]) {
    return render(
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={ready(...agents)}
        onRename={async () => ({ ok: true })}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
  }

  it.each(["needs-you", "your-turn", "working", "done"] as const)(
    "highlights every %s row and shows its available actions on the right for hover and focus",
    (state) => {
      const rows = [
        row({ key: "both", state }),
        row({ key: "terminal", state, sessionId: null }),
        row({ key: "session", state, terminal: null }),
        row({ key: "neither", state, terminal: null, sessionId: null }),
      ];
      renderList(...rows);
      for (const agent of rows) {
        const item = screen.getByText(agent.title).closest("li") as HTMLLIElement;
        expect(item.classList.contains("hover:bg-row-hover")).toBe(true);
        expect(item.classList.contains("focus-within:bg-row-hover")).toBe(true);
        const actions = within(item).getAllByRole("button");
        const names = agent.terminal
          ? ["Rename session", "Open in Orca", "Close agent"]
          : [agent.sessionId ? "Chat" : "Copy title"];
        expect(actions.map((button) => button.getAttribute("aria-label"))).toEqual(
          names.map((name) => `${name}: ${agent.title}`),
        );
        const time = within(item).getByText("4m");
        const controls = actions[0]?.parentElement;
        expect(controls?.parentElement).toBe(time.parentElement);
        expect(controls?.classList.contains("group-hover:opacity-100")).toBe(true);
        expect(controls?.classList.contains("group-focus-within:opacity-100")).toBe(true);
        expect(within(item).queryByText("No terminal yet")).toBeNull();
      }
    },
  );

  it("shimmers a working row's activity line even without hover or focus", () => {
    const { container } = renderList(row({ key: "w1", state: "working" }));
    const shines = container.querySelectorAll('[data-slot="shine"]');
    expect(shines).toHaveLength(1);
    expect(shines[0]?.classList.contains("hidden")).toBe(false);
    expect(shines[0]?.getAttribute("aria-hidden")).toBe("true");
    expect(shines[0]?.querySelector(".loop-shine-text")?.textContent).toBe("message w1");
  });

  it.each(["needs-you", "done", "your-turn"] as const)(
    "reveals the %s sheen on hover and focus only",
    (state) => {
      const { container } = renderList(row({ key: "r1", state }));
      const sheen = container.querySelector('[data-slot="shine"]');
      expect(sheen?.classList.contains("hidden")).toBe(true);
      expect(sheen?.classList.contains("group-hover:block")).toBe(true);
      expect(sheen?.classList.contains("group-focus-within:block")).toBe(true);
    },
  );

  it("renders no shimmer when a working row has no activity line", () => {
    const { container } = renderList(row({ key: "w1", state: "working", lastMessage: "" }));
    expect(container.querySelector('[data-slot="shine"]')).toBeNull();
  });

  it("keeps the shimmer copy out of text selection", () => {
    const { container } = renderList(row({ key: "w1", state: "working" }));
    expect(container.querySelector('[data-slot="shine"]')?.classList.contains("select-none")).toBe(
      true,
    );
  });

  it("switches to a hover sheen when a working row stops working", () => {
    const view = (state: AgentRow["state"]) => (
      <AgentList
        onSeen={noSeen}
        onOpen={noOpen}
        onClose={noClose}
        onChat={noChat}
        layout={TAB}
        view={ready(row({ key: "w1", state }))}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />
    );
    const { container, rerender } = render(view("working"));
    expect(container.querySelector('[data-slot="shine"]')?.classList.contains("hidden")).toBe(
      false,
    );
    rerender(view("done"));
    expect(container.querySelector('[data-slot="shine"]')?.classList.contains("hidden")).toBe(true);
    expect(container.querySelector('p[id$="-message"]')?.textContent).toBe("message w1");
  });

  it("names the message once for assistive tech", () => {
    const { container } = renderList(row({ key: "w1", state: "working" }));
    const message = container.querySelector('p[id$="-message"]') as HTMLElement;
    expect(message.textContent).toBe("message w1");
    const item = screen.getByRole("listitem", { description: "message w1" });
    expect(item.querySelector('[data-slot="shine"]')?.getAttribute("aria-hidden")).toBe("true");
  });
});
