import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MotionGlobalConfig } from "motion/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { AgentRow, ChatTurn, ChatView as ChatViewState } from "../../../shared/agents";
import type { Layout } from "../../../shared/layout";
import { ChatView, turnKeys } from "./ChatView";

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});

afterEach(cleanup);

const LAYOUT: Layout = { anchor: "menu-bar", shape: "tab", maxHeight: 600, notch: null };

const AGENT: AgentRow = {
  key: "term_a",
  state: "working",
  failed: false,
  title: "Fix the tax",
  repo: "api",
  worktree: "checkout-fix",
  lastMessage: "",
  updatedAt: null,
  terminal: "term_a",
  sessionId: "s-1",
};

function ready(turns: ChatTurn[], limited = false): ChatViewState {
  return { status: "ready", turns, limited, at: 1 };
}

const TURNS: ChatTurn[] = [
  { role: "user", text: "Fix the tax" },
  { role: "agent", text: "Use `round()`" },
];

function renderChat(
  view: ChatViewState,
  overrides: Partial<{
    agent: AgentRow;
    onBack: () => void;
    onOpen: (terminal: string) => Promise<{ ok: true } | { ok: false; message: string }>;
    onLink: (url: string) => void;
  }> = {},
) {
  const props = {
    agent: AGENT,
    view,
    layout: LAYOUT,
    layoutId: "term_a",
    onBack: vi.fn(),
    onOpen: vi.fn(async () => ({ ok: true as const })),
    onLink: vi.fn(),
    ...overrides,
  };
  const utils = render(<ChatView {...props} />);
  return { ...utils, props };
}

describe("ChatView", () => {
  it("shows the header with title, state, place and Open in Orca", () => {
    renderChat(ready(TURNS));
    expect(screen.getByRole("region", { name: "Chat with Fix the tax" })).not.toBeNull();
    expect(screen.getByRole("heading", { name: "Fix the tax" })).not.toBeNull();
    expect(screen.getByText("Working")).not.toBeNull();
    expect(screen.getByText("· api · checkout-fix")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Open in Orca" })).not.toBeNull();
    expect(screen.getByRole("button", { name: "Back to all agents" })).not.toBeNull();
  });

  it("says Failed for a failed agent and disables Open without a terminal", () => {
    renderChat(ready(TURNS), { agent: { ...AGENT, failed: true, terminal: null } });
    expect(screen.getByText("Failed")).not.toBeNull();
    expect(screen.getByText("No terminal yet")).not.toBeNull();
    const open = screen.getByRole("button", { name: "Open in Orca" });
    expect(open.getAttribute("aria-disabled") ?? open.getAttribute("disabled")).not.toBeNull();
  });

  it("shows user and agent turns differently", () => {
    const { container } = renderChat(ready(TURNS));
    const user = container.querySelector('[data-turn="user"]');
    const agent = container.querySelector('[data-turn="agent"]');
    expect(user?.querySelector('[data-slot="bubble"]')?.textContent).toBe("Fix the tax");
    expect(agent?.querySelector('[data-slot="bubble"]')).toBeNull();
    expect(agent?.textContent).toContain("Agent");
    expect(agent?.querySelector("code")?.textContent).toBe("round()");
  });

  it("shows the limited note", () => {
    renderChat(ready(TURNS, true));
    expect(screen.getByText("Last 20 messages · the full history is in Orca")).not.toBeNull();
  });

  it("omits the limited note when the history is complete", () => {
    renderChat(ready(TURNS, false));
    expect(screen.queryByText(/Last 20 messages/)).toBeNull();
  });

  it("shows loading, empty and error states", () => {
    const loading = renderChat({ status: "loading" });
    expect(screen.getByText("Loading conversation…")).not.toBeNull();
    loading.unmount();
    const empty = renderChat(ready([]));
    expect(screen.getByText("No messages yet")).not.toBeNull();
    empty.unmount();
    const failed = renderChat({ status: "error", message: "That agent is no longer in Orca" });
    expect(screen.getByText("Can't read this conversation")).not.toBeNull();
    expect(screen.getByText("That agent is no longer in Orca")).not.toBeNull();
    failed.unmount();
    renderChat({ status: "orca-not-running", message: "Orca isn't running" });
    expect(screen.getByText("Orca isn't running")).not.toBeNull();
  });

  it("Back and Escape call onBack", () => {
    const { props } = renderChat(ready(TURNS));
    fireEvent.click(screen.getByRole("button", { name: "Back to all agents" }));
    expect(props.onBack).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(props.onBack).toHaveBeenCalledTimes(2);
  });

  it("stops listening for Escape after it unmounts", () => {
    const { props, unmount } = renderChat(ready(TURNS));
    unmount();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(props.onBack).not.toHaveBeenCalled();
  });

  it("Open in Orca calls onOpen with the terminal", async () => {
    const { props } = renderChat(ready(TURNS));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Open in Orca" }));
    });
    expect(props.onOpen).toHaveBeenCalledWith("term_a");
  });

  it("ignores a second Open in Orca click while the first is pending", async () => {
    let finish: (value: { ok: true }) => void = () => undefined;
    const onOpen = vi.fn(
      () =>
        new Promise<{ ok: true }>((resolve) => {
          finish = resolve;
        }),
    );
    renderChat(ready(TURNS), { onOpen });
    const button = screen.getByRole("button", { name: "Open in Orca" });
    await act(async () => {
      fireEvent.click(button);
      fireEvent.click(button);
    });
    expect(onOpen).toHaveBeenCalledTimes(1);
    await act(async () => finish({ ok: true }));
  });

  it("shows why Open in Orca failed", async () => {
    const onOpen = vi.fn(async () => ({ ok: false as const, message: "stale handle" }));
    renderChat(ready(TURNS), { onOpen });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Open in Orca" }));
    });
    expect(screen.getByRole("alert").textContent).toContain("stale handle");
  });

  it("a link click calls onLink", () => {
    const { props } = renderChat(ready([{ role: "agent", text: "[docs](https://example.com/)" }]));
    fireEvent.click(screen.getByRole("link", { name: "docs" }));
    expect(props.onLink).toHaveBeenCalledWith("https://example.com/");
  });

  it("adds new turns without remounting the old ones", () => {
    const { container, rerender, props } = renderChat(ready(TURNS));
    const first = container.querySelector('[data-turn="user"]');
    rerender(<ChatView {...props} view={ready([...TURNS, { role: "agent", text: "more" }])} />);
    expect(container.querySelector('[data-turn="user"]')).toBe(first);
    expect(container.querySelectorAll("[data-turn]")).toHaveLength(3);
  });
});

describe("turnKeys", () => {
  it("turn keys stay stable when the oldest turn drops", () => {
    const full: ChatTurn[] = [
      { role: "user", text: "a" },
      { role: "agent", text: "b" },
      { role: "user", text: "c" },
    ];
    const keys = turnKeys(full);
    expect(turnKeys(full.slice(1))).toEqual(keys.slice(1));
  });

  it("separates repeated identical turns", () => {
    const keys = turnKeys([
      { role: "user", text: "ok" },
      { role: "user", text: "ok" },
    ]);
    expect(new Set(keys).size).toBe(2);
    expect(keys[0]).toMatch(/^user:[0-9a-z]+:0$/);
    expect(keys[1]).toMatch(/^user:[0-9a-z]+:1$/);
  });
});
