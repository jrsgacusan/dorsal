import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgentReadResult, OrcaResult, StatusResult } from "../orca";
import type { ChatView } from "../../shared/agents";
import { CHAT_POLL_MS, watchConversation, type ConversationDeps } from "./conversation";

type Entry = { role: string; text: string };

function readResult(entries: Entry[], limited = false): OrcaResult<AgentReadResult> {
  return {
    ok: true,
    result: {
      orcaSessionId: "s-1",
      limited,
      state: "done",
      entries: entries.map((entry) => ({ kind: "message", ...entry })),
    },
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function harness(overrides: Partial<ConversationDeps> = {}) {
  const waits: Array<{ ms: number; release: () => void }> = [];
  const readAgent = vi.fn(async () => readResult([{ role: "user", text: "hi" }]));
  const deps: ConversationDeps = {
    readAgent,
    status: async (): Promise<OrcaResult<StatusResult>> => ({
      ok: true,
      result: { app: { running: true } },
    }),
    now: () => 1,
    wait: (ms, signal) =>
      new Promise<void>((resolve) => {
        waits.push({ ms, release: resolve });
        signal.addEventListener("abort", () => resolve(), { once: true });
      }),
    ...overrides,
  };
  const controller = new AbortController();
  const iterator = watchConversation(deps, "s-1", controller.signal);
  const next = () => iterator.next();
  const tick = () => waits.shift()?.release();
  return { readAgent, controller, next, tick, waits, deps };
}

async function flush() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe("watchConversation", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("yields loading then the turns", async () => {
    const h = harness();
    expect((await h.next()).value).toEqual({ status: "loading" });
    expect((await h.next()).value).toEqual({
      status: "ready",
      turns: [{ role: "user", text: "hi" }],
      limited: false,
      at: 1,
      rich: { source: "orca", entries: [{ kind: "user", text: "hi", at: null }] },
    });
  });

  it("prefers the agent's own transcript and passes it the last agent message", async () => {
    const entries = [{ kind: "agent" as const, text: "From the file", at: 5 }];
    const rich = vi.fn(async () => ({ source: "claude" as const, entries }));
    const h = harness({
      rich,
      readAgent: vi.fn(async () =>
        readResult([
          { role: "user", text: "hi" },
          { role: "assistant", text: "Done" },
        ]),
      ),
    });
    await h.next();
    const view = (await h.next()).value;
    expect(rich).toHaveBeenCalledWith("s-1", "Done");
    expect(view).toMatchObject({ status: "ready", rich: { source: "claude", entries } });
  });

  it("falls back to the Orca view when no transcript matches or the read throws", async () => {
    for (const rich of [
      vi.fn(async () => null),
      vi.fn(async () => Promise.reject(new Error("x"))),
    ]) {
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      const h = harness({ rich });
      await h.next();
      expect((await h.next()).value).toMatchObject({
        rich: { source: "orca", entries: [{ kind: "user", text: "hi", at: null }] },
      });
      error.mockRestore();
    }
  });

  it("reads again after 3 s and yields only on change", async () => {
    const h = harness();
    await h.next();
    await h.next();
    h.readAgent.mockResolvedValueOnce(readResult([{ role: "user", text: "hi" }]));
    const second = h.next();
    await flush();
    expect(h.waits[0]?.ms).toBe(CHAT_POLL_MS);
    expect(CHAT_POLL_MS).toBe(3000);
    h.tick();
    await flush();
    expect(h.readAgent).toHaveBeenCalledTimes(2);
    h.readAgent.mockResolvedValueOnce(
      readResult([
        { role: "user", text: "hi" },
        { role: "assistant", text: "hello" },
      ]),
    );
    h.tick();
    const changed = (await second).value as ChatView;
    expect(h.readAgent).toHaveBeenCalledTimes(3);
    expect(changed).toMatchObject({
      status: "ready",
      turns: [
        { role: "user", text: "hi" },
        { role: "agent", text: "hello" },
      ],
    });
  });

  it("never overlaps reads", async () => {
    const pending = deferred<OrcaResult<AgentReadResult>>();
    const readAgent = vi.fn(() => pending.promise);
    const h = harness({ readAgent });
    await h.next();
    const second = h.next();
    await flush();
    h.tick();
    await flush();
    expect(readAgent).toHaveBeenCalledTimes(1);
    pending.resolve(readResult([]));
    await second;
    expect(readAgent).toHaveBeenCalledTimes(1);
  });

  it("stops after abort mid-read", async () => {
    const pending = deferred<OrcaResult<AgentReadResult>>();
    const readAgent = vi.fn(() => pending.promise);
    const h = harness({ readAgent });
    await h.next();
    const second = h.next();
    await flush();
    h.controller.abort();
    pending.resolve(readResult([{ role: "user", text: "late" }]));
    expect((await second).done).toBe(true);
    expect(readAgent).toHaveBeenCalledTimes(1);
  });

  it("stops on abort during the wait", async () => {
    const h = harness();
    await h.next();
    await h.next();
    const third = h.next();
    await flush();
    expect(h.waits).toHaveLength(1);
    h.controller.abort();
    expect((await third).done).toBe(true);
    expect(h.readAgent).toHaveBeenCalledTimes(1);
  });

  it("clears the default wait timer when aborted", async () => {
    vi.useFakeTimers();
    const readAgent = vi.fn(async () => readResult([]));
    const controller = new AbortController();
    const iterator = watchConversation(
      {
        readAgent,
        status: async (): Promise<OrcaResult<StatusResult>> => ({ ok: true, result: {} }),
      },
      "s-1",
      controller.signal,
    );
    await iterator.next();
    await iterator.next();
    const third = iterator.next();
    await vi.advanceTimersByTimeAsync(0);
    expect(vi.getTimerCount()).toBe(1);
    controller.abort();
    expect((await third).done).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("reports orca-not-running when status says Orca is down", async () => {
    const h = harness({
      readAgent: vi.fn(async (): Promise<OrcaResult<AgentReadResult>> => ({
        ok: false,
        kind: "spawn",
        message: "Orca CLI failed",
      })),
      status: async (): Promise<OrcaResult<StatusResult>> => ({
        ok: true,
        result: { app: { running: false } },
      }),
    });
    await h.next();
    expect((await h.next()).value).toEqual({
      status: "orca-not-running",
      message: "Orca isn't running",
    });
  });

  it("turns a thrown read into an error view and logs it", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const h = harness({
      readAgent: vi.fn(async (): Promise<OrcaResult<AgentReadResult>> => {
        throw new Error("boom");
      }),
    });
    await h.next();
    expect((await h.next()).value).toEqual({ status: "error", message: "boom" });
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });

  it("recovers after an error", async () => {
    const readAgent = vi
      .fn<ConversationDeps["readAgent"]>()
      .mockResolvedValueOnce({ ok: false, kind: "orca", message: "No agent" })
      .mockResolvedValue(readResult([{ role: "user", text: "hi" }]));
    const h = harness({ readAgent });
    await h.next();
    expect((await h.next()).value).toEqual({ status: "error", message: "No agent" });
    const third = h.next();
    await flush();
    h.tick();
    expect(((await third).value as ChatView).status).toBe("ready");
  });

  it("reports an error message on other failures", async () => {
    const h = harness({
      readAgent: vi.fn(async (): Promise<OrcaResult<AgentReadResult>> => ({
        ok: false,
        kind: "orca",
        message: "No agent",
      })),
    });
    await h.next();
    expect((await h.next()).value).toEqual({ status: "error", message: "No agent" });
  });
});
