import type { AgentRow, AgentsView, GroupChange } from "../../../shared/agents";

export type NudgeTarget = { key: string; updatedAt: number | null };

function recency(change: GroupChange): number {
  return change.updatedAt ?? Number.NEGATIVE_INFINITY;
}

export function nudgeFromChanges(changes: GroupChange[]): NudgeTarget | null {
  let newest: GroupChange | null = null;
  for (const change of changes) {
    if (change.to !== "needs-you" || change.from === "needs-you") continue;
    if (newest === null || recency(change) >= recency(newest)) newest = change;
  }
  return newest === null ? null : { key: newest.key, updatedAt: newest.updatedAt };
}

export function nudgeAgent(target: NudgeTarget | null, view: AgentsView): AgentRow | null {
  if (target === null || view.status !== "ready") return null;
  const agent = view.agents.find((row) => row.key === target.key);
  return agent?.state === "needs-you" ? agent : null;
}

export function nudgeId(target: NudgeTarget): string {
  return `${target.key}:${target.updatedAt}`;
}
