import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MotionGlobalConfig } from "motion/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type {
  AgentRow,
  ChatTurn,
  ChatView as ChatViewState,
  MenuPickResult,
  MenuView,
  RenameResult,
  ReplyResult,
} from "../../../shared/agents";
import type { Layout } from "../../../shared/layout";
import type { MenuControl } from "@/hooks/useMenu";
import { createReplyStore, type Outgoing, type SendReply } from "@/lib/replies";
import { ChatView, confirmedBy, retainTurns, turnKeys } from "./ChatView";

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
  menu: false,
  agent: "claude",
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
    send: SendReply;
    menu: MenuControl;
    onRename: (key: string, title: string) => Promise<RenameResult>;
  }> = {},
) {
  const { send = async () => ({ ok: true as const }), ...rest } = overrides;
  const sendSpy = vi.fn(send);
  const props = {
    agent: AGENT,
    view,
    layout: LAYOUT,
    layoutId: "term_a",
    onBack: vi.fn(),
    onOpen: vi.fn(async () => ({ ok: true as const })),
    onLink: vi.fn(),
    replies: createReplyStore(sendSpy, () => 1000),
    keyboard: vi.fn(),
    onRename: vi.fn(async (_key: string, _title: string) => ({ ok: true as const })),
    ...rest,
  };
  const utils = render(<ChatView {...props} />);
  return { ...utils, props, send: sendSpy };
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

  it("opens a pane-only chat by row key while keeping terminal actions unavailable", async () => {
    const agent = {
      ...AGENT,
      key: "session-key",
      terminal: null,
      openPane: { worktreeId: "wt", paneKey: "pane" },
    };
    const { props, rerender } = renderChat(ready(TURNS), { agent });
    const open = screen.getByRole("button", { name: "Open in Orca" });
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Rename session/ }));
    expect(screen.queryByLabelText("Session title")).toBeNull();
    await act(async () => {
      fireEvent.click(open);
    });
    expect(props.onOpen).toHaveBeenLastCalledWith("session-key");
    rerender(
      <ChatView {...props} agent={{ ...agent, terminal: "term_live", state: "rate-limited" }} />,
    );
    expect(screen.queryByRole("textbox")).toBeNull();
    await act(async () => {
      fireEvent.click(open);
    });
    expect(props.onOpen).toHaveBeenLastCalledWith("term_live");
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

function numbered(from: number, count: number): ChatTurn[] {
  return Array.from({ length: count }, (_, index) => ({
    role: index % 2 === 0 ? ("user" as const) : ("agent" as const),
    text: `turn ${from + index}`,
  }));
}

function viewportOf(container: HTMLElement, metrics: { scrollHeight: number; scrollTop: number }) {
  const viewport = container
    .querySelector<HTMLElement>('[role="log"]')
    ?.closest('[style*="max-height"]');
  if (!(viewport instanceof HTMLElement)) throw new Error("no viewport");
  Object.defineProperty(viewport, "scrollHeight", {
    configurable: true,
    get: () => metrics.scrollHeight,
  });
  Object.defineProperty(viewport, "clientHeight", { configurable: true, get: () => 300 });
  Object.defineProperty(viewport, "scrollTop", {
    configurable: true,
    get: () => metrics.scrollTop,
    set: (value: number) => {
      metrics.scrollTop = value;
    },
  });
  return viewport;
}

describe("ChatView scrolling", () => {
  it("stays at the bottom when a full window slides", () => {
    const { container, rerender, props } = renderChat(ready(numbered(0, 20)));
    const metrics = { scrollHeight: 1000, scrollTop: 700 };
    const viewport = viewportOf(container, metrics);
    fireEvent.scroll(viewport);
    metrics.scrollHeight = 1100;
    rerender(<ChatView {...props} view={ready(numbered(1, 20))} />);
    expect(metrics.scrollTop).toBe(1100);
  });

  it("does not move while scrolled up", () => {
    const { container, rerender, props } = renderChat(ready(numbered(0, 5)));
    const metrics = { scrollHeight: 1000, scrollTop: 100 };
    const viewport = viewportOf(container, metrics);
    fireEvent.scroll(viewport);
    metrics.scrollHeight = 1100;
    rerender(<ChatView {...props} view={ready(numbered(0, 6))} />);
    expect(metrics.scrollTop).toBe(100);
  });
});

