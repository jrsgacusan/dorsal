import { describe, expect, it } from "vitest";
import type { AgentRow, AgentState, AgentsView } from "../../../shared/agents";
import { summarize } from "./summary";

function agent(state: AgentState, index: number): AgentRow {
  return {
    key: `k${index}`,
    state,
    failed: false,
    title: "t",
    repo: "r",
    worktree: "w",
    lastMessage: "",
    updatedAt: null,
    terminal: null,
    sessionId: null,
    menu: false,
    agent: "claude",
  };
}

function ready(...states: AgentState[]): AgentsView {
  return { status: "ready", agents: states.map(agent), at: 0 };
}

describe("summarize", () => {
  it("says one agent needs you", () => {
    const summary = summarize(ready("needs-you"));
    expect(summary.sentence).toBe("1 agent needs you");
    expect(summary.pill).toEqual({ tone: "amber", text: "need you", needCount: 1 });
  });

  it("says several agents need you and counts the working ones", () => {
    const summary = summarize(ready("needs-you", "needs-you", "working", "working", "working"));
    expect(summary.sentence).toBe("2 agents need you, 3 working");
    expect(summary.pill).toEqual({
      tone: "amber",
      text: "need you",
      needCount: 2,
      workingText: "3 working",
    });
  });

  it("summarizes unseen turns as Your turn without amber", () => {
    const one = summarize(ready("your-turn"));
    expect(one.sentence).toBe("1 agent ended a turn");
    expect(one.pill).toEqual({ tone: "grey", text: "Your turn" });
    expect(summarize(ready("your-turn", "your-turn")).sentence).toBe("2 agents ended a turn");
  });

  it("needs-you still wins over your-turn", () => {
    const summary = summarize(ready("your-turn", "needs-you"));
    expect(summary.sentence).toBe("1 agent needs you");
    expect(summary.pill.tone).toBe("amber");
  });

  it("says one agent is working", () => {
    const summary = summarize(ready("working", "done"));
    expect(summary.sentence).toBe("1 agent working");
    expect(summary.pill).toEqual({ tone: "blue", text: "1 working" });
  });

  it("says several agents are working", () => {
    expect(summarize(ready("working", "working", "working")).sentence).toBe("3 agents working");
  });

  it("names the limit before a generic failure or unread turn", () => {
    const limited = { ...agent("rate-limited", 0), failed: true };
    const failed = { ...agent("done", 1), failed: true };
    const summary = summarize({
      status: "ready",
      at: 0,
      agents: [failed, limited, agent("your-turn", 2)],
    });
    expect(summary.sentence).toBe("1 agent reached its rate limit");
    expect(summary.pill).toEqual({ tone: "limited", text: "Limit reached" });
    expect(summarize(ready("rate-limited", "rate-limited")).sentence).toBe(
      "2 agents reached their rate limits",
    );
    expect(summarize(ready("needs-you", "rate-limited")).pill.needCount).toBe(1);
  });

  it("says all agents are done", () => {
    const summary = summarize(ready("done", "done", "done", "done"));
    expect(summary.sentence).toBe("All 4 agents done");
    expect(summary.pill).toEqual({ tone: "grey", text: "All done" });
  });

  it("says one agent is done", () => {
    expect(summarize(ready("done")).sentence).toBe("1 agent done");
  });

  it("surfaces a failure after needs-you and working, ahead of unread and done", () => {
    const failed = { ...agent("done", 0), failed: true };
    const mixed = (state: AgentState) =>
      summarize({ status: "ready", agents: [failed, agent(state, 1)], at: 1 });
    expect(mixed("needs-you").mood).toBe("needs-you");
    expect(mixed("working").mood).toBe("busy");
    for (const state of ["your-turn", "done"] as const) {
      expect(mixed(state).mood).toBe("error");
      expect(mixed(state).pill.text).toBe("Run failed");
    }
    expect(summarize(ready()).mood).toBe("sleeping");
    expect(summarize(ready("your-turn")).mood).toBe("idle");
  });
  it("says no agents are running", () => {
    const summary = summarize(ready());
    expect(summary.sentence).toBe("No agents running in Orca");
    expect(summary.pill).toEqual({ tone: "grey", text: "No agents" });
  });

  it("says Orca is not running", () => {
    const summary = summarize({ status: "orca-not-running", message: "x" });
    expect(summary.sentence).toBe("Orca isn't running");
    expect(summary.pill).toEqual({ tone: "dim", text: "Orca not running" });
  });

  it("says agents are loading", () => {
    const summary = summarize({ status: "loading" });
    expect(summary.sentence).toBe("Loading agents");
    expect(summary.pill).toEqual({ tone: "dim", text: "Loading" });
  });

  it("says Orca cannot be read", () => {
    const summary = summarize({ status: "error", message: "boom" });
    expect(summary.sentence).toBe("Can't read Orca");
    expect(summary.pill).toEqual({ tone: "amber", text: "Orca error" });
  });
});
