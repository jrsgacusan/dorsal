import type { AgentRow, AgentState } from "../../shared/agents";
import type { RenameRecord } from "../renames";
import type { PsResult, StatusResult } from "./schema";

type PsAgent = PsResult["worktrees"][number]["agents"][number];

function stateOf(state: string | null | undefined): AgentState {
  if (state === "blocked" || state === "waiting") return "needs-you";
  if (state === "done") return "done";
  return "working";
}

function firstText(...values: Array<string | null | undefined>): string | undefined {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed) return trimmed;
  }
  return undefined;
}

function titleOf(agent: PsAgent): string {
  return (
    firstText(
      agent.taskTitle,
      agent.displayName,
      agent.conversationName,
      agent.activity?.title,
      agent.prompt,
      agent.agentType,
    ) ?? "Agent"
  );
}

export function toAgentRows(
  ps: PsResult,
  titles: Readonly<Record<string, string>> = {},
): AgentRow[] {
  const rows = new Map<string, AgentRow>();
  const started = new Map<string, number>();
  for (const worktree of ps.worktrees) {
    const worktreeName =
      firstText(worktree.displayName, worktree.branch?.replace(/^refs\/heads\//, "")) ?? "";
    for (const agent of worktree.agents) {
      const key = firstText(agent.address, agent.orcaSessionId, agent.paneKey);
      if (!key) continue;
      rows.set(key, {
        key,
        state: stateOf(agent.state),
        failed: agent.interrupted === true,
        title: titles[key] ?? titleOf(agent),
        repo: worktree.repo ?? "",
        worktree: worktreeName,
        lastMessage: agent.lastAssistantMessage ?? "",
        updatedAt: agent.updatedAt ?? agent.stateStartedAt ?? null,
        terminal: agent.address?.startsWith("term_") ? agent.address : null,
        sessionId: firstText(agent.orcaSessionId) ?? null,
        menu: agent.agentWait !== null && agent.agentWait !== undefined,
        agent: agent.agentType?.trim() ?? "",
      });
      started.set(key, agent.stateStartedAt ?? Number.NEGATIVE_INFINITY);
    }
  }
  const startedAt = (key: string) => started.get(key) ?? Number.NEGATIVE_INFINITY;
  return [...rows.values()].toSorted(
    (left, right) =>
      startedAt(right.key) - startedAt(left.key) || left.key.localeCompare(right.key),
  );
}

export function staleRenames(ps: PsResult, renames: RenameRecord, readAt: number): string[] {
  const stale: string[] = [];
  for (const worktree of ps.worktrees) {
    for (const agent of worktree.agents) {
      const key = firstText(agent.address, agent.orcaSessionId, agent.paneKey);
      if (!key) continue;
      const entry = renames[key];
      if (!entry || entry.at >= readAt) continue;
      const reported = agent.activity?.title?.trim();
      if (reported && reported !== entry.title) stale.push(key);
    }
  }
  return stale;
}

export function isOrcaDown(status: StatusResult): boolean {
  return status.app?.running === false || status.runtime?.reachable === false;
}