describe("ChatView retained turns", () => {
  it("keeps the turn that slid out while scrolled up", () => {
    const { container, rerender, props } = renderChat(ready(numbered(0, 4)));
    const metrics = { scrollHeight: 600, scrollTop: 50 };
    const viewport = viewportOf(container, metrics);
    fireEvent.scroll(viewport);
    rerender(<ChatView {...props} view={ready(numbered(2, 4))} />);
    const turns = Array.from(container.querySelectorAll("[data-turn]"));
    expect(turns).toHaveLength(6);
    expect(turns[0]?.textContent).toContain("turn 0");
    expect(turns[5]?.textContent).toContain("turn 5");
  });

  it("drops slid-out turns at the bottom", () => {
    const { container, rerender, props } = renderChat(ready(numbered(0, 4)));
    const metrics = { scrollHeight: 600, scrollTop: 300 };
    const viewport = viewportOf(container, metrics);
    fireEvent.scroll(viewport);
    rerender(<ChatView {...props} view={ready(numbered(2, 4))} />);
    expect(container.querySelectorAll("[data-turn]")).toHaveLength(4);
    expect(screen.queryByText("turn 0")).toBeNull();
  });
});

describe("retainTurns", () => {
  const a: ChatTurn = { role: "user", text: "a" };
  const b: ChatTurn = { role: "agent", text: "b" };
  const c: ChatTurn = { role: "user", text: "c" };
  const d: ChatTurn = { role: "agent", text: "d" };
  const x: ChatTurn = { role: "user", text: "x" };
  const y: ChatTurn = { role: "agent", text: "y" };

  it("retainTurns keeps turns that slid out above the first shared turn", () => {
    expect(retainTurns([a, b, c], [b, c, d])).toEqual([a, b, c, d]);
  });

  it("retainTurns returns next when nothing overlaps or nothing slid", () => {
    expect(retainTurns([a], [x, y])).toEqual([x, y]);
    expect(retainTurns([a, b], [a, b, c])).toEqual([a, b, c]);
    expect(retainTurns([a, b], [])).toEqual([]);
  });
});

