import type { AgentRow, AgentState } from "../../shared/agents";
import type { RenameRecord } from "../renames";
import type { PsResult, StatusResult } from "./schema";
import { claudeQuotaWindow, type ClaudeQuotaWindow } from "./claudeQuota";

type PsAgent = PsResult["worktrees"][number]["agents"][number];

const PANE_KEY = /^[A-Za-z0-9][A-Za-z0-9._-]*:[A-Za-z0-9][A-Za-z0-9._-]*$/;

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

function completionOf(agent: PsAgent, now: number): Pick<AgentRow, "failed" | "rateLimit"> {
  const interrupted = agent.interrupted === true;
  if (agent.state !== "done") return { failed: interrupted };
  const outcome = agent.mainAgent?.outcome;
  const failure = outcome === "success" ? null : agent.mainAgent?.failure;
  if (failure?.error === "rate_limit") {
    const window = claudeQuotaWindow(agent);
    if (window && window.resetsAt <= now) return { failed: true };
    return {
      failed: true,
      rateLimit: {
        message:
          firstText(
            failure.message,
            agent.programStatus?.state === "error" ? agent.programStatus.message : null,
          ) ?? null,
      },
    };
  }
  return {
    failed:
      interrupted ||
      outcome === "failure" ||
      Boolean(firstText(failure?.error)) ||
      agent.activity?.status === "failed" ||
      agent.programStatus?.state === "error",
  };
}

export function toAgentRows(
  ps: PsResult,
  titles: Readonly<Record<string, string>> = {},
  sharedQuota: ClaudeQuotaWindow | null = null,
  now = Date.now(),
): AgentRow[] {
  const rows = new Map<string, AgentRow>();
  const started = new Map<string, number>();
  for (const worktree of ps.worktrees) {
    const worktreeId = worktree.hostId === "local" ? firstText(worktree.worktreeId) : undefined;
    const worktreeName =
      firstText(worktree.displayName, worktree.branch?.replace(/^refs\/heads\//, "")) ?? "";
    for (const agent of worktree.agents) {
      const address = firstText(agent.address);
      const paneKey = firstText(agent.paneKey);
      const sessionId = firstText(agent.orcaSessionId) ?? null;
      const key = address ?? sessionId ?? paneKey;
      if (!key) continue;
      const terminal = address?.startsWith("term_") ? address : null;
      const completion = completionOf(agent, now);
      if (
        sharedQuota &&
        now < sharedQuota.resetsAt &&
        worktree.hostId === "local" &&
        agent.agentType === "claude" &&
        agent.state === "done" &&
        !completion.rateLimit
      ) {
        completion.rateLimit = { source: "shared-account", message: sharedQuota.sharedMessage };
      }
      rows.set(key, {
        key,
        state: stateOf(agent.state),
        ...completion,
        title: titles[key] ?? titleOf(agent),
        repo: worktree.repo ?? "",
        worktree: worktreeName,
        lastMessage: agent.lastAssistantMessage ?? "",
        updatedAt: agent.updatedAt ?? agent.stateStartedAt ?? null,
        terminal,
        ...(!terminal && worktreeId && paneKey && PANE_KEY.test(paneKey)
          ? { openPane: { worktreeId, paneKey } }
          : {}),
        sessionId,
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
