import { EventEmitter } from "node:events";
import { initTRPC } from "@trpc/server";
import { describe, expect, it, vi } from "vitest";
import type { AgentRow, AgentsView, ChatView } from "../../shared/agents";
import type { DisplayOption, Layout, Placement } from "../../shared/layout";
import { createAppRouter } from "./router";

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
  };
}

function setup(
  view: AgentsView = ready,
  options: { placement?: Placement; displays?: DisplayOption[] } = {},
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
  const refresh = vi.fn();
  const seen = { mark: vi.fn() };
  const router = createAppRouter({
    poller: { current: () => view, events, refresh },
    seen,
    overlay,
    visibility,
    commands,
    orca,
    conversation,
    links,
    displays: () => options.displays ?? connected,
    settings,
  });
  const createCaller = initTRPC.create().createCallerFactory(router);
  return {
    refresh,
    seen,
    events,
    layoutEvents,
    commands,
    overlay,
    settings,
    orca,
    conversation,
    links,
    watched,
    visibility,
    visibilityEvents,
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
