import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgentsView, GroupChange } from "../../shared/agents";
import type { OrcaFailure, OrcaResult } from "../orca";
import type { RenameRecord } from "../renames";
import { createPoller, type PollerDeps } from "./poller";

type Key = "ps" | "status" | "claudeAccounts";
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

const psAsking = (state: string, lastAssistantMessage: string) => ({
  worktrees: [
    {
      repo: "api",
      displayName: "main",
      agents: [{ address: "term_0", state, lastAssistantMessage }],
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

function setup(
  replies: Partial<Record<Key, Reply[]>>,
  options: {
    manualClock?: boolean;
    seen?: PollerDeps["seen"];
    renames?: PollerDeps["renames"];
  } = {},
) {
  const queues: Record<Key, Reply[]> = {
    ps: [...(replies.ps ?? [])],
    status: [...(replies.status ?? [])],
    claudeAccounts: [...(replies.claudeAccounts ?? [])],
  };
  const calls: Key[] = [];
  const logs: string[] = [];
  const ticks: Array<{ fn: () => void; ms: number; cancelled: boolean }> = [];
  let clock = 0;
  const run = async (key: Key) => {
    calls.push(key);
    const next = queues[key].length > 1 ? queues[key].shift() : queues[key][0];
    if (!next) throw new Error(`no reply queued for ${key}`);
    return next;
  };
  const poller = createPoller({
    runner: { run: run as PollerDeps["runner"]["run"] },
    log: (line) => logs.push(line),
    seen: options.seen,
    renames: options.renames,
    now: () => (options.manualClock ? clock : ++clock),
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
  const groups: GroupChange[][] = [];
  poller.events.on("change", (view: AgentsView) => emitted.push(view));
  poller.events.on("groups", (changes: GroupChange[]) => groups.push(changes));
  return {
    groups,
    poller,
    calls,
    ticks,
    logs,
    emitted,
    setNow: (value: number) => {
      clock = value;
    },
  };
}

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe("createPoller", () => {
  it.each([
    [ok({ accounts: [], activeAccountId: null }), "rate-limited"],
    [ok({ accounts: [{ id: "second" }], activeAccountId: null }), "done"],
    [fail("orca", "account list unavailable"), "done"],
  ] as const)(
    "uses the account inventory for unprompted Claude sessions",
    async (inventory, expected) => {
      const at = Date.parse("2026-12-10T14:30:00Z");
      const ps = {
        worktrees: [
          {
            hostId: "local",
            agents: [
              {
                address: "term_limit",
                agentType: "claude",
                state: "done",
                stateStartedAt: at,
                mainAgent: {
                  outcome: "failure",
                  failure: {
                    error: "rate_limit",
                    message: "You've hit your 5-hour limit · resets 11pm (Asia/Manila)",
                  },
                },
              },
              {
                address: "term_unprompted",
                agentType: "claude",
                state: "done",
                lastAssistantMessage: "Shipped.",
              },
            ],
          },
        ],
      };
      const { poller, setNow, ticks, calls } = setup(
        { ps: [ok(ps)], claudeAccounts: [inventory] },
        { manualClock: true },
      );
      setNow(at);
      poller.start();
      await settle();
      function state(key: string) {
        const view = poller.current();
        return view.status === "ready"
          ? view.agents.find((row) => row.key === key)?.state
          : view.status;
      }
      expect(state("term_unprompted")).toBe(expected);
      expect(state("term_limit")).toBe("rate-limited");
      poller.refresh();
      ticks.at(-1)?.fn();
      await settle();
      expect(state("term_unprompted")).toBe(expected);
      expect(calls.filter((call) => call === "claudeAccounts")).toHaveLength(1);
      setNow(at + 30 * 60_000);
      ticks.at(-1)?.fn();
      await settle();
      expect(state("term_unprompted")).toBe("done");
      expect(state("term_limit")).toBe("done");
    },
  );
  afterEach(() => {
    vi.restoreAllMocks();
  });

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
      status: [statusDown, statusUp],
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

  it("polls every 10 s when every agent is done or idle", async () => {
    const { poller, ticks } = setup({ ps: [ok(psWith("done", "idle"))] });
    poller.start();
    await settle();
    expect(ticks[0]?.ms).toBe(10000);
  });

  it("polls every 3 s once expanded", async () => {
    const { poller, ticks } = setup({ ps: [ok(psWith("working"))] });
    poller.start();
    await settle();
    poller.setMode("expanded");
    expect(ticks[0]?.cancelled).toBe(true);
    expect(ticks[1]?.ms).toBe(3000);
    expect(ticks[1]?.cancelled).toBe(false);
  });

  it("stops polling while hidden", async () => {
    const { poller, ticks, calls, logs } = setup({ ps: [ok(psWith("working"))] });
    poller.start();
    await settle();
    poller.setMode("hidden");
    expect(ticks[0]?.cancelled).toBe(true);
    expect(ticks).toHaveLength(1);
    ticks[0]?.fn();
    await settle();
    expect(calls).toEqual(["ps"]);
    expect(logs.at(-1)).toBe("poll interval off (hidden)");
  });

  it("polls at once when shown again", async () => {
    const { poller, ticks, calls } = setup({ ps: [ok(psWith("working"))] });
    poller.start();
    await settle();
    poller.setMode("hidden");
    poller.setMode("collapsed");
    await settle();
    expect(calls).toEqual(["ps", "ps"]);
    expect(ticks.filter((tick) => !tick.cancelled)).toHaveLength(1);
  });

  it("polls again after an in-flight poll when shown", async () => {
    let release: (value: OrcaResult<unknown>) => void = () => undefined;
    const held = new Promise<OrcaResult<unknown>>((resolve) => {
      release = resolve;
    });
    const { poller, calls } = setup({ ps: [held] });
    poller.start();
    await settle();
    poller.setMode("hidden");
    poller.setMode("collapsed");
    release(ok(psWith("working")));
    await settle();
    expect(calls).toEqual(["ps", "ps"]);
  });

  it("while orca is down polls status every 30 s and skips ps", async () => {
    const { poller, ticks, calls } = setup({
      ps: [fail("timeout", "slow")],
      status: [statusDown],
    });
    poller.start();
    await settle();
    expect(poller.current().status).toBe("orca-not-running");
    expect(ticks[0]?.ms).toBe(30000);
    ticks[0]?.fn();
    await settle();
    expect(calls).toEqual(["ps", "status", "status"]);
    expect(poller.current().status).toBe("orca-not-running");
  });

  it("returns to ps once orca is back", async () => {
    const { poller, ticks, calls } = setup({
      ps: [fail("timeout", "slow"), ok(psWith("working"))],
      status: [statusDown, statusUp],
    });
    poller.start();
    await settle();
    ticks[0]?.fn();
    await settle();
    expect(calls.slice(-2)).toEqual(["status", "ps"]);
    expect(poller.current().status).toBe("ready");
    expect(ticks.at(-1)?.ms).toBe(5000);
  });

  it("logs each interval change once", async () => {
    const { poller, logs } = setup({ ps: [ok(psWith("working"))] });
    poller.start();
    await settle();
    poller.setMode("expanded");
    poller.setMode("expanded");
    expect(logs).toEqual([
      "poll interval 5000 ms (collapsed, agents busy)",
      "poll interval 3000 ms (expanded)",
    ]);
  });

  it("a poll in flight when hidden schedules nothing after it ends", async () => {
    let release: (value: OrcaResult<unknown>) => void = () => undefined;
    const held = new Promise<OrcaResult<unknown>>((resolve) => {
      release = resolve;
    });
    const { poller, ticks, calls, logs } = setup({ ps: [held] });
    poller.start();
    await settle();
    poller.setMode("hidden");
    release(ok(psWith("working")));
    await settle();
    expect(ticks).toHaveLength(0);
    expect(calls).toEqual(["ps"]);
    expect(logs.at(-1)).toBe("poll interval off (hidden)");
  });

  it("hide, show and hide during one poll polls once and schedules nothing", async () => {
    let release: (value: OrcaResult<unknown>) => void = () => undefined;
    const held = new Promise<OrcaResult<unknown>>((resolve) => {
      release = resolve;
    });
    const { poller, ticks, calls } = setup({ ps: [held] });
    poller.start();
    await settle();
    poller.setMode("hidden");
    poller.setMode("collapsed");
    poller.setMode("hidden");
    release(ok(psWith("working")));
    await settle();
    expect(calls).toEqual(["ps"]);
    expect(ticks).toHaveLength(0);
    poller.setMode("collapsed");
    await settle();
    expect(calls).toEqual(["ps", "ps"]);
  });

  it("logs the table as agent and Orca states change", async () => {
    const { poller, ticks, logs } = setup({
      ps: [
        ok(psWith("working")),
        ok(psWith("done")),
        fail("timeout", "slow"),
        ok(psWith("working")),
        ok(psWith("done")),
      ],
      status: [statusDown, statusDown, statusUp],
    });
    poller.start();
    await settle();
    for (let index = 0; index < 5; index += 1) {
      ticks[index]?.fn();
      await settle();
    }
    expect(logs).toEqual([
      "poll interval 5000 ms (collapsed, agents busy)",
      "poll interval 10000 ms (collapsed, all agents done or idle)",
      "poll interval 30000 ms (Orca not running)",
      "poll interval 5000 ms (collapsed, agents busy)",
      "poll interval 10000 ms (collapsed, all agents done or idle)",
    ]);
  });

  it("logs a new reason at the same interval", async () => {
    const { poller, ticks, logs } = setup({
      ps: [fail("orca", "Runtime is starting"), ok(psWith("working"))],
      status: [statusUp],
    });
    poller.start();
    await settle();
    ticks[0]?.fn();
    await settle();
    expect(logs).toEqual([
      "poll interval 5000 ms (collapsed, no agent list yet)",
      "poll interval 5000 ms (collapsed, agents busy)",
    ]);
  });

  it("shown while Orca is down checks status, not ps", async () => {
    const { poller, calls } = setup({
      ps: [fail("timeout", "slow")],
      status: [statusDown],
    });
    poller.start();
    await settle();
    poller.setMode("hidden");
    poller.setMode("collapsed");
    await settle();
    expect(calls).toEqual(["ps", "status", "status"]);
    expect(poller.current().status).toBe("orca-not-running");
  });

  it("forgets busy agents when ps fails", async () => {
    const { poller, ticks, logs } = setup({
      ps: [ok(psWith("working")), fail("orca", "Runtime is starting"), ok(psWith("done"))],
      status: [statusUp],
    });
    poller.start();
    await settle();
    ticks[0]?.fn();
    await settle();
    expect(poller.current().status).toBe("error");
    ticks[1]?.fn();
    await settle();
    expect(logs.at(-1)).toBe("poll interval 10000 ms (collapsed, all agents done or idle)");
  });

  it("keeps polling when a change listener throws", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { poller, ticks, calls } = setup({
      ps: [ok(psWith("working")), ok(psWith("done"))],
    });
    poller.events.on("change", () => {
      throw new Error("listener broke");
    });
    poller.start();
    await settle();
    expect(errorSpy).toHaveBeenCalled();
    expect(ticks).toHaveLength(1);
    ticks[0]?.fn();
    await settle();
    expect(calls).toEqual(["ps", "ps"]);
  });

  it("a rejected runner gives the error view and polling continues", async () => {
    const { poller, ticks } = setup({ ps: [] });
    poller.start();
    await settle();
    expect(poller.current()).toEqual({ status: "error", message: "no reply queued for ps" });
    expect(ticks).toHaveLength(1);
  });

  it("checks status after a timeout and shows orca-not-running", async () => {
    const { poller, calls } = setup({
      ps: [fail("timeout", "Orca timed out")],
      status: [statusDown],
    });
    poller.start();
    await settle();
    expect(calls).toEqual(["ps", "status"]);
    expect(poller.current()).toEqual({ status: "orca-not-running", message: "Orca isn't running" });
  });

  it("checks status after a spawn failure", async () => {
    const { poller, calls } = setup({
      ps: [fail("spawn", "Orca CLI failed")],
      status: [statusDown],
    });
    poller.start();
    await settle();
    expect(calls).toEqual(["ps", "status"]);
    expect(poller.current().status).toBe("orca-not-running");
  });

  it("re-emits an unchanged ready view after refreshMs", async () => {
    const { poller, ticks, emitted, setNow } = setup(
      { ps: [ok(psWith("working"))] },
      {
        manualClock: true,
      },
    );
    poller.start();
    await settle();
    expect(emitted).toHaveLength(1);
    for (const [index, time] of [5000, 10000, 15000].entries()) {
      setNow(time);
      ticks[index]?.fn();
      await settle();
    }
    expect(emitted).toHaveLength(2);
    expect(emitted[1]).toMatchObject({ status: "ready", at: 15000 });
  });

  it("does not re-emit an unchanged view before refreshMs", async () => {
    const { poller, ticks, emitted, setNow } = setup(
      { ps: [ok(psWith("working"))] },
      {
        manualClock: true,
      },
    );
    poller.start();
    await settle();
    for (const [index, time] of [5000, 10000, 14999].entries()) {
      setNow(time);
      ticks[index]?.fn();
      await settle();
    }
    expect(emitted).toHaveLength(1);
  });

  it("classifies a done agent that asked a question as needs-you", async () => {
    const { poller } = setup({ ps: [ok(psAsking("done", "Ship it?"))] });
    poller.start();
    await settle();
    const view = poller.current();
    expect(view.status === "ready" && view.agents[0]?.state).toBe("needs-you");
  });

  it("emits groups when an agent moves into needs-you", async () => {
    const { poller, ticks, groups } = setup({
      ps: [ok(psAsking("working", "")), ok(psAsking("done", "Ship it?"))],
    });
    poller.start();
    await settle();
    ticks[0]?.fn();
    await settle();
    expect(groups).toHaveLength(1);
    expect(groups[0]).toHaveLength(1);
    expect(groups[0]?.[0]).toMatchObject({ from: "working", to: "needs-you" });
  });

  it("emits groups for an agent that moved into needs-you while Orca was failing", async () => {
    const { poller, ticks, groups } = setup({
      ps: [ok(psAsking("working", "")), fail("orca", "boom"), ok(psAsking("done", "Ship it?"))],
      status: [statusUp],
    });
    poller.start();
    await settle();
    ticks[0]?.fn();
    await settle();
    expect(poller.current().status).toBe("error");
    ticks[1]?.fn();
    await settle();
    expect(groups).toHaveLength(1);
    expect(groups[0]?.[0]).toMatchObject({ from: "working", to: "needs-you" });
  });

  it("still emits the change when a groups listener throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { poller, ticks, emitted } = setup({
      ps: [
        ok(psAsking("working", "")),
        ok(psAsking("done", "Ship it?")),
        ok(psAsking("working", "")),
      ],
    });
    poller.events.on("groups", () => {
      throw new Error("listener");
    });
    poller.start();
    await settle();
    ticks[0]?.fn();
    await settle();
    expect(emitted).toHaveLength(2);
    ticks[1]?.fn();
    await settle();
    expect(emitted).toHaveLength(3);
  });

  it("emits no groups on the first snapshot", async () => {
    const { poller, groups } = setup({ ps: [ok(psAsking("done", "Ship it?"))] });
    poller.start();
    await settle();
    expect(groups).toEqual([]);
  });

  it("emits no groups when a poll changes nothing", async () => {
    const { poller, ticks, groups } = setup({
      ps: [ok(psAsking("working", "a")), ok(psAsking("working", "b"))],
    });
    poller.start();
    await settle();
    ticks[0]?.fn();
    await settle();
    expect(groups).toEqual([]);
  });

  it("refresh reclassifies the last rows without calling Orca", async () => {
    let isSeen = false;
    const { poller, calls, emitted } = setup(
      { ps: [ok(psAsking("done", "Finished."))] },
      { seen: () => isSeen },
    );
    poller.start();
    await settle();
    const first = poller.current();
    expect(first.status === "ready" && first.agents[0]?.state).toBe("your-turn");
    const before = emitted.length;
    isSeen = true;
    poller.refresh();
    const next = poller.current();
    expect(next.status === "ready" && next.agents[0]?.state).toBe("done");
    expect(emitted).toHaveLength(before + 1);
    expect(calls).toEqual(["ps"]);
  });

  it("shows a stored rename and drops it when Orca disagrees", async () => {
    let stored: RenameRecord = {
      term_0: { title: "Cart race", at: 0 },
      term_1: { title: "Mine", at: 0 },
    };
    const dropped: string[][] = [];
    const ps = {
      worktrees: [
        {
          repo: "api",
          displayName: "main",
          agents: [
            { address: "term_0", state: "working", activity: { title: "Cart race" } },
            { address: "term_1", state: "working", activity: { title: "Other" } },
          ],
        },
      ],
    };
    const { poller } = setup(
      { ps: [ok(ps)] },
      {
        renames: {
          all: () => stored,
          drop: (keys) => {
            dropped.push([...keys]);
            stored = Object.fromEntries(Object.entries(stored).filter(([k]) => !keys.includes(k)));
          },
        },
      },
    );
    poller.start();
    await settle();
    const view = poller.current();
    expect(dropped).toEqual([["term_1"]]);
    if (view.status !== "ready") throw new Error("not ready");
    expect(view.agents.map((agent) => agent.title)).toEqual(["Cart race", "Other"]);
  });

  it("keeps showing agents when the rename store fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { poller } = setup(
      { ps: [ok(psWith("working"))] },
      {
        renames: {
          all: () => {
            throw new Error("corrupt");
          },
          drop: () => {
            throw new Error("corrupt");
          },
        },
      },
    );
    poller.start();
    await settle();
    const view = poller.current();
    expect(view.status).toBe("ready");
    expect(error).toHaveBeenCalled();
  });

  it("refresh rebuilds titles from the store without dropping", async () => {
    let stored: RenameRecord = {};
    const drop = vi.fn();
    const { poller, calls } = setup(
      { ps: [ok(psWith("working"))] },
      { renames: { all: () => stored, drop } },
    );
    poller.start();
    await settle();
    drop.mockClear();
    const before = calls.length;
    stored = { term_0: { title: "Renamed", at: 1 } };
    poller.refresh();
    const view = poller.current();
    if (view.status !== "ready") throw new Error("not ready");
    expect(view.agents[0]?.title).toBe("Renamed");
    expect(drop).not.toHaveBeenCalled();
    expect(calls).toHaveLength(before);
  });
});
