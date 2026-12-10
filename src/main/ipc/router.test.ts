import { EventEmitter } from "node:events";
import { initTRPC } from "@trpc/server";
import { describe, expect, it, vi } from "vitest";
import type { AgentRow, AgentsView, ChatView } from "../../shared/agents";
import type { DisplayOption, Layout, Placement } from "../../shared/layout";
import { DEFAULT_APPEARANCE, PRESETS } from "../../shared/theme";
import type { Appearance, AppearanceState, Palette } from "../../shared/theme";
import { createAppearanceSource, createSystemAppearance } from "../appearance";
import { createAppearanceSettings, createMemoryStore } from "../settings";
import { createAppRouter } from "./router";
import type { RouterDeps } from "./router";

const ready: AgentsView = { status: "ready", agents: [], at: 1 };

const tab: Layout = { anchor: "menu-bar", shape: "tab", maxHeight: 600, notch: null };
const capsule: Layout = { anchor: "corner", shape: "capsule", maxHeight: 900, notch: null };

const connected: DisplayOption[] = [
  { id: 1, label: "LG", main: false, connected: true },
  { id: 2, label: "Built-in", main: true, connected: true },
];

function agent(terminal: string | null, sessionId: string | null = null): AgentRow {
  return {
    key: terminal ?? "k",
    state: "working",
    failed: false,
    title: "t",
    repo: "r",
    worktree: "w",
    lastMessage: "",
    updatedAt: null,
    terminal,
    sessionId,
    menu: false,
    agent: "claude",
  };
}

function screenRows(cursor: string, question = "Which colour?"): string[] {
  const row = (key: string, label: string) => `  ${cursor === key ? "❯" : " "} ${key}. ${label}`;
  return [
    "  Ask · Colour",
    `  ${question}`,
    row("1", "Green"),
    "       Choose green.",
    row("2", "Amber"),
    "       Choose amber.",
    row("3", "Red"),
    "       Choose red.",
    row("4", "Type something else"),
    "  ↑/↓ to navigate · enter to select · esc to cancel",
  ];
}

const SIGNATURE =
  "  Ask · Colour\n  Which colour?\n    1. Green\n       Choose green.\n    2. Amber\n       Choose amber.\n    3. Red\n       Choose red.\n    4. Type something else";

function setup(
  view: AgentsView = ready,
  options: {
    placement?: Placement;
    displays?: DisplayOption[];
    menuAnswers?: boolean;
    appearance?: RouterDeps["appearance"];
  } = {},
) {
  const events = new EventEmitter();
  const layoutEvents = new EventEmitter();
  const commands = new EventEmitter();
  const saved = {
    value: options.placement ?? { anchor: "menu-bar", displayId: null, displayLabel: null },
  };
  const settings = {
    get: vi.fn((): Placement => saved.value),
    set: vi.fn((next: Placement) => {
      saved.value = next;
    }),
  };
  const overlay = {
    setInteractive: vi.fn(),
    relocated: vi.fn(),
    setExpanded: vi.fn(),
    takeKeyboard: vi.fn(),
    releaseKeyboard: vi.fn(),
    layout: vi.fn((): Layout => tab),
    events: layoutEvents,
  };
  const orca = {
    renameTerminal: vi.fn(
      async (
        _handle: string,
        _title: string,
      ): Promise<{ ok: true } | { ok: false; kind: "spawn"; message: string }> => ({ ok: true }),
    ),
    closeTerminal: vi.fn(
      async (
        _handle: string,
      ): Promise<{ ok: true } | { ok: false; kind: "spawn"; message: string }> => ({
        ok: true,
      }),
    ),
    openTerminal: vi.fn(
      async (): Promise<{ ok: true } | { ok: false; kind: "orca"; message: string }> => ({
        ok: true,
      }),
    ),
    sendReply: vi.fn(
      async (
        _handle: string,
        _text: string,
      ): Promise<
        { ok: true } | { ok: false; kind: "orca" | "prompt-blocked"; message: string }
      > => ({
        ok: true,
      }),
    ),
    readScreen: vi.fn(
      async (
        _handle: string,
      ): Promise<
        { ok: true; result: string[] } | { ok: false; kind: "orca"; message: string }
      > => ({ ok: true, result: screenRows("1") }),
    ),
    sendKey: vi.fn(
      async (
        _handle: string,
        _key: string,
      ): Promise<{ ok: true } | { ok: false; kind: "orca"; message: string }> => ({ ok: true }),
    ),
    sendEnter: vi.fn(
      async (
        _handle: string,
      ): Promise<{ ok: true } | { ok: false; kind: "orca"; message: string }> => ({
        ok: true,
      }),
    ),
  };
  const menuState = { on: options.menuAnswers ?? false };
  const menuSettings = {
    get: vi.fn((): boolean => menuState.on),
    set: vi.fn((value: boolean) => {
      menuState.on = value;
    }),
  };
  const watched: { sessionId: string; signal: AbortSignal }[] = [];
  const conversation = {
    watch: vi.fn(async function* (
      sessionId: string,
      signal: AbortSignal,
    ): AsyncGenerator<ChatView> {
      watched.push({ sessionId, signal });
      yield { status: "loading" };
      yield { status: "ready", turns: [{ role: "user", text: "hi" }], limited: false, at: 1 };
      await new Promise<void>((resolve) => {
        if (signal.aborted) return resolve();
        signal.addEventListener("abort", () => resolve(), { once: true });
      });
    }),
  };
  const links = { open: vi.fn(async (): Promise<void> => undefined) };
  const visibilityEvents = new EventEmitter();
  const visibility = {
    state: () => ({ visible: true, seq: 0 }),
    settled: vi.fn(),
    events: visibilityEvents,
  };
  const appearanceEvents = new EventEmitter();
  const appearanceState: AppearanceState = {
    appearance: DEFAULT_APPEARANCE,
    system: { dark: true, accent: null, reduceTransparency: false },
  };
  const appearance = {
    get: vi.fn((): AppearanceState => appearanceState),
    set: vi.fn((_next: Appearance) => undefined),
    events: appearanceEvents,
  };
  const refresh = vi.fn();
  const wait = vi.fn(async (): Promise<void> => undefined);
  const seen = { mark: vi.fn() };
  const renames = { set: vi.fn() };
  const router = createAppRouter({
    poller: { current: () => view, events, refresh },
    seen,
    renames,
    overlay,
    visibility,
    commands,
    orca,
    menuSettings,
    wait,
    conversation,
    links,
    displays: () => options.displays ?? connected,
    settings,
    appearance: options.appearance ?? appearance,
  });
  const createCaller = initTRPC.create().createCallerFactory(router);
  return {
    refresh,
    seen,
    renames,
    events,
    layoutEvents,
    commands,
    overlay,
    settings,
    orca,
    wait,
    menuSettings,
    menuState,
    conversation,
    links,
    watched,
    visibility,
    visibilityEvents,
    appearance,
    appearanceEvents,
    appearanceState,
    createCaller,
  };
}

