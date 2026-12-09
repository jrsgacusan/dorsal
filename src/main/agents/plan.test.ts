import { describe, expect, it } from "vitest";
import type { AgentsView } from "../../shared/agents";
import { isBusyState, pollPlan } from "./plan";

const readyView: AgentsView = { status: "ready", agents: [], at: 1 };
const downView: AgentsView = { status: "orca-not-running", message: "x" };

describe("pollPlan", () => {
  it("hidden never polls", () => {
    expect(pollPlan("hidden", readyView, true)).toEqual({ ms: null, reason: "hidden" });
  });

  it("orca down polls status every 30 s in any visible mode", () => {
    for (const mode of ["collapsed", "expanded"] as const) {
      expect(pollPlan(mode, downView, false)).toEqual({ ms: 30000, reason: "orca not running" });
    }
  });

  it("expanded polls every 3 s", () => {
    expect(pollPlan("expanded", readyView, false)).toEqual({ ms: 3000, reason: "expanded" });
  });

  it("collapsed with busy agents polls every 5 s", () => {
    expect(pollPlan("collapsed", readyView, true)).toEqual({
      ms: 5000,
      reason: "collapsed, agents busy",
    });
  });

  it("collapsed with every agent done or idle polls every 10 s", () => {
    expect(pollPlan("collapsed", readyView, false)).toEqual({
      ms: 10000,
      reason: "collapsed, all agents done or idle",
    });
  });

  it("collapsed before a ready view polls every 5 s", () => {
    const views: AgentsView[] = [{ status: "loading" }, { status: "error", message: "boom" }];
    for (const view of views) {
      expect(pollPlan("collapsed", view, false)).toEqual({
        ms: 5000,
        reason: "collapsed, no agent list yet",
      });
    }
  });
});

describe("isBusyState", () => {
  it("is true for working, blocked, waiting, missing and unknown states", () => {
    for (const state of ["working", "blocked", "waiting", null, undefined, "something-new"]) {
      expect(isBusyState(state)).toBe(true);
    }
  });

  it("is false for done and idle", () => {
    expect(isBusyState("done")).toBe(false);
    expect(isBusyState("idle")).toBe(false);
  });
});
