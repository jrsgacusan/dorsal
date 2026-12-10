import { describe, expect, it } from "vitest";
import type { AgentRow, AgentState, AgentsView } from "../../../shared/agents";
import { moodOf, moodOfView } from "./mood";

function ready(...states: AgentState[]): AgentsView {
  const agents: AgentRow[] = states.map((state, index) => ({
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
  }));
  return { status: "ready", agents, at: 0 };
}

describe("moodOf", () => {
  it.each([
    ["amber", "needs-you"],
    ["blue", "busy"],
    ["grey", "done"],
    ["dim", "off"],
  ] as const)("maps %s to %s", (tone, mood) => {
    expect(moodOf(tone)).toBe(mood);
  });
});

describe("moodOfView", () => {
  it("is off while loading", () => {
    expect(moodOfView({ status: "loading" })).toBe("off");
  });

  it("is off when Orca is not running", () => {
    expect(moodOfView({ status: "orca-not-running", message: "" })).toBe("off");
  });

  it("needs you on an error", () => {
    expect(moodOfView({ status: "error", message: "" })).toBe("needs-you");
  });

  it("is busy while an agent works", () => {
    expect(moodOfView(ready("working"))).toBe("busy");
  });

  it("needs you when one agent needs you and another works", () => {
    expect(moodOfView(ready("needs-you", "working"))).toBe("needs-you");
  });

  it("is done when an agent ended its turn", () => {
    expect(moodOfView(ready("your-turn"))).toBe("done");
  });

  it("is done with no agents", () => {
    expect(moodOfView(ready())).toBe("done");
  });
});