describe("app router", () => {
  it("snapshot returns the poller's current view", async () => {
    const { createCaller } = setup({ status: "error", message: "nope" });
    expect(await createCaller({}).agents.snapshot()).toEqual({ status: "error", message: "nope" });
  });

  it("onChange yields each change and stops when aborted", async () => {
    const { createCaller, events } = setup();
    const controller = new AbortController();
    const stream = await createCaller({}, { signal: controller.signal }).agents.onChange();
    const iterator = stream[Symbol.asyncIterator]();
    expect(await iterator.next()).toEqual({ done: false, value: ready });
    const first = iterator.next();
    const second: AgentsView = { status: "loading" };
    events.emit("change", ready);
    expect(await first).toEqual({ done: false, value: ready });
    const next = iterator.next();
    events.emit("change", second);
    expect(await next).toEqual({ done: false, value: second });
    const last = iterator.next();
    controller.abort();
    expect((await last).done).toBe(true);
    expect(events.listenerCount("change")).toBe(0);
  });

  it("onChange yields the current view first", async () => {
    const current: AgentsView = { status: "error", message: "now" };
    const { createCaller } = setup(current);
    const controller = new AbortController();
    const stream = await createCaller({}, { signal: controller.signal }).agents.onChange();
    const iterator = stream[Symbol.asyncIterator]();
    expect(await iterator.next()).toEqual({ done: false, value: current });
    controller.abort();
  });

  it("opens a terminal that is in the snapshot", async () => {
    const view: AgentsView = { status: "ready", agents: [agent("term_a")], at: 1 };
    const { createCaller, orca } = setup(view);
    expect(await createCaller({}).agents.open({ terminal: "term_a" })).toEqual({ ok: true });
    expect(orca.openTerminal).toHaveBeenCalledWith("term_a");
  });

  it("opens a known row by pane when it has neither a chat session nor a writable terminal", async () => {
    const openPane = { worktreeId: "repo::/tree", paneKey: "tab:leaf" };
    const row = { ...agent(null), openPane };
    const { createCaller, orca, seen } = setup({
      status: "ready",
      agents: [agent("term_b"), row],
      at: 1,
    });
    const { agents } = createCaller({});
    expect(await agents.open({ terminal: row.key })).toEqual({ ok: true });
    expect(orca.openTerminal).toHaveBeenCalledWith(openPane);
    expect(seen.mark).toHaveBeenCalledWith(row.key, null, ["term_b", row.key]);
    expect(await agents.reply({ key: row.key, text: "hello" })).toMatchObject({ ok: false });
    expect(await agents.rename({ key: row.key, title: "Changed" })).toMatchObject({ ok: false });
    expect(await agents.close({ key: row.key })).toMatchObject({ ok: false });
    expect(orca.sendReply).not.toHaveBeenCalled();
    expect(orca.renameTerminal).not.toHaveBeenCalled();
    expect(orca.closeTerminal).not.toHaveBeenCalled();
    expect(orca.openTerminal).toHaveBeenCalledTimes(1);
  });

  it("refuses a row key with no open target and an ambiguous target", async () => {
    const row = {
      ...agent(null),
      key: "term_b",
      openPane: { worktreeId: "repo::/tree", paneKey: "tab:leaf" },
    };
    const { createCaller, orca, seen } = setup({
      status: "ready",
      agents: [agent(null), row, { ...agent("term_b"), key: "other" }],
      at: 1,
    });
    const { agents } = createCaller({});
    expect(await agents.open({ terminal: "k" })).toMatchObject({ ok: false });
    expect(await agents.open({ terminal: "term_b" })).toMatchObject({ ok: false });
    expect(orca.openTerminal).not.toHaveBeenCalled();
    expect(seen.mark).not.toHaveBeenCalled();
  });

  it("refuses a terminal that is not in the snapshot", async () => {
    const view: AgentsView = { status: "ready", agents: [agent("term_a")], at: 1 };
    const { createCaller, orca } = setup(view);
    expect(await createCaller({}).agents.open({ terminal: "term_other" })).toEqual({
      ok: false,
      message: "That agent is no longer in Orca",
    });
    expect(orca.openTerminal).not.toHaveBeenCalled();
  });

  it("refuses while the list is not ready", async () => {
    const { createCaller, orca } = setup({ status: "loading" });
    expect(await createCaller({}).agents.open({ terminal: "term_a" })).toEqual({
      ok: false,
      message: "Orca isn't ready yet. Try again in a moment",
    });
    expect(orca.openTerminal).not.toHaveBeenCalled();
  });

  it("passes Orca's failure through", async () => {
    const view: AgentsView = { status: "ready", agents: [agent("term_a")], at: 1 };
    const { createCaller, orca } = setup(view);
    orca.openTerminal.mockResolvedValueOnce({
      ok: false,
      kind: "orca",
      message: "terminal_handle_stale",
    });
    expect(await createCaller({}).agents.open({ terminal: "term_a" })).toEqual({
      ok: false,
      message: "terminal_handle_stale",
    });
  });

  describe("close", () => {
    const withRow = (overrides: Partial<AgentRow> = {}): AgentsView => ({
      status: "ready",
      agents: [{ ...agent("term_a"), key: "a", ...overrides }],
      at: 1,
    });

    it("closes the row's own terminal and refreshes", async () => {
      const { createCaller, orca, refresh } = setup(withRow());
      expect(await createCaller({}).agents.close({ key: "a" })).toEqual({ ok: true });
      expect(orca.closeTerminal).toHaveBeenCalledTimes(1);
      expect(orca.closeTerminal).toHaveBeenCalledWith("term_a");
      expect(refresh).toHaveBeenCalled();
    });

    it("refuses an unknown key", async () => {
      const { createCaller, orca } = setup(withRow());
      expect(await createCaller({}).agents.close({ key: "zzz" })).toEqual({
        ok: false,
        message: "That agent is no longer in Orca",
      });
      expect(orca.closeTerminal).not.toHaveBeenCalled();
    });

    it("refuses a row with no terminal", async () => {
      const { createCaller, orca } = setup(withRow({ terminal: null }));
      expect(await createCaller({}).agents.close({ key: "a" })).toEqual({
        ok: false,
        message: "That agent has no terminal yet",
      });
      expect(orca.closeTerminal).not.toHaveBeenCalled();
    });

    it("refuses when Orca is not ready", async () => {
      const { createCaller, orca } = setup({ status: "loading" });
      expect(await createCaller({}).agents.close({ key: "a" })).toEqual({
        ok: false,
        message: "Orca isn't ready yet. Try again in a moment",
      });
      expect(orca.closeTerminal).not.toHaveBeenCalled();
    });

    it("passes Orca's failure through and still refreshes", async () => {
      const { createCaller, orca, refresh } = setup(withRow());
      orca.closeTerminal.mockResolvedValueOnce({
        ok: false,
        kind: "spawn",
        message: "Orca CLI failed",
      });
      expect(await createCaller({}).agents.close({ key: "a" })).toEqual({
        ok: false,
        message: "Orca CLI failed",
      });
      expect(refresh).toHaveBeenCalled();
    });

    it("rejects an empty key", async () => {
      const { createCaller } = setup(withRow());
      await expect(createCaller({}).agents.close({ key: "" })).rejects.toThrow();
    });
  });

  describe("agents.rename", () => {
    const view: AgentsView = { status: "ready", agents: [agent("term_a")], at: 1 };

    it("renames the terminal and stores the trimmed name", async () => {
      const { createCaller, orca, renames, refresh } = setup(view);
      const result = await createCaller({}).agents.rename({
        key: "term_a",
        title: "  Cart race  ",
      });
      expect(result).toEqual({ ok: true });
      expect(orca.renameTerminal).toHaveBeenCalledWith("term_a", "Cart race");
      expect(renames.set).toHaveBeenCalledWith("term_a", "Cart race", ["term_a"]);
      expect(refresh).toHaveBeenCalled();
    });

    it("treats a name of only spaces as a reset", async () => {
      const { createCaller, orca, renames } = setup(view);
      expect(await createCaller({}).agents.rename({ key: "term_a", title: "   " })).toEqual({
        ok: true,
      });
      expect(orca.renameTerminal).toHaveBeenCalledWith("term_a", "");
      expect(renames.set).toHaveBeenCalledWith("term_a", "", ["term_a"]);
    });

    it("refuses a name over 200 characters without calling Orca", async () => {
      const { createCaller, orca } = setup(view);
      const result = await createCaller({}).agents.rename({
        key: "term_a",
        title: "x".repeat(201),
      });
      expect(result).toEqual({
        ok: false,
        message: "That name is too long (200 characters at most)",
      });
      expect(orca.renameTerminal).not.toHaveBeenCalled();
    });

    it("reports a rename Dorsal could not save", async () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      const { createCaller, renames, refresh } = setup(view);
      renames.set.mockImplementationOnce(() => {
        throw new Error("disk full");
      });
      expect(await createCaller({}).agents.rename({ key: "term_a", title: "New" })).toEqual({
        ok: false,
        message: "Renamed in Orca, but Dorsal couldn't save the name",
      });
      expect(refresh).toHaveBeenCalled();
    });

    it("accepts a name of exactly 200 characters", async () => {
      const { createCaller, orca } = setup(view);
      const title = "x".repeat(200);
      expect(await createCaller({}).agents.rename({ key: "term_a", title })).toEqual({ ok: true });
      expect(orca.renameTerminal).toHaveBeenCalledWith("term_a", title);
    });

    it("returns Orca's failure and does not store", async () => {
      const { createCaller, orca, renames } = setup(view);
      orca.renameTerminal.mockResolvedValueOnce({
        ok: false,
        kind: "spawn",
        message: "Orca CLI failed",
      });
      expect(await createCaller({}).agents.rename({ key: "term_a", title: "New" })).toEqual({
        ok: false,
        message: "Orca CLI failed",
      });
      expect(renames.set).not.toHaveBeenCalled();
    });

    it("says Orca isn't running", async () => {
      const { createCaller, orca } = setup({ status: "orca-not-running", message: "x" });
      expect(await createCaller({}).agents.rename({ key: "term_a", title: "New" })).toEqual({
        ok: false,
        message: "Orca isn't running",
      });
      expect(orca.renameTerminal).not.toHaveBeenCalled();
    });

    it("says Orca isn't ready while loading", async () => {
      const { createCaller } = setup({ status: "loading" });
      expect(await createCaller({}).agents.rename({ key: "term_a", title: "New" })).toEqual({
        ok: false,
        message: "Orca isn't ready yet. Try again in a moment",
      });
    });

    it("refuses an unknown key", async () => {
      const { createCaller, orca } = setup(view);
      expect(await createCaller({}).agents.rename({ key: "nope", title: "New" })).toEqual({
        ok: false,
        message: "That agent is no longer in Orca",
      });
      expect(orca.renameTerminal).not.toHaveBeenCalled();
    });

    it("refuses a row without a terminal", async () => {
      const { createCaller, orca } = setup({
        status: "ready",
        agents: [agent(null, "s1")],
        at: 1,
      });
      expect(await createCaller({}).agents.rename({ key: "k", title: "New" })).toEqual({
        ok: false,
        message: "That agent has no terminal yet",
      });
      expect(orca.renameTerminal).not.toHaveBeenCalled();
    });
  });

  describe("reply", () => {
    function two(overrides: Partial<AgentRow> = {}): AgentsView {
      return {
        status: "ready",
        agents: [{ ...agent("term_a"), ...overrides }, agent("term_b")],
        at: 1,
      };
    }

    it("reply sends to the terminal of the agent with that key", async () => {
      const { createCaller, orca, refresh } = setup(two());
      expect(await createCaller({}).agents.reply({ key: "term_a", text: "hi" })).toEqual({
        ok: true,
      });
      expect(orca.sendReply).toHaveBeenCalledWith("term_a", "hi");
      expect(refresh).toHaveBeenCalled();
    });

    it("reply resolves the key at send time", async () => {
      const { createCaller, orca } = setup(two());
      await createCaller({}).agents.reply({ key: "term_a", text: "hi" });
      expect(orca.sendReply).toHaveBeenCalledTimes(1);
      expect(orca.sendReply).not.toHaveBeenCalledWith("term_b", "hi");
    });

    it("reply to a menu agent sends nothing", async () => {
      const { createCaller, orca } = setup(two({ menu: true }));
      expect(await createCaller({}).agents.reply({ key: "term_a", text: "hi" })).toEqual({
        ok: false,
        reason: "menu",
        message: "Answer this one in Orca",
      });
      expect(orca.sendReply).not.toHaveBeenCalled();
    });

    it("reply refused with prompt-blocked is a menu", async () => {
      const { createCaller, orca } = setup(two());
      orca.sendReply.mockResolvedValueOnce({
        ok: false,
        kind: "prompt-blocked",
        message: "blocked",
      });
      expect(await createCaller({}).agents.reply({ key: "term_a", text: "hi" })).toMatchObject({
        ok: false,
        reason: "menu",
      });
    });

    it("a failed send is reported with Orca's message", async () => {
      const { createCaller, orca } = setup(two());
      orca.sendReply.mockResolvedValueOnce({ ok: false, kind: "orca", message: "no pane" });
      expect(await createCaller({}).agents.reply({ key: "term_a", text: "hi" })).toEqual({
        ok: false,
        reason: "failed",
        message: "no pane",
      });
    });

    it("reply to an unknown key fails", async () => {
      const { createCaller, orca } = setup(two());
      expect(await createCaller({}).agents.reply({ key: "gone", text: "hi" })).toEqual({
        ok: false,
        reason: "failed",
        message: "That agent is no longer in Orca",
      });
      expect(orca.sendReply).not.toHaveBeenCalled();
    });

    it("reply to an agent with no terminal fails", async () => {
      const { createCaller, orca } = setup({
        status: "ready",
        agents: [{ ...agent("term_a"), key: "k1", terminal: null }],
        at: 1,
      });
      expect(await createCaller({}).agents.reply({ key: "k1", text: "hi" })).toEqual({
        ok: false,
        reason: "failed",
        message: "That agent has no terminal yet",
      });
      expect(orca.sendReply).not.toHaveBeenCalled();
    });

    it("rejects a rate-limited reply even when the row still reports a menu and terminal", async () => {
      const row: AgentRow = { ...agent("term_a"), state: "rate-limited", menu: true };
      const { createCaller, orca } = setup({ status: "ready", agents: [row], at: 1 });
      expect(await createCaller({}).agents.reply({ key: row.key, text: "hello" })).toMatchObject({
        ok: false,
        reason: "failed",
        message: expect.stringContaining("rate limited"),
      });
      expect(orca.sendReply).not.toHaveBeenCalled();
    });

    it("reply while Orca is not ready fails", async () => {
      const { createCaller, orca } = setup({ status: "loading" });
      expect(await createCaller({}).agents.reply({ key: "term_a", text: "hi" })).toEqual({
        ok: false,
        reason: "failed",
        message: "Orca isn't ready yet. Try again in a moment",
      });
      expect(orca.sendReply).not.toHaveBeenCalled();
    });

    it("reply resolves the key to its own row's terminal", async () => {
      const { createCaller, orca } = setup({
        status: "ready",
        agents: [
          { ...agent("term_a"), key: "k1" },
          { ...agent("term_b"), key: "k2" },
        ],
        at: 1,
      });
      await createCaller({}).agents.reply({ key: "k2", text: "hi" });
      expect(orca.sendReply).toHaveBeenCalledTimes(1);
      expect(orca.sendReply).toHaveBeenCalledWith("term_b", "hi");
    });

    it("a blank reply fails with a readable message", async () => {
      const { createCaller, orca } = setup(two());
      for (const text of ["   ", ""]) {
        expect(await createCaller({}).agents.reply({ key: "term_a", text })).toEqual({
          ok: false,
          reason: "failed",
          message: "There's nothing to send",
        });
      }
      expect(orca.sendReply).not.toHaveBeenCalled();
    });

    it("an over-long reply fails with a readable message", async () => {
      const { createCaller, orca } = setup(two());
      expect(
        await createCaller({}).agents.reply({ key: "term_a", text: "x".repeat(8001) }),
      ).toEqual({
        ok: false,
        reason: "failed",
        message: "That reply is too long (8000 characters at most)",
      });
      expect(orca.sendReply).not.toHaveBeenCalled();
    });
  });

  it("keyboard take and release", async () => {
    const { createCaller, overlay } = setup();
    await createCaller({}).overlay.keyboard({ take: true });
    expect(overlay.takeKeyboard).toHaveBeenCalledTimes(1);
    expect(overlay.releaseKeyboard).not.toHaveBeenCalled();
    await createCaller({}).overlay.keyboard({ take: false });
    expect(overlay.releaseKeyboard).toHaveBeenCalledTimes(1);
  });

  it("conversation streams the watcher's views", async () => {
    const view: AgentsView = { status: "ready", agents: [agent("term_a", "s-1")], at: 1 };
    const { createCaller, conversation } = setup(view);
    const controller = new AbortController();
    const stream = await createCaller({}, { signal: controller.signal }).agents.conversation({
      sessionId: "s-1",
    });
    const iterator = stream[Symbol.asyncIterator]();
    expect(await iterator.next()).toEqual({ done: false, value: { status: "loading" } });
    expect(await iterator.next()).toEqual({
      done: false,
      value: { status: "ready", turns: [{ role: "user", text: "hi" }], limited: false, at: 1 },
    });
    expect(conversation.watch).toHaveBeenCalledWith("s-1", expect.any(AbortSignal));
    controller.abort();
  });

  it("conversation ends with an error when the session is unknown", async () => {
    const view: AgentsView = { status: "ready", agents: [agent("term_a", "s-1")], at: 1 };
    const { createCaller, conversation } = setup(view);
    const stream = await createCaller({}).agents.conversation({ sessionId: "gone" });
    const iterator = stream[Symbol.asyncIterator]();
    expect(await iterator.next()).toEqual({
      done: false,
      value: { status: "error", message: "That agent is no longer in Orca" },
    });
    expect((await iterator.next()).done).toBe(true);
    expect(conversation.watch).not.toHaveBeenCalled();
  });

  it("conversation stops the watcher when unsubscribed", async () => {
    const view: AgentsView = { status: "ready", agents: [agent("term_a", "s-1")], at: 1 };
    const { createCaller, watched } = setup(view);
    const controller = new AbortController();
    const stream = await createCaller({}, { signal: controller.signal }).agents.conversation({
      sessionId: "s-1",
    });
    const iterator = stream[Symbol.asyncIterator]();
    await iterator.next();
    await iterator.next();
    const pending = iterator.next();
    expect(watched[0]?.signal.aborted).toBe(false);
    controller.abort();
    expect((await pending).done).toBe(true);
    expect(watched[0]?.signal.aborted).toBe(true);
  });

  it("conversation rejects a session id that looks like a flag", async () => {
    const view: AgentsView = { status: "ready", agents: [agent("term_a", "s-1")], at: 1 };
    const { createCaller, conversation } = setup(view);
    const controller = new AbortController();
    await expect(
      createCaller({}, { signal: controller.signal }).agents.conversation({
        sessionId: "--environment",
      }),
    ).rejects.toThrow();
    expect(conversation.watch).not.toHaveBeenCalled();
  });

  it("links.open reports a failed open", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { createCaller, links } = setup();
    links.open.mockRejectedValueOnce(new Error("no handler"));
    expect(await createCaller({}).links.open({ url: "https://example.com/" })).toEqual({
      ok: false,
      message: "Couldn't open that link",
    });
  });

  it("links.open opens http and https and mailto", async () => {
    const { createCaller, links } = setup();
    for (const url of ["http://example.com/", "https://example.com/a?b=1", "mailto:a@b.co"]) {
      expect(await createCaller({}).links.open({ url })).toEqual({ ok: true });
      expect(links.open).toHaveBeenLastCalledWith(url);
    }
    expect(links.open).toHaveBeenCalledTimes(3);
  });

  it("links.open refuses other protocols", async () => {
    const { createCaller, links } = setup();
    for (const url of ["javascript:alert(1)", "file:///etc/passwd", "not a url"]) {
      expect(await createCaller({}).links.open({ url })).toEqual({
        ok: false,
        message: "That link can't be opened",
      });
    }
    expect(links.open).not.toHaveBeenCalled();
  });

  it("markSeen marks the turn with the current agent keys and refreshes", async () => {
    const view: AgentsView = {
      status: "ready",
      agents: [
        { ...agent("t1"), key: "a" },
        { ...agent("t2"), key: "b" },
      ],
      at: 1,
    };
    const { createCaller, seen, refresh } = setup(view);
    await createCaller({}).agents.markSeen({ key: "a", updatedAt: 5 });
    expect(seen.mark).toHaveBeenCalledWith("a", 5, ["a", "b"]);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("markSeen does nothing before the agent list is ready", async () => {
    const { createCaller, seen, refresh } = setup({ status: "loading" });
    await createCaller({}).agents.markSeen({ key: "a", updatedAt: 5 });
    expect(seen.mark).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("open marks the agent seen when Orca opened it", async () => {
    const view: AgentsView = {
      status: "ready",
      agents: [{ ...agent("term_a"), key: "a", updatedAt: 7 }],
      at: 1,
    };
    const { createCaller, seen } = setup(view);
    await createCaller({}).agents.open({ terminal: "term_a" });
    expect(seen.mark).toHaveBeenCalledWith("a", 7, ["a"]);
  });

  it("open still succeeds and refreshes when marking seen throws", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const view: AgentsView = {
      status: "ready",
      agents: [{ ...agent("term_a"), key: "a", updatedAt: 7 }],
      at: 1,
    };
    const { createCaller, seen, refresh } = setup(view);
    seen.mark.mockImplementation(() => {
      throw new Error("disk full");
    });
    expect(await createCaller({}).agents.open({ terminal: "term_a" })).toEqual({ ok: true });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("markSeen logs and does not throw when marking seen throws", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const view: AgentsView = { status: "ready", agents: [{ ...agent("t1"), key: "a" }], at: 1 };
    const { createCaller, seen } = setup(view);
    seen.mark.mockImplementation(() => {
      throw new Error("disk full");
    });
    await expect(
      createCaller({}).agents.markSeen({ key: "a", updatedAt: 5 }),
    ).resolves.toBeUndefined();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("open does not mark it when Orca failed", async () => {
    const view: AgentsView = { status: "ready", agents: [agent("term_a")], at: 1 };
    const { createCaller, orca, seen } = setup(view);
    orca.openTerminal.mockResolvedValueOnce({ ok: false, kind: "orca", message: "stale" });
    await createCaller({}).agents.open({ terminal: "term_a" });
    expect(seen.mark).not.toHaveBeenCalled();
  });

  it("onGroupChange yields each batch the poller emits", async () => {
    const { createCaller, events } = setup();
    const controller = new AbortController();
    const stream = await createCaller({}, { signal: controller.signal }).agents.onGroupChange();
    const iterator = stream[Symbol.asyncIterator]();
    const first = iterator.next();
    const batch = [
      { key: "a", title: "t", lastMessage: "?", updatedAt: 1, from: "working", to: "needs-you" },
    ];
    events.emit("groups", batch);
    expect(await first).toEqual({ done: false, value: batch });
    const last = iterator.next();
    controller.abort();
    expect((await last).done).toBe(true);
    expect(events.listenerCount("groups")).toBe(0);
  });

  it("setInteractive forwards the boolean and rejects a non-boolean", async () => {
    const { createCaller, overlay } = setup();
    await createCaller({}).overlay.setInteractive({ interactive: true });
    await createCaller({}).overlay.setInteractive({ interactive: false });
    expect(overlay.setInteractive.mock.calls).toEqual([[true], [false]]);
    await expect(
      createCaller({}).overlay.setInteractive({ interactive: "yes" as unknown as boolean }),
    ).rejects.toThrow();
    expect(overlay.setInteractive).toHaveBeenCalledTimes(2);
  });

  it("relocated forwards the seq and rejects negative and fractional seqs", async () => {
    const { createCaller, overlay } = setup();
    await createCaller({}).overlay.relocated({ seq: 3 });
    expect(overlay.relocated).toHaveBeenCalledWith(3);
    await expect(createCaller({}).overlay.relocated({ seq: -1 })).rejects.toThrow();
    await expect(createCaller({}).overlay.relocated({ seq: 1.5 })).rejects.toThrow();
    expect(overlay.relocated).toHaveBeenCalledTimes(1);
  });

  it("onRelocate yields each relocate seq and stops when aborted", async () => {
    const { createCaller, layoutEvents } = setup();
    const controller = new AbortController();
    const stream = await createCaller({}, { signal: controller.signal }).overlay.onRelocate();
    const iterator = stream[Symbol.asyncIterator]();
    const first = iterator.next();
    layoutEvents.emit("relocate", 4);
    expect(await first).toEqual({ done: false, value: 4 });
    const last = iterator.next();
    controller.abort();
    expect((await last).done).toBe(true);
    expect(layoutEvents.listenerCount("relocate")).toBe(0);
  });

  it("setExpanded forwards the flag", async () => {
    const { createCaller, overlay } = setup();
    await createCaller({}).overlay.setExpanded({ expanded: true });
    await createCaller({}).overlay.setExpanded({ expanded: false });
    expect(overlay.setExpanded.mock.calls).toEqual([[true], [false]]);
  });

  it("onVisibility yields the current state then each change and stops when aborted", async () => {
    const { createCaller, visibilityEvents } = setup();
    const controller = new AbortController();
    const stream = await createCaller({}, { signal: controller.signal }).overlay.onVisibility();
    const iterator = stream[Symbol.asyncIterator]();
    expect(await iterator.next()).toEqual({ done: false, value: { visible: true, seq: 0 } });
    const first = iterator.next();
    visibilityEvents.emit("change", { visible: false, seq: 1 });
    expect(await first).toEqual({ done: false, value: { visible: false, seq: 1 } });
    const last = iterator.next();
    controller.abort();
    expect((await last).done).toBe(true);
    expect(visibilityEvents.listenerCount("change")).toBe(0);
  });

  it("settled passes the sequence through", async () => {
    const { createCaller, visibility } = setup();
    await createCaller({}).overlay.settled({ seq: 4 });
    expect(visibility.settled).toHaveBeenCalledWith(4);
  });

  it("settled rejects a negative sequence", async () => {
    const { createCaller, visibility } = setup();
    await expect(createCaller({}).overlay.settled({ seq: -1 })).rejects.toThrow();
    expect(visibility.settled).not.toHaveBeenCalled();
  });

  it("layout yields the current layout then each change", async () => {
    const { createCaller, layoutEvents } = setup();
    const controller = new AbortController();
    const stream = await createCaller({}, { signal: controller.signal }).overlay.layout();
    const iterator = stream[Symbol.asyncIterator]();
    expect(await iterator.next()).toEqual({ done: false, value: tab });
    const next = iterator.next();
    layoutEvents.emit("layout", capsule);
    expect(await next).toEqual({ done: false, value: capsule });
    const last = iterator.next();
    controller.abort();
    expect((await last).done).toBe(true);
    expect(layoutEvents.listenerCount("layout")).toBe(0);
  });

  it("commands yields open-settings", async () => {
    const { createCaller, commands } = setup();
    const controller = new AbortController();
    const stream = await createCaller({}, { signal: controller.signal }).overlay.commands();
    const iterator = stream[Symbol.asyncIterator]();
    const first = iterator.next();
    commands.emit("command", "open-settings");
    expect(await first).toEqual({ done: false, value: "open-settings" });
    const last = iterator.next();
    controller.abort();
    expect((await last).done).toBe(true);
    expect(commands.listenerCount("command")).toBe(0);
  });

  it("displays.list returns the display options", async () => {
    const { createCaller } = setup();
    expect(await createCaller({}).displays.list()).toEqual(connected);
  });

  it("settings.placement returns the saved placement", async () => {
    const placement: Placement = { anchor: "corner", displayId: 2, displayLabel: "Built-in" };
    const { createCaller } = setup(ready, { placement });
    expect(await createCaller({}).settings.placement()).toEqual(placement);
  });

  it("setPlacement stores the anchor and the display's label", async () => {
    const { createCaller, settings } = setup();
    await createCaller({}).settings.setPlacement({ anchor: "corner", displayId: 1 });
    expect(settings.set).toHaveBeenCalledWith({
      anchor: "corner",
      displayId: 1,
      displayLabel: "LG",
    });
  });

  it("setPlacement clears the label for the main display", async () => {
    const placement: Placement = { anchor: "corner", displayId: 1, displayLabel: "LG" };
    const { createCaller, settings } = setup(ready, { placement });
    await createCaller({}).settings.setPlacement({ anchor: "menu-bar", displayId: null });
    expect(settings.set).toHaveBeenCalledWith({
      anchor: "menu-bar",
      displayId: null,
      displayLabel: null,
    });
  });

  it("setPlacement keeps the saved label for a display that is not connected", async () => {
    const placement: Placement = { anchor: "menu-bar", displayId: 9, displayLabel: "Office" };
    const { createCaller, settings } = setup(ready, { placement, displays: connected });
    await createCaller({}).settings.setPlacement({ anchor: "corner", displayId: 9 });
    expect(settings.set).toHaveBeenCalledWith({
      anchor: "corner",
      displayId: 9,
      displayLabel: "Office",
    });
  });

  it("setPlacement rejects an unknown anchor", async () => {
    const { createCaller, settings } = setup();
    await expect(
      createCaller({}).settings.setPlacement({ anchor: "left" as "corner", displayId: null }),
    ).rejects.toThrow();
    expect(settings.set).not.toHaveBeenCalled();
  });
});

describe("menus", () => {
  function menuAgents(overrides: Partial<AgentRow> = {}): AgentsView {
    return {
      status: "ready",
      agents: [{ ...agent("term_a"), menu: true, ...overrides }, agent("term_b")],
      at: 1,
    };
  }

  const pick = { key: "term_a", option: "2", signature: SIGNATURE };

  it("menu is off while the setting is off", async () => {
    const { createCaller, orca } = setup(menuAgents());
    expect(await createCaller({}).agents.menu({ key: "term_a", at: 1 })).toEqual({
      status: "off",
    });
    expect(orca.readScreen).not.toHaveBeenCalled();
  });

  it("menu reads and parses the screen of a claude menu agent", async () => {
    const { createCaller, orca } = setup(menuAgents(), { menuAnswers: true });
    expect(await createCaller({}).agents.menu({ key: "term_a", at: 1 })).toEqual({
      status: "ready",
      menu: {
        question: "Which colour?",
        options: [
          { key: "1", label: "Green", detail: "Choose green." },
          { key: "2", label: "Amber", detail: "Choose amber." },
          { key: "3", label: "Red", detail: "Choose red." },
        ],
        signature: SIGNATURE,
      },
    });
    expect(orca.readScreen).toHaveBeenCalledWith("term_a");
  });

  it("menu is none for a non-claude agent", async () => {
    const { createCaller, orca } = setup(menuAgents({ agent: "codex" }), { menuAnswers: true });
    expect(await createCaller({}).agents.menu({ key: "term_a", at: 1 })).toEqual({
      status: "none",
    });
    expect(orca.readScreen).not.toHaveBeenCalled();
  });

  it("menu is none for an agent not on a menu", async () => {
    const { createCaller, orca } = setup(menuAgents({ menu: false }), { menuAnswers: true });
    expect(await createCaller({}).agents.menu({ key: "term_a", at: 1 })).toEqual({
      status: "none",
    });
    expect(orca.readScreen).not.toHaveBeenCalled();
  });

  it("menu is none when the screen does not parse", async () => {
    const { createCaller, orca } = setup(menuAgents(), { menuAnswers: true });
    orca.readScreen.mockResolvedValueOnce({ ok: true, result: ["❯", "  idle"] });
    expect(await createCaller({}).agents.menu({ key: "term_a", at: 1 })).toEqual({
      status: "none",
    });
  });

  it("menu reports an Orca failure", async () => {
    const { createCaller, orca } = setup(menuAgents(), { menuAnswers: true });
    orca.readScreen.mockResolvedValueOnce({ ok: false, kind: "orca", message: "no pane" });
    expect(await createCaller({}).agents.menu({ key: "term_a", at: 1 })).toEqual({
      status: "error",
      message: "no pane",
    });
  });

  it("pickMenu refuses when the setting is off", async () => {
    const { createCaller, orca } = setup(menuAgents());
    expect(await createCaller({}).agents.pickMenu(pick)).toEqual({
      ok: false,
      reason: "off",
      message: "Menu answers are off",
    });
    expect(orca.readScreen).not.toHaveBeenCalled();
    expect(orca.sendKey).not.toHaveBeenCalled();
  });

  it("pickMenu sends nothing when the signature differs", async () => {
    const { createCaller, orca } = setup(menuAgents(), { menuAnswers: true });
    orca.readScreen.mockResolvedValueOnce({ ok: true, result: screenRows("1", "Which size?") });
    expect(await createCaller({}).agents.pickMenu(pick)).toEqual({
      ok: false,
      reason: "changed",
      message: "This menu changed in Orca. Nothing was sent.",
    });
    expect(orca.readScreen).toHaveBeenCalledTimes(1);
    expect(orca.sendKey).not.toHaveBeenCalled();
    expect(orca.sendEnter).not.toHaveBeenCalled();
  });

  it("pickMenu sends nothing when the option is not on the menu", async () => {
    const { createCaller, orca } = setup(menuAgents(), { menuAnswers: true });
    expect(await createCaller({}).agents.pickMenu({ ...pick, option: "4" })).toMatchObject({
      ok: false,
      reason: "changed",
    });
    expect(orca.sendKey).not.toHaveBeenCalled();
  });

  it("pickMenu sends Enter only after the cursor moved to the pick", async () => {
    const { createCaller, orca } = setup(menuAgents(), { menuAnswers: true });
    const order: string[] = [];
    orca.readScreen.mockImplementation(async () => {
      order.push("read");
      return { ok: true, result: screenRows(order.includes("key") ? "2" : "1") };
    });
    orca.sendKey.mockImplementation(async () => {
      order.push("key");
      return { ok: true };
    });
    orca.sendEnter.mockImplementation(async () => {
      order.push("enter");
      return { ok: true };
    });
    expect(await createCaller({}).agents.pickMenu(pick)).toEqual({ ok: true });
    expect(order).toEqual(["read", "key", "read", "enter"]);
    expect(orca.sendKey).toHaveBeenCalledWith("term_a", "2");
    expect(orca.sendEnter).toHaveBeenCalledTimes(1);
    expect(orca.sendEnter).toHaveBeenCalledWith("term_a");
  });

  it("pickMenu sends no Enter when the screen still shows the pre-key cursor", async () => {
    const { createCaller, orca } = setup(menuAgents(), { menuAnswers: true });
    expect(await createCaller({}).agents.pickMenu({ ...pick, option: "1" })).toEqual({
      ok: false,
      reason: "changed",
      message: "The menu didn't take the key. Check Orca",
    });
    expect(orca.sendEnter).not.toHaveBeenCalled();
    expect(orca.readScreen).toHaveBeenCalledTimes(6);
  });

  it("pickMenu sends no Enter on a stale read when picking the default", async () => {
    const { createCaller, orca } = setup(menuAgents(), { menuAnswers: true });
    orca.readScreen
      .mockResolvedValueOnce({ ok: true, result: screenRows("1") })
      .mockResolvedValueOnce({ ok: true, result: screenRows("1") })
      .mockResolvedValueOnce({ ok: true, result: ["❯", "  idle"] });
    expect(await createCaller({}).agents.pickMenu({ ...pick, option: "1" })).toEqual({
      ok: true,
    });
    expect(orca.sendKey).toHaveBeenCalledWith("term_a", "1");
    expect(orca.sendEnter).not.toHaveBeenCalled();
  });

  it("pickMenu sends no Enter when the key answered the menu", async () => {
    const { createCaller, orca } = setup(menuAgents(), { menuAnswers: true });
    orca.readScreen
      .mockResolvedValueOnce({ ok: true, result: screenRows("1") })
      .mockResolvedValueOnce({ ok: true, result: ["❯", "  idle"] });
    expect(await createCaller({}).agents.pickMenu(pick)).toEqual({ ok: true });
    expect(orca.sendKey).toHaveBeenCalledWith("term_a", "2");
    expect(orca.sendEnter).not.toHaveBeenCalled();
  });

  it("pickMenu sends no Enter when the cursor is elsewhere", async () => {
    const { createCaller, orca } = setup(menuAgents(), { menuAnswers: true });
    orca.readScreen
      .mockResolvedValueOnce({ ok: true, result: screenRows("1") })
      .mockResolvedValueOnce({ ok: true, result: screenRows("3") });
    expect(await createCaller({}).agents.pickMenu(pick)).toEqual({
      ok: false,
      reason: "changed",
      message: "The menu didn't take the key. Check Orca",
    });
    expect(orca.sendEnter).not.toHaveBeenCalled();
  });

  it("pickMenu reports a failed re-read after the key", async () => {
    const { createCaller, orca, refresh } = setup(menuAgents(), { menuAnswers: true });
    orca.readScreen
      .mockResolvedValueOnce({ ok: true, result: screenRows("1") })
      .mockResolvedValueOnce({ ok: false, kind: "orca", message: "no pane" });
    expect(await createCaller({}).agents.pickMenu(pick)).toEqual({
      ok: false,
      reason: "failed",
      message: "The key was sent, but Dorsal couldn't confirm it. Check Orca before you retry",
    });
    expect(orca.sendEnter).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
  });

  it("pickMenu reports a failed Enter", async () => {
    const { createCaller, orca } = setup(menuAgents(), { menuAnswers: true });
    orca.readScreen
      .mockResolvedValueOnce({ ok: true, result: screenRows("1") })
      .mockResolvedValueOnce({ ok: true, result: screenRows("2") });
    orca.sendEnter.mockResolvedValueOnce({ ok: false, kind: "orca", message: "no pane" });
    expect(await createCaller({}).agents.pickMenu(pick)).toEqual({
      ok: false,
      reason: "failed",
      message: "The key was sent, but Dorsal couldn't confirm it. Check Orca before you retry",
    });
  });

  it.each([1, 2])(
    "stops menu writes when read %i observes a new rate limit",
    async (limitedOnRead) => {
      const row: AgentRow = { ...agent("term_a"), menu: true };
      const { createCaller, orca } = setup(
        { status: "ready", agents: [row], at: 1 },
        { menuAnswers: true },
      );
      let reads = 0;
      orca.readScreen.mockImplementation(async () => {
        reads += 1;
        if (reads === limitedOnRead) row.state = "rate-limited";
        return { ok: true, result: screenRows(String(reads)) };
      });
      expect(await createCaller({}).agents.pickMenu(pick)).toMatchObject({ ok: false });
      expect(orca.sendKey).toHaveBeenCalledTimes(limitedOnRead - 1);
      expect(orca.sendEnter).not.toHaveBeenCalled();
    },
  );

  describe("pickMenu sends nothing", () => {
    async function expectSilent(
      view: AgentsView,
      options: { menuAnswers?: boolean },
      key = "term_a",
    ) {
      const { createCaller, orca } = setup(view, options);
      await createCaller({}).agents.pickMenu({ ...pick, key });
      expect(orca.readScreen).not.toHaveBeenCalled();
      expect(orca.sendKey).not.toHaveBeenCalled();
      expect(orca.sendEnter).not.toHaveBeenCalled();
    }

    it("to a non-claude agent", async () => {
      await expectSilent(menuAgents({ agent: "codex" }), { menuAnswers: true });
    });

    it("to a rate-limited agent with a stale menu", async () => {
      await expectSilent(menuAgents({ state: "rate-limited" }), { menuAnswers: true });
    });

    it("to an agent not on a menu", async () => {
      await expectSilent(menuAgents({ menu: false }), { menuAnswers: true });
    });

    it("to an unknown key", async () => {
      await expectSilent(menuAgents(), { menuAnswers: true }, "term_x");
    });

    it("to an agent with no terminal", async () => {
      await expectSilent(menuAgents({ terminal: null }), { menuAnswers: true });
    });

    it("while Orca is not ready", async () => {
      await expectSilent({ status: "loading" }, { menuAnswers: true });
    });
  });

  it("pickMenu reports a failed key send", async () => {
    const { createCaller, orca } = setup(menuAgents(), { menuAnswers: true });
    orca.sendKey.mockResolvedValueOnce({ ok: false, kind: "orca", message: "no pane" });
    expect(await createCaller({}).agents.pickMenu(pick)).toEqual({
      ok: false,
      reason: "failed",
      message: "no pane",
    });
    expect(orca.sendEnter).not.toHaveBeenCalled();
  });

  it("pickMenu refreshes the poller after sending", async () => {
    const { createCaller, orca, refresh } = setup(menuAgents(), { menuAnswers: true });
    orca.readScreen
      .mockResolvedValueOnce({ ok: true, result: screenRows("1") })
      .mockResolvedValueOnce({ ok: true, result: ["❯", "  idle"] });
    await createCaller({}).agents.pickMenu(pick);
    expect(refresh).toHaveBeenCalled();
  });

  it("pickMenu rejects a non-digit option", async () => {
    const { createCaller, orca } = setup(menuAgents(), { menuAnswers: true });
    await expect(createCaller({}).agents.pickMenu({ ...pick, option: "10" })).rejects.toThrow();
    expect(orca.readScreen).not.toHaveBeenCalled();
  });

  it("setMenuAnswers saves and menuAnswers reads it back", async () => {
    const { createCaller, menuSettings } = setup();
    const caller = createCaller({});
    expect(await caller.settings.menuAnswers()).toBe(false);
    await caller.settings.setMenuAnswers({ on: true });
    expect(menuSettings.set).toHaveBeenCalledWith(true);
    expect(await caller.settings.menuAnswers()).toBe(true);
  });

  it("appearance.get returns the state", async () => {
    const { createCaller, appearanceState } = setup();
    expect(await createCaller({}).appearance.get()).toEqual(appearanceState);
  });

  it("appearance.set rejects a non-hex custom colour", async () => {
    const { createCaller, appearance } = setup();
    const colors = {
      bg: "#12",
      panel: "#16171b",
      text: "#f2f2f5",
      text2: "#b4b6be",
      working: "#6b97f2",
      needs: "#f5b544",
      turn: "#b4b6be",
      done: "#71747d",
      failed: "#ee7c73",
      accent: "#8fb4ff",
    };
    await expect(
      createCaller({}).appearance.set({
        ...DEFAULT_APPEARANCE,
        preset: "custom",
        custom: { name: "Mine", colors },
      }),
    ).rejects.toThrow();
    expect(appearance.set).not.toHaveBeenCalled();
  });

  it("appearance.set stores a valid appearance", async () => {
    const { createCaller, appearance } = setup();
    const next: Appearance = { ...DEFAULT_APPEARANCE, mode: "light", accent: "teal" };
    await createCaller({}).appearance.set(next);
    expect(appearance.set).toHaveBeenCalledWith(next);
  });

  it("appearance.onChange yields the current state first, then changes", async () => {
    const { createCaller, appearanceEvents, appearanceState } = setup();
    const controller = new AbortController();
    const stream = await createCaller({}, { signal: controller.signal }).appearance.onChange();
    const iterator = stream[Symbol.asyncIterator]();
    expect(await iterator.next()).toEqual({ done: false, value: appearanceState });
    const first = iterator.next();
    const changed: AppearanceState = {
      appearance: { ...DEFAULT_APPEARANCE, mode: "light" },
      system: { dark: false, accent: "#0a84ff", reduceTransparency: false },
    };
    appearanceEvents.emit("change", changed);
    expect(await first).toEqual({ done: false, value: changed });
    const last = iterator.next();
    controller.abort();
    expect((await last).done).toBe(true);
    expect(appearanceEvents.listenerCount("change")).toBe(0);
  });

  it("a macOS dark mode switch reaches appearance.onChange", async () => {
    const nativeTheme = Object.assign(new EventEmitter(), {
      shouldUseDarkColors: true,
      prefersReducedTransparency: false,
    });
    const system = createSystemAppearance({
      nativeTheme,
      systemPreferences: {
        getAccentColor: () => "0a84ffff",
        subscribeNotification: () => 1,
        unsubscribeNotification: () => undefined,
        subscribeWorkspaceNotification: () => 2,
        unsubscribeWorkspaceNotification: () => undefined,
      },
    });
    const source = createAppearanceSource(createAppearanceSettings(createMemoryStore()), system);
    const { createCaller } = setup(ready, { appearance: source });
    const controller = new AbortController();
    const stream = await createCaller({}, { signal: controller.signal }).appearance.onChange();
    const iterator = stream[Symbol.asyncIterator]();
    expect((await iterator.next()).value?.system.dark).toBe(true);
    const next = iterator.next();
    nativeTheme.shouldUseDarkColors = false;
    nativeTheme.emit("updated");
    expect((await next).value?.system.dark).toBe(false);
    const last = iterator.next();
    controller.abort();
    await last;
    source.dispose();
  });

  it("appearance.set rejects mode sepia and an empty name", async () => {
    const { createCaller, appearance } = setup();
    const caller = createCaller({});
    await expect(
      caller.appearance.set({ ...DEFAULT_APPEARANCE, mode: "sepia" } as unknown as Appearance),
    ).rejects.toThrow();
    const custom = { name: "", colors: { ...(PRESETS[0] as { dark: Palette }).dark } };
    await expect(
      caller.appearance.set({ ...DEFAULT_APPEARANCE, preset: "custom", custom }),
    ).rejects.toThrow();
    expect(appearance.set).not.toHaveBeenCalled();
  });
});
