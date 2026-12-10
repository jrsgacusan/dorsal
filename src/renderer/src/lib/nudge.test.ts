import { describe, expect, it } from "vitest";
import type { AgentRow, AgentState, AgentsView, GroupChange } from "../../../shared/agents";
import { nudgeAgent, nudgeFromChanges, nudgeId, PULSE, shouldPulse } from "./nudge";

function change(
  key: string,
  from: AgentState | null,
  to: AgentState | null,
  updatedAt: number | null,
): GroupChange {
  return { key, title: key, lastMessage: "", updatedAt, from, to };
}

function row(key: string, state: AgentState): AgentRow {
  return {
    key,
    state,
    failed: false,
    title: key,
    repo: "r",
    worktree: "w",
    lastMessage: "",
    updatedAt: 1,
    terminal: null,
    sessionId: null,
    menu: false,
    agent: "claude",
  };
}

function ready(...agents: AgentRow[]): AgentsView {
  return { status: "ready", agents, at: 1 };
}

describe("nudgeFromChanges", () => {
  it("picks the newest agent that moved into needs-you", () => {
    const target = nudgeFromChanges([
      change("a", "working", "needs-you", 10),
      change("b", "done", "needs-you", 30),
      change("c", null, "needs-you", 20),
    ]);
    expect(target).toEqual({ key: "b", updatedAt: 30 });
  });

  it("treats a missing updatedAt as the oldest and lets the later tie win", () => {
    expect(
      nudgeFromChanges([
        change("a", "working", "needs-you", 5),
        change("b", "working", "needs-you", null),
      ]),
    ).toEqual({ key: "a", updatedAt: 5 });
    expect(
      nudgeFromChanges([
        change("a", "working", "needs-you", 5),
        change("b", "working", "needs-you", 5),
      ]),
    ).toEqual({ key: "b", updatedAt: 5 });
  });

  it("ignores changes that stay in or leave needs-you", () => {
    expect(
      nudgeFromChanges([
        change("a", "needs-you", "needs-you", 10),
        change("b", "needs-you", "working", 20),
        change("c", "needs-you", null, 30),
      ]),
    ).toBeNull();
  });

  it("returns null when nothing moved into needs-you", () => {
    expect(nudgeFromChanges([])).toBeNull();
    expect(nudgeFromChanges([change("a", "working", "done", 1)])).toBeNull();
  });
});

describe("nudgeAgent", () => {
  const target = { key: "a", updatedAt: 1 };

  it("returns the row while it still needs you", () => {
    const agent = row("a", "needs-you");
    expect(nudgeAgent(target, ready(agent))).toBe(agent);
  });

  it("clears when the agent left needs-you or is gone", () => {
    expect(nudgeAgent(target, ready(row("a", "working")))).toBeNull();
    expect(nudgeAgent(target, ready(row("b", "needs-you")))).toBeNull();
    expect(nudgeAgent(target, { status: "loading" })).toBeNull();
    expect(nudgeAgent(null, ready(row("a", "needs-you")))).toBeNull();
  });
});

describe("shouldPulse", () => {
  it("is true for a new id", () => {
    expect(shouldPulse("a:1", new Set(), false)).toBe(true);
  });

  it("is false for an id already pulsed", () => {
    expect(shouldPulse("a:1", new Set(["a:1"]), false)).toBe(false);
  });

  it("is false with Reduce Motion", () => {
    expect(shouldPulse("a:1", new Set(), true)).toBe(false);
  });
});

describe("nudgeId and PULSE", () => {
  it("joins the key and the turn", () => {
    expect(nudgeId({ key: "a", updatedAt: 7 })).toBe("a:7");
    expect(nudgeId({ key: "a", updatedAt: null })).toBe("a:null");
  });

  it("pulses three times over 1.8 s", () => {
    expect(PULSE.scale).toEqual([1, 1.05, 1, 1.05, 1, 1.05, 1]);
    expect(PULSE.transition.duration).toBe(1.8);
  });
});
