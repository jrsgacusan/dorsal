import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MotionGlobalConfig } from "motion/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { AgentRow, OpenResult } from "../../../shared/agents";
import { createReplyStore, type SendReply } from "@/lib/replies";
import { Nudge } from "./Nudge";

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});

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
  menu: false,
  agent: "claude",
};

function mount(
  count: number,
  onShow = () => undefined,
  onDismiss = () => undefined,
  options: {
    agent?: AgentRow;
    send?: SendReply;
    onOpen?: (terminal: string) => Promise<OpenResult>;
  } = {},
) {
  const send = vi.fn(options.send ?? (async () => ({ ok: true as const })));
  const onOpen = vi.fn(options.onOpen ?? (async () => ({ ok: true as const })));
  const keyboard = vi.fn();
  render(
    <Nudge
      agent={options.agent ?? agent}
      count={count}
      now={NOW}
      onShow={onShow}
      onDismiss={onDismiss}
      replies={createReplyStore(send, () => 1000)}
      keyboard={keyboard}
      onOpen={onOpen}
    />,
  );
  return { send, onOpen, keyboard };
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

  it("shows a long message's trailing question whole, below a one-line context", () => {
    mount(1, undefined, undefined, {
      agent: {
        ...agent,
        lastMessage:
          "I compared both migrations against prod. The newer one drops a column that billing still reads, the older one is slower but safe. Which migration should I keep?",
      },
    });
    const question = screen.getByText("Which migration should I keep?");
    expect(question.className).not.toContain("line-clamp");
    const context = screen.getByText(
      "I compared both migrations against prod. The newer one drops a column that billing still reads, the older one is slower but safe.",
    );
    expect(context.className).toContain("line-clamp-1");
  });

  it("shows a Markdown question as plain text", () => {
    mount(1, undefined, undefined, {
      agent: { ...agent, lastMessage: "**Which** `migration`?" },
    });
    const region = screen.getByRole("region", { name: "Dorsal nudge" });
    expect(region.textContent).toContain("Which migration?");
    expect(region.textContent).not.toContain("**");
    expect(region.textContent).not.toContain("`");
  });

  it("shows the needs-you mascot", () => {
    mount(1);
    const mascot = screen
      .getByRole("region", { name: "Dorsal nudge" })
      .querySelector('[data-slot="mascot"]');
    expect(mascot?.getAttribute("data-mood")).toBe("needs-you");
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

  it("Show in Orca opens the agent's terminal in Orca", async () => {
    const { onOpen } = mount(1);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Show in Orca" }));
    });
    expect(onOpen).toHaveBeenCalledWith("term_a");
  });

  it("a failed open from Show in Orca is shown", async () => {
    mount(1, undefined, undefined, {
      onOpen: async () => ({ ok: false, message: "terminal_handle_stale" }),
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Show in Orca" }));
    });
    expect(screen.getByRole("alert").textContent).toContain("terminal_handle_stale");
  });

  it("has no Show in Orca without a terminal", () => {
    mount(1, undefined, undefined, { agent: { ...agent, terminal: null } });
    expect(screen.queryByRole("button", { name: "Show in Orca" })).toBeNull();
  });

  it("opens a pane-only nudge without offering terminal writes", async () => {
    const { onOpen } = mount(1, undefined, undefined, {
      agent: { ...agent, terminal: null, openPane: { worktreeId: "wt", paneKey: "pane" } },
    });
    expect(screen.queryByRole("textbox")).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Show in Orca" }));
    });
    expect(onOpen).toHaveBeenCalledWith(agent.key);
  });

  it("does not ask for an answer from a rate-limited agent", () => {
    mount(1, undefined, undefined, { agent: { ...agent, state: "rate-limited", menu: true } });
    expect(screen.queryByRole("region", { name: "Dorsal nudge" })).toBeNull();
  });

  it("a menu agent shows Answer in Orca and no Show in Orca", () => {
    mount(1, undefined, undefined, { agent: { ...agent, menu: true } });
    expect(screen.getByRole("button", { name: "Answer in Orca" })).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Show in Orca" })).toBeNull();
  });

  it("Dismiss calls onDismiss", () => {
    const onDismiss = vi.fn();
    mount(1, undefined, onDismiss);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("the nudge reply goes to the nudge's agent", () => {
    const { send, keyboard } = mount(1);
    const field = screen.getByRole("textbox", { name: "Reply to checkout fix" });
    fireEvent.change(field, { target: { value: "keep the new one" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(send).toHaveBeenCalledWith({ key: "a", text: "keep the new one" });
    expect(keyboard).toHaveBeenLastCalledWith(false);
  });

  it("shows the nudge hint", () => {
    mount(1);
    expect(screen.getByText("Enter sends to this agent")).not.toBeNull();
  });

  it("the nudge shows its own receipt", async () => {
    mount(1);
    const field = screen.getByRole("textbox", { name: "Reply to checkout fix" });
    fireEvent.change(field, { target: { value: "keep the new one" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(await screen.findByText("Delivered")).not.toBeNull();
  });

  it("a menu agent shows Answer in Orca", async () => {
    const { onOpen } = mount(1, undefined, undefined, { agent: { ...agent, menu: true } });
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByText("Menus are answered in Orca")).not.toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Answer in Orca" }));
    });
    expect(onOpen).toHaveBeenCalledWith("term_a");
  });

  it("a failed open from Answer in Orca is shown", async () => {
    mount(1, undefined, undefined, {
      agent: { ...agent, menu: true },
      onOpen: async () => ({ ok: false, message: "terminal_handle_stale" }),
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Answer in Orca" }));
    });
    expect(screen.getByRole("alert").textContent).toContain("terminal_handle_stale");
  });

  it("a menu refusal shows Not sent with Answer in Orca and keeps the reply box", async () => {
    mount(1, undefined, undefined, {
      send: async () => ({ ok: false, reason: "menu", message: "Answer this one in Orca" }),
    });
    const field = screen.getByRole("textbox", { name: "Reply to checkout fix" });
    fireEvent.change(field, { target: { value: "hello" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(await screen.findByRole("button", { name: "Answer in Orca" })).not.toBeNull();
    expect(screen.getByText("Not sent")).not.toBeNull();
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("hello");
  });

  it("Show in list is still there", () => {
    mount(1);
    expect(screen.getByRole("button", { name: "Show in list" })).not.toBeNull();
  });
});
