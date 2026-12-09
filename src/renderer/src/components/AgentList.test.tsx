import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgentRow, AgentsView } from "../../../shared/agents";
import type { Layout } from "../../../shared/layout";
import { AgentList } from "./AgentList";

const TAB: Layout = { anchor: "menu-bar", shape: "tab", maxHeight: 600, notch: null };
const CAPSULE: Layout = { anchor: "corner", shape: "capsule", maxHeight: 944, notch: null };

afterEach(cleanup);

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
    ...overrides,
  };
}

function ready(...agents: AgentRow[]): AgentsView {
  return { status: "ready", agents, at: AT };
}

const noOpen = async () => ({ ok: true as const });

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
        onOpen={noOpen}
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
        onOpen={noOpen}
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

  it("each row shows title, repo · worktree, time and the last message", () => {
    render(
      <AgentList
        onOpen={noOpen}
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
        onOpen={noOpen}
        layout={TAB}
        view={ready(row({ key: "a", state: "working" }))}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    const item = screen.getByRole("listitem");
    const describedBy = item.getAttribute("aria-describedby");
    expect(describedBy).not.toBeNull();
    expect(document.getElementById(describedBy ?? "")?.textContent).toBe("message a");
    expect(item.hasAttribute("aria-label")).toBe(false);
    expect(item.getAttribute("aria-labelledby")?.split(" ")).not.toContain(describedBy);
  });

  it("rows draw a solid focus ring", () => {
    render(
      <AgentList
        onOpen={noOpen}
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
        onOpen={noOpen}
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
        onOpen={noOpen}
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
        onOpen={noOpen}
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
        onOpen={noOpen}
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
        onOpen={noOpen}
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
        onOpen={noOpen}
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
        onOpen={noOpen}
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
        onOpen={noOpen}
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
        onOpen={noOpen}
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

  it("the header has a Placement settings button", () => {
    const onOpenSettings = vi.fn();
    render(
      <AgentList
        onOpen={noOpen}
        layout={TAB}
        view={mixed}
        onCollapse={() => undefined}
        onOpenSettings={onOpenSettings}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Placement settings" }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it("ignores other keys", () => {
    const onCollapse = vi.fn();
    render(
      <AgentList
        onOpen={noOpen}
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
        onOpen={noOpen}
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
        onOpen={noOpen}
        layout={TAB}
        view={mixed}
        onCollapse={onCollapse}
        onOpenSettings={() => undefined}
      />,
    );
    (screen.getAllByRole("listitem")[0] as HTMLElement).focus();
    rerender(
      <AgentList
        onOpen={noOpen}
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
        onOpen={noOpen}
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
        onOpen={noOpen}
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
        onOpen={noOpen}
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
      screen.getByRole("button", { name: "Placement settings" }),
      screen.getByRole("button", { name: "Collapse to the tab" }),
      ...items.flatMap((item) => [
        item,
        within(item).getByRole("button", { name: /^Open in Orca/ }),
      ]),
    ]);
    expect(items.map((item) => item.textContent?.includes("title"))).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect(items.map((item) => item.querySelector("span")?.textContent)).toEqual([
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
        onOpen={noOpen}
        layout={{ ...TAB, maxHeight: 500 }}
        view={mixed}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    const body = container.querySelector(".overflow-y-auto") as HTMLElement;
    expect(body.style.maxHeight).toBe("456px");
    cleanup();
    const capsule = render(
      <AgentList
        onOpen={noOpen}
        layout={{ ...CAPSULE, maxHeight: 500 }}
        view={mixed}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    const capsuleBody = capsule.container.querySelector(".overflow-y-auto") as HTMLElement;
    expect(capsuleBody.style.maxHeight).toBe("440px");
  });

  it("the corner list is round on all corners", () => {
    render(
      <AgentList
        onOpen={noOpen}
        layout={CAPSULE}
        view={mixed}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    const classes = screen.getByRole("region", { name: "Dorsal agents" }).className.split(" ");
    expect(classes).toContain("rounded-[16px]");
    expect(classes).toContain(
      "shadow-[0_2px_6px_rgba(0,0,0,0.4),0_0_0_1px_rgba(255,255,255,0.08)]",
    );
    expect(classes.some((name) => name.startsWith("before:"))).toBe(false);
  });

  describe("Open in Orca", () => {
    function renderRow(
      agent: AgentRow,
      onOpen: (terminal: string) => Promise<{ ok: true } | { ok: false; message: string }>,
    ) {
      render(
        <AgentList
          layout={TAB}
          view={ready(agent)}
          onCollapse={() => undefined}
          onOpenSettings={() => undefined}
          onOpen={onOpen}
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

    it("disables the action for an agent with no terminal", () => {
      const onOpen = vi.fn(noOpen);
      renderRow(row({ key: "a", state: "working", terminal: null }), onOpen);
      const button = screen.getByRole("button", { name: "Open in Orca: title a" });
      expect(button.getAttribute("aria-disabled")).toBe("true");
      button.focus();
      expect(document.activeElement).toBe(button);
      fireEvent.click(button);
      expect(onOpen).not.toHaveBeenCalled();
      const reason = screen.getByText("No terminal yet");
      expect(button.getAttribute("aria-describedby")).toBe(reason.id);
      expect(document.querySelector("[title]")).toBeNull();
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
          layout={TAB}
          view={ready(row({ key: "a", state: "working", terminal }))}
          onCollapse={() => undefined}
          onOpenSettings={() => undefined}
          onOpen={onOpen}
        />
      );
      const { rerender } = render(view("term_a"));
      fireEvent.click(screen.getByRole("button", { name: "Open in Orca: title a" }));
      expect(await screen.findByRole("button", { name: "Retry" })).not.toBeNull();
      rerender(view(null));
      expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    });

    it("puts the no-terminal reason beside the action", () => {
      renderRow(row({ key: "a", state: "working", terminal: null }), noOpen);
      const button = screen.getByRole("button", { name: "Open in Orca: title a" });
      const reason = screen.getByText("No terminal yet");
      expect(reason.parentElement).toBe(button.parentElement);
      expect(button.parentElement?.classList.contains("absolute")).toBe(true);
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
});