describe("ChatView entrance", () => {
  it("animates only new turns at the bottom", () => {
    const { container, rerender, props } = renderChat(ready(numbered(0, 3)));
    const initial = Array.from(container.querySelectorAll<HTMLElement>("[data-turn]"));
    expect(initial.every((node) => node.style.opacity === "1")).toBe(true);
    rerender(<ChatView {...props} view={ready(numbered(0, 4))} />);
    const turns = container.querySelectorAll<HTMLElement>("[data-turn]");
    expect(turns).toHaveLength(4);
    expect(turns[3]?.style.opacity).not.toBe("1");
    expect(turns[0]?.style.opacity).toBe("1");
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

describe("ChatView reply", () => {
  const field = () => screen.getByRole("textbox", { name: "Reply to Fix the tax" });

  function sendText(text: string) {
    fireEvent.change(field(), { target: { value: text } });
    fireEvent.keyDown(field(), { key: "Enter" });
  }

  it("your reply shows in the conversation as soon as you press send", () => {
    const { container } = renderChat(ready(TURNS), {
      send: () => new Promise<ReplyResult>(() => undefined),
    });
    sendText("round on the total");
    const bubbles = Array.from(container.querySelectorAll('[data-turn="user"]'));
    expect(bubbles.some((node) => node.textContent === "round on the total")).toBe(true);
    expect(screen.getByText("Sending…")).not.toBeNull();
  });

  it("shows the reply bar with the hint", () => {
    renderChat(ready(TURNS));
    expect(
      screen.getByText("Enter sends to Fix the tax · Esc gives the keyboard back"),
    ).not.toBeNull();
  });

  it("the reply bar is bound to this agent", () => {
    const { send } = renderChat(ready(TURNS));
    sendText("hello");
    expect(send).toHaveBeenCalledWith({ key: "term_a", text: "hello" });
  });

  it("shows the reply bubble on an empty conversation", () => {
    const { container } = renderChat(ready([]), {
      send: () => new Promise<ReplyResult>(() => undefined),
    });
    sendText("first words");
    expect(container.querySelectorAll('[data-turn="user"]')).toHaveLength(1);
  });

  it("delivered shows under the bubble, then the real turn takes over", async () => {
    const { container, rerender, props } = renderChat(ready(TURNS));
    sendText("round on the total");
    expect(await screen.findByText("Delivered")).not.toBeNull();
    const real: ChatViewState = {
      status: "ready",
      turns: [...TURNS, { role: "user", text: "round on the total" }],
      limited: false,
      at: Date.now() + 1000,
    };
    rerender(<ChatView {...props} view={real} />);
    const matching = Array.from(container.querySelectorAll('[data-turn="user"]')).filter(
      (node) => node.textContent === "round on the total",
    );
    expect(matching).toHaveLength(1);
    expect(screen.getAllByText("Delivered")).toHaveLength(1);
  });

  it("a delivered reply does not come back when a later turn arrives", async () => {
    const { container, rerender, props } = renderChat(ready(TURNS));
    sendText("round on the total");
    await screen.findByText("Delivered");
    const confirmed: ChatViewState = {
      status: "ready",
      turns: [...TURNS, { role: "user", text: "round on the total" }],
      limited: false,
      at: Date.now() + 1000,
    };
    rerender(<ChatView {...props} view={confirmed} />);
    const later: ChatViewState = {
      status: "ready",
      turns: [...confirmed.turns, { role: "agent", text: "done" }, { role: "user", text: "ok" }],
      limited: false,
      at: Date.now() + 2000,
    };
    rerender(<ChatView {...props} view={later} />);
    const matching = Array.from(container.querySelectorAll('[data-turn="user"]')).filter(
      (node) => node.textContent === "round on the total",
    );
    expect(matching).toHaveLength(1);
  });

  it("a failed send keeps the text and offers Retry", async () => {
    const { send } = renderChat(ready(TURNS), {
      send: async () => ({ ok: false, reason: "failed", message: "Orca isn't running" }),
    });
    sendText("hello");
    const retry = await screen.findByRole("button", { name: "Retry" });
    expect((field() as HTMLTextAreaElement).value).toBe("hello");
    expect(screen.getByRole("alert").textContent).toContain("Orca isn't running");
    fireEvent.click(retry);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("a menu agent shows Answer in Orca instead of the reply box", async () => {
    const { props } = renderChat(ready(TURNS), { agent: { ...AGENT, menu: true } });
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByText("Menus are answered in Orca")).not.toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Answer in Orca" }));
    });
    expect(props.onOpen).toHaveBeenCalledWith("term_a");
  });

  const MENU_VIEW: MenuView = {
    status: "ready",
    menu: {
      question: "Which colour?",
      options: [
        { key: "1", label: "Green", detail: "Choose green." },
        { key: "2", label: "Amber", detail: "Choose amber." },
      ],
      signature: "Which colour?\n1. Green\n2. Amber",
    },
  };

  it("keeps history and the draft when a limit pauses replies, retries and stale menu options", async () => {
    const { props, rerender, send } = renderChat(ready(TURNS), {
      send: async () => ({ ok: false, reason: "failed", message: "Dispatch failed" }),
    });
    sendText("my reply");
    await screen.findByRole("button", { name: "Retry" });
    const textbox = field();
    fireEvent.pointerDown(textbox);
    fireEvent.change(textbox, { target: { value: "updated draft" } });
    const notice = "Weekly limit resets Friday at 9 AM.";
    const agent: AgentRow = {
      ...AGENT,
      state: "rate-limited",
      failed: true,
      rateLimit: { message: notice },
      menu: true,
    };
    const menu = { view: MENU_VIEW, pick: vi.fn(async () => ({ ok: true as const })) };
    rerender(<ChatView {...props} agent={agent} menu={menu} />);
    expect(screen.getByRole("log").textContent).toContain("round()");
    expect(screen.getByText("Limit reached")).not.toBeNull();
    expect(screen.getByText(notice)).not.toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: /Retry|Answer|Send reply/ })).toBeNull();
    expect(props.keyboard).toHaveBeenLastCalledWith(false);
    expect(send).toHaveBeenCalledTimes(1);
    expect(menu.pick).not.toHaveBeenCalled();
    rerender(<ChatView {...props} agent={{ ...AGENT, menu: true }} menu={menu} />);
    expect(screen.getByRole("button", { name: "Answer Green" })).not.toBeNull();
    rerender(<ChatView {...props} />);
    expect((field() as HTMLTextAreaElement).value).toBe("updated draft");
    expect(screen.getByRole("button", { name: "Retry" })).not.toBeNull();
    expect(screen.queryByText(notice)).toBeNull();
  });

  it("a menu agent with a ready menu shows the options instead of Answer in Orca", () => {
    renderChat(ready(TURNS), {
      agent: { ...AGENT, menu: true },
      menu: { view: MENU_VIEW, pick: async () => ({ ok: true }) },
    });
    expect(screen.getByText("Which colour?")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Answer Green" })).not.toBeNull();
    expect(screen.getByRole("button", { name: "Answer Amber" })).not.toBeNull();
    expect(screen.queryByText("Menus are answered in Orca")).toBeNull();
    expect(screen.queryByRole("button", { name: "Answer in Orca" })).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("a pick's changed message survives the menu it refetched", async () => {
    let finish: (result: MenuPickResult) => void = () => {};
    const pick = () =>
      new Promise<MenuPickResult>((resolve) => {
        finish = resolve;
      });
    const { rerender, props } = renderChat(ready(TURNS), {
      agent: { ...AGENT, menu: true },
      menu: { view: MENU_VIEW, pick },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Answer Green" }));
    });
    const next: MenuView = {
      status: "ready",
      menu: {
        question: "Which size?",
        options: [{ key: "1", label: "Small", detail: "" }],
        signature: "Which size?\n1. Small",
      },
    };
    rerender(<ChatView {...props} agent={{ ...AGENT, menu: true }} menu={{ view: next, pick }} />);
    await act(async () => {
      finish({
        ok: false,
        reason: "changed",
        message: "This menu changed in Orca. Nothing was sent.",
      });
    });
    expect(screen.getByText("Which size?")).not.toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("This menu changed in Orca");
  });

  it("a menu agent with the menu off shows only Answer in Orca", () => {
    renderChat(ready(TURNS), {
      agent: { ...AGENT, menu: true },
      menu: { view: { status: "off" }, pick: async () => ({ ok: true }) },
    });
    expect(screen.getByText("Menus are answered in Orca")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Answer in Orca" })).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Answer Green" })).toBeNull();
  });

  it("a menu read error shows its message next to Answer in Orca", () => {
    renderChat(ready(TURNS), {
      agent: { ...AGENT, menu: true },
      menu: {
        view: { status: "error", message: "Orca timed out" },
        pick: async () => ({ ok: true }),
      },
    });
    expect(screen.getByText("Couldn't read this menu: Orca timed out")).not.toBeNull();
    expect(screen.queryByText("Menus are answered in Orca")).toBeNull();
    expect(screen.getByRole("button", { name: "Answer in Orca" })).not.toBeNull();
  });

  it("a menu refusal shows Not sent with Answer in Orca and keeps the reply box", async () => {
    const { props } = renderChat(ready(TURNS), {
      send: async () => ({ ok: false, reason: "menu", message: "Answer this one in Orca" }),
    });
    sendText("hello");
    const answer = await screen.findByRole("button", { name: "Answer in Orca" });
    expect(screen.getByText("Not sent")).not.toBeNull();
    expect((field() as HTMLTextAreaElement).value).toBe("hello");
    await act(async () => {
      fireEvent.click(answer);
    });
    expect(props.onOpen).toHaveBeenCalledWith("term_a");
  });

  it("the reply box comes back once the agent leaves the menu", () => {
    const { rerender, props } = renderChat(ready(TURNS), { agent: { ...AGENT, menu: true } });
    expect(screen.queryByRole("textbox")).toBeNull();
    rerender(<ChatView {...props} agent={{ ...AGENT, menu: false }} />);
    expect(screen.getByRole("textbox")).not.toBeNull();
  });

  it("a repeated reply is not confirmed by the earlier identical turn", async () => {
    const earlier: ChatTurn[] = [...TURNS, { role: "user", text: "ok" }];
    const { container, rerender, props } = renderChat(ready(earlier));
    sendText("ok");
    await screen.findByText("Delivered");
    const count = () =>
      Array.from(container.querySelectorAll('[data-turn="user"]')).filter(
        (node) => node.textContent === "ok",
      ).length;
    rerender(
      <ChatView {...props} view={{ status: "ready", turns: earlier, limited: false, at: 5000 }} />,
    );
    expect(count()).toBe(2);
    expect(container.querySelector('[data-slot="outgoing"]')).not.toBeNull();
    expect(screen.getAllByText("Delivered")).toHaveLength(1);
    rerender(
      <ChatView
        {...props}
        view={{
          status: "ready",
          turns: [...earlier, { role: "user", text: "ok" }],
          limited: false,
          at: 6000,
        }}
      />,
    );
    expect(container.querySelector('[data-slot="outgoing"]')).toBeNull();
    expect(screen.getAllByText("Delivered")).toHaveLength(1);
  });

  it("a failed reply is never confirmed", async () => {
    const turns: ChatTurn[] = [...TURNS, { role: "user", text: "ok" }];
    const { container } = renderChat(
      { status: "ready", turns, limited: false, at: 5000 },
      { send: async () => ({ ok: false, reason: "failed", message: "nope" }) },
    );
    sendText("ok");
    expect(await screen.findByRole("button", { name: "Retry" })).not.toBeNull();
    expect(container.querySelector('[data-slot="outgoing"]')).not.toBeNull();
  });

  it("a failed reply shows its receipt while the conversation is loading", async () => {
    renderChat(
      { status: "loading" },
      { send: async () => ({ ok: false, reason: "failed", message: "nope" }) },
    );
    sendText("hello");
    expect(await screen.findByRole("button", { name: "Retry" })).not.toBeNull();
  });
});

describe("confirmedBy", () => {
  const outgoing: Outgoing = {
    id: 1,
    text: "  round on the total ",
    status: "delivered",
    message: null,
    sentAt: 1000,
  };
  const turns: ChatTurn[] = [
    { role: "user", text: "round on the total" },
    { role: "agent", text: "ok" },
  ];

  it("confirmedBy ignores a matching turn read before the send", () => {
    expect(confirmedBy({ status: "ready", turns, limited: false, at: 900 }, outgoing, 0)).toBe(
      false,
    );
    expect(confirmedBy({ status: "ready", turns, limited: false, at: 1000 }, outgoing, 0)).toBe(
      false,
    );
  });

  it("is true once a later read holds more matching user turns than the baseline", () => {
    const view: ChatViewState = { status: "ready", turns, limited: false, at: 1001 };
    expect(confirmedBy(view, outgoing, 0)).toBe(true);
    expect(confirmedBy(view, outgoing, 1)).toBe(false);
  });

  it("is false unless the reply was delivered", () => {
    const view: ChatViewState = { status: "ready", turns, limited: false, at: 1001 };
    expect(confirmedBy(view, { ...outgoing, status: "failed" }, 0)).toBe(false);
    expect(confirmedBy(view, { ...outgoing, status: "sending" }, 0)).toBe(false);
  });

  it("is false when the last user turn differs or the view is not ready", () => {
    expect(
      confirmedBy(
        { status: "ready", turns: [{ role: "user", text: "other" }], limited: false, at: 2000 },
        outgoing,
        0,
      ),
    ).toBe(false);
    expect(confirmedBy({ status: "loading" }, outgoing, 0)).toBe(false);
  });

  it("the header pencil opens the rename field", () => {
    renderChat(ready(TURNS));
    fireEvent.click(screen.getByRole("button", { name: "Rename session: Fix the tax" }));
    const input = screen.getByLabelText("Session title") as HTMLInputElement;
    expect(input.value).toBe("Fix the tax");
    expect(document.activeElement).toBe(input);
  });

  it("Escape in the rename field does not leave the chat", () => {
    const { props } = renderChat(ready(TURNS));
    fireEvent.click(screen.getByRole("button", { name: "Rename session: Fix the tax" }));
    fireEvent.keyDown(screen.getByLabelText("Session title"), { key: "Escape" });
    expect(props.onBack).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Session title")).toBeNull();
  });

  it("Enter in the rename field calls onRename with the agent key", async () => {
    const { props } = renderChat(ready(TURNS));
    fireEvent.click(screen.getByRole("button", { name: "Rename session: Fix the tax" }));
    const input = screen.getByLabelText("Session title");
    fireEvent.change(input, { target: { value: "New" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(props.onRename).toHaveBeenCalledWith(AGENT.key, "New"));
  });

  it("double-clicking the chat title opens the rename field", () => {
    renderChat(ready(TURNS));
    fireEvent.doubleClick(screen.getByRole("heading", { name: "Fix the tax" }));
    expect(screen.getByLabelText("Session title")).not.toBeNull();
  });

  it("keeps the typed name when a chat rename fails", async () => {
    renderChat(ready(TURNS), {
      onRename: async () => ({ ok: false, message: "Orca CLI failed" }),
    });
    fireEvent.click(screen.getByRole("button", { name: "Rename session: Fix the tax" }));
    const input = screen.getByLabelText("Session title") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "New" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect((await screen.findByRole("alert")).textContent).toBe("Couldn't rename: Orca CLI failed");
    expect((screen.getByLabelText("Session title") as HTMLInputElement).value).toBe("New");
  });

  it("does not offer rename without a terminal", () => {
    renderChat(ready(TURNS), { agent: { ...AGENT, terminal: null } });
    const pencil = screen.getByRole("button", { name: "Rename session: Fix the tax" });
    expect(pencil.getAttribute("aria-disabled") ?? pencil.getAttribute("disabled")).not.toBeNull();
    fireEvent.click(pencil);
    fireEvent.doubleClick(screen.getByRole("heading", { name: "Fix the tax" }));
    expect(screen.queryByLabelText("Session title")).toBeNull();
  });
});
