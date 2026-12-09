import type { AgentsView } from "../../shared/agents";

export type OverlayMode = "hidden" | "collapsed" | "expanded";
export type PollPlan = { ms: number | null; reason: string };

export function isBusyState(state: string | null | undefined): boolean {
  return state !== "done" && state !== "idle";
}

export function pollPlan(mode: OverlayMode, view: AgentsView, busy: boolean): PollPlan {
  if (mode === "hidden") return { ms: null, reason: "hidden" };
  if (view.status === "orca-not-running") return { ms: 30000, reason: "orca not running" };
  if (mode === "expanded") return { ms: 3000, reason: "expanded" };
  if (view.status !== "ready") return { ms: 5000, reason: "collapsed, no agent list yet" };
  if (busy) return { ms: 5000, reason: "collapsed, agents busy" };
  return { ms: 10000, reason: "collapsed, all agents done or idle" };
}
