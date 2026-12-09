import { describe, expect, it } from "vitest";
import type { AgentsView } from "../../shared/agents";
import type { OrcaFailure, OrcaResult } from "../orca";
import { createPoller } from "./poller";

type Key = "ps" | "status";
type Reply = OrcaResult<unknown> | Promise<OrcaResult<unknown>>;

const psWith = (...states: string[]) => ({
  worktrees: [
    {
      repo: "api",
      displayName: "main",
      agents: states.map((state, index) => ({ address: `term_${index}`, state })),
    },
  ],
});

const ok = (result: unknown): OrcaResult<unknown> => ({ ok: true, result });
const fail = (kind: OrcaFailure["kind"], message: string): OrcaResult<unknown> => ({
  ok: false,
  kind,
  message,
});
const statusUp = ok({ app: { running: true }, runtime: { reachable: true } });
const statusDown = ok({ app: { running: false }, runtime: { reachable: false } });

function setup(replies: Partial<Record<Key, Reply[]>>, intervalMs?: number) {
  const queues: Record<Key, Reply[]> = {
    ps: [...(replies.ps ?? [])],
    status: [...(replies.status ?? [])],
  };
  const calls: Key[] = [];
  const ticks: Array<{ fn: () => void; ms: number; cancelled: boolean }> = [];
  let clock = 0;
  const poller = createPoller({
    runner: {
      run: async (key) => {
        calls.push(key);
        const next = queues[key].length > 1 ? queues[key].shift() : queues[key][0];
        if (!next) throw new Error(`no reply queued for ${key}`);
        return next;
      },
    },
    ...(intervalMs === undefined ? {} : { intervalMs }),
    now: () => ++clock,
    schedule: (fn, ms) => {
      const tick = { fn, ms, cancelled: false };
      ticks.push(tick);
      return {
        cancel: () => {
          tick.cancelled = true;
        },
      };
    },
  });
  const emitted: AgentsView[] = [];
  poller.events.on("change", (view: AgentsView) => emitted.push(view));
  return { poller, calls, ticks, emitted };
}

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe("createPoller", () => {
  it("starts loading and becomes ready after the first poll", async () => {
    const { poller } = setup({ ps: [ok(psWith("working", "waiting"))] });
    expect(poller.current()).toEqual({ status: "loading" });
    poller.start();
    await settle();
    const view = poller.current();
    expect(view.status).toBe("ready");
    if (view.status === "ready") {
      expect(view.agents.map((agent) => agent.state)).toEqual(["working", "needs-you"]);
    }
  });

  it("emits change only when the view changes", async () => {
    const { poller, ticks, emitted } = setup({
      ps: [ok(psWith("working")), ok(psWith("working")), ok(psWith("done"))],
    });
    poller.start();
    await settle();
    expect(emitted).toHaveLength(1);
    ticks[0]?.fn();
    await settle();
    expect(emitted).toHaveLength(1);
    ticks[1]?.fn();
    await settle();
    expect(emitted).toHaveLength(2);
  });

  it("shows orca-not-running when ps fails and status says the app is down", async () => {
    const { poller } = setup({
      ps: [fail("orca", "Orca is not running")],
      status: [statusDown],
    });
    poller.start();
    await settle();
    expect(poller.current()).toEqual({ status: "orca-not-running", message: "Orca isn't running" });
  });

  it("shows orca-not-running with Orca CLI not found when not installed", async () => {
    const { poller, calls } = setup({ ps: [fail("not-installed", "Orca CLI not found")] });
    poller.start();
    await settle();
    expect(poller.current()).toEqual({ status: "orca-not-running", message: "Orca CLI not found" });
    expect(calls).toEqual(["ps"]);
  });

  it("shows error with Orca returned an unexpected reply for bad-json and schema", async () => {
    for (const kind of ["bad-json", "schema"] as const) {
      const { poller } = setup({ ps: [fail(kind, "Orca returned an unexpected reply")] });
      poller.start();
      await settle();
      expect(poller.current()).toEqual({
        status: "error",
        message: "Orca returned an unexpected reply",
      });
    }
  });

  it("shows error with Orca's message when status says running", async () => {
    const { poller } = setup({ ps: [fail("orca", "Runtime is starting")], status: [statusUp] });
    poller.start();
    await settle();
    expect(poller.current()).toEqual({ status: "error", message: "Runtime is starting" });
  });

  it("shows error when ps fails and status cannot be read either", async () => {
    const { poller } = setup({
      ps: [fail("orca", "Runtime is starting")],
      status: [fail("timeout", "Orca timed out")],
    });
    poller.start();
    await settle();
    expect(poller.current()).toEqual({ status: "error", message: "Runtime is starting" });
  });

  it("recovers to ready on the next tick without restart", async () => {
    const { poller, ticks } = setup({
      ps: [fail("orca", "Orca is not running"), ok(psWith("working"))],
      status: [statusDown],
    });
    poller.start();
    await settle();
    expect(poller.current().status).toBe("orca-not-running");
    ticks[0]?.fn();
    await settle();
    expect(poller.current().status).toBe("ready");
  });

  it("never overlaps: schedules the next tick only after the poll settles", async () => {
    let release: (value: OrcaResult<unknown>) => void = () => undefined;
    const held = new Promise<OrcaResult<unknown>>((resolve) => {
      release = resolve;
    });
    const { poller, calls, ticks } = setup({ ps: [held] });
    poller.start();
    await settle();
    expect(calls).toEqual(["ps"]);
    expect(ticks).toHaveLength(0);
    poller.start();
    await settle();
    expect(calls).toEqual(["ps"]);
    release(ok(psWith("working")));
    await settle();
    expect(ticks).toHaveLength(1);
    expect(calls).toEqual(["ps"]);
  });

  it("stop cancels the pending tick", async () => {
    const { poller, ticks, calls } = setup({ ps: [ok(psWith("working"))] });
    poller.start();
    await settle();
    expect(ticks).toHaveLength(1);
    poller.stop();
    expect(ticks[0]?.cancelled).toBe(true);
    ticks[0]?.fn();
    await settle();
    expect(calls).toEqual(["ps"]);
  });

  it("does not schedule after stop when a poll was in flight", async () => {
    let release: (value: OrcaResult<unknown>) => void = () => undefined;
    const held = new Promise<OrcaResult<unknown>>((resolve) => {
      release = resolve;
    });
    const { poller, ticks } = setup({ ps: [held] });
    poller.start();
    await settle();
    poller.stop();
    release(ok(psWith("working")));
    await settle();
    expect(ticks).toHaveLength(0);
  });

  it("uses a 5000 ms interval by default", async () => {
    const { poller, ticks } = setup({ ps: [ok(psWith("working"))] });
    poller.start();
    await settle();
    expect(ticks[0]?.ms).toBe(5000);
  });

  it("honours a custom interval", async () => {
    const { poller, ticks } = setup({ ps: [ok(psWith("working"))] }, 250);
    poller.start();
    await settle();
    expect(ticks[0]?.ms).toBe(250);
  });
});
