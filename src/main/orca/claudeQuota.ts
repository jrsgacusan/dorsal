import type { PsResult } from "./schema";

type Agent = PsResult["worktrees"][number]["agents"][number];
export type ClaudeQuotaWindow = { reportedAt: number; resetsAt: number; sharedMessage: string };

const MINUTE = 60_000;
const FIVE_HOURS = 300 * MINUTE;
const RESET_CLOCK =
  /\b5-hour (?:usage )?limit\s*[·•—–-]\s*(resets\s+(\d{1,2})(?::([0-5]\d))?\s*([ap])m\s*\(([^()]+)\))\.?$/i;

export function claudeQuotaWindow(agent: Agent): ClaudeQuotaWindow | null {
  const main = agent.mainAgent;
  if (
    agent.agentType !== "claude" ||
    agent.state !== "done" ||
    main?.outcome === "success" ||
    main?.failure?.error !== "rate_limit"
  )
    return null;
  const report =
    main.failure.message?.trim() ||
    (agent.programStatus?.state === "error" ? agent.programStatus.message : null);
  const reportedAt =
    main.stateStartedAt ??
    agent.stateStartedAt ??
    agent.programStatus?.observedAt ??
    agent.updatedAt;
  const match = report?.trim().match(RESET_CLOCK);
  if (
    !match ||
    reportedAt == null ||
    reportedAt < 0 ||
    !Number.isFinite(new Date(reportedAt + FIVE_HOURS).getTime())
  )
    return null;
  const [, label, hour, minute = "00", period, zone] = match;
  if (!hour || !zone || Number(hour) < 1 || Number(hour) > 12) return null;
  const clockHour = (Number(hour) % 12) + (period?.toLowerCase() === "p" ? 12 : 0);
  const target = String(clockHour).padStart(2, "0") + ":" + minute;
  let clock: Intl.DateTimeFormat;
  try {
    clock = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
  } catch {
    return null;
  }
  const nextMinute = (Math.floor(reportedAt / MINUTE) + 1) * MINUTE;
  for (let resetsAt = nextMinute; resetsAt <= reportedAt + FIVE_HOURS; resetsAt += MINUTE) {
    if (clock.format(resetsAt) === target) {
      return { reportedAt, resetsAt, sharedMessage: `Shared Claude account limit · ${label}` };
    }
  }
  return null;
}

export function createSharedClaudeQuota(isSystemAccountOnly: () => Promise<boolean>) {
  let current: ClaudeQuotaWindow | null = null;
  let systemOnly = false;
  let checkAccountsAt = 0;
  let lastSuccessAt = 0;

  return async (ps: PsResult, now: number): Promise<ClaudeQuotaWindow | null> => {
    if (current && current.resetsAt <= now) current = null;
    let candidate = current;
    for (const worktree of ps.worktrees) {
      if (worktree.hostId !== "local") continue;
      for (const agent of worktree.agents) {
        if (agent.agentType !== "claude" || agent.state !== "done") continue;
        const at = agent.mainAgent?.stateStartedAt ?? agent.stateStartedAt ?? agent.updatedAt;
        if (agent.mainAgent?.outcome === "success" && at != null && at <= now)
          lastSuccessAt = Math.max(lastSuccessAt, at);
        const window = claudeQuotaWindow(agent);
        if (
          window &&
          window.reportedAt <= now &&
          now < window.resetsAt &&
          (!candidate || window.reportedAt > candidate.reportedAt)
        )
          candidate = window;
      }
    }
    if (!candidate || candidate.reportedAt <= lastSuccessAt) {
      current = null;
      return null;
    }
    if (now >= checkAccountsAt) {
      systemOnly = await isSystemAccountOnly();
      checkAccountsAt = now + MINUTE;
    }
    current = systemOnly ? candidate : null;
    return current;
  };
}
