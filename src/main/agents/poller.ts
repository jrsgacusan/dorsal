import { EventEmitter } from "node:events";
import type { AgentRow, AgentsView } from "../../shared/agents";
import {
  createSharedClaudeQuota,
  type ClaudeQuotaWindow,
  isOrcaDown,
  staleRenames,
  toAgentRows,
  type OrcaFailure,
  type OrcaResult,
  type OrcaResultFor,
  type PsResult,
} from "../orca";
import type { RenameRecord } from "../renames";
import { classifyRows, diffGroups, type SeenCheck } from "./groups";
import { isBusyState, pollPlan, type OverlayMode } from "./plan";

type Scheduled = { cancel(): void };

export type PollerDeps = {
  runner: {
    run<K extends "ps" | "status" | "claudeAccounts">(
      key: K,
    ): Promise<OrcaResult<OrcaResultFor<K>>>;
  };
  refreshMs?: number;
  log?: (line: string) => void;
  now?: () => number;
  seen?: SeenCheck;
  renames?: { all(): RenameRecord; drop(keys: readonly string[]): void };
  schedule?: (fn: () => void, ms: number) => Scheduled;
};

const DEFAULT_REFRESH_MS = 15000;

function checksStatus(kind: OrcaFailure["kind"]): boolean {
  return kind === "spawn" || kind === "orca" || kind === "timeout";
}

function defaultSchedule(fn: () => void, ms: number): Scheduled {
  const handle = setTimeout(fn, ms);
  return { cancel: () => clearTimeout(handle) };
}

function withoutTime(view: AgentsView): string {
  if (view.status === "ready") return JSON.stringify({ ...view, at: 0 });
  return JSON.stringify(view);
}

function titlesOf(renames: RenameRecord): Record<string, string> {
  return Object.fromEntries(Object.entries(renames).map(([key, entry]) => [key, entry.title]));
}

function logFailure(error: unknown) {
  console.error("poller", error);
}

export function createPoller(deps: PollerDeps) {
  const refreshMs = deps.refreshMs ?? DEFAULT_REFRESH_MS;
  const now = deps.now ?? Date.now;
  const schedule = deps.schedule ?? defaultSchedule;
  const seen = deps.seen ?? (() => true);
  const log = deps.log ?? ((line: string) => console.info(line));
  const events = new EventEmitter();
  let view: AgentsView = { status: "loading" };
  let running = false;
  let polling = false;
  let pending: Scheduled | undefined;
  let pendingMs: number | null = null;
  let mode: OverlayMode = "collapsed";
  let busy = false;
  let pollAgain = false;
  let loggedPlan: { ms: number | null; reason: string } | undefined;
  let lastEmitAt = 0;
  let lastPs: PsResult | null = null;
  let lastRows: AgentRow[] | null = null;
  let lastReady: AgentRow[] | null = null;
  let sharedQuota: ClaudeQuotaWindow | null = null;
  const readSharedQuota = createSharedClaudeQuota(async () => {
    const accounts = await deps.runner.run("claudeAccounts").catch((error: unknown) => {
      console.error("Claude account lookup failed", error);
      return null;
    });
    return (
      accounts?.ok === true &&
      accounts.result.accounts.length === 0 &&
      accounts.result.activeAccountId === null
    );
  });

  function publish(next: AgentsView) {
    const changed = withoutTime(next) !== withoutTime(view);
    const previousReady = lastReady;
    view = next;
    if (next.status === "ready") lastReady = next.agents;
    const time = now();
    const stale = next.status === "ready" && time - lastEmitAt >= refreshMs;
    if (!changed && !stale) return;
    lastEmitAt = time;
    try {
      events.emit("change", view);
    } catch (error) {
      console.error("poller change listener", error);
    }
    if (next.status === "ready" && previousReady) {
      try {
        const groups = diffGroups(previousReady, next.agents);
        if (groups.length > 0) events.emit("groups", groups);
      } catch (error) {
        console.error("poller groups listener", error);
      }
    }
  }

  async function viewAfterFailure(failure: OrcaFailure): Promise<AgentsView> {
    if (failure.kind === "not-installed") {
      return { status: "orca-not-running", message: failure.message };
    }
    if (checksStatus(failure.kind)) {
      const status = await deps.runner.run("status");
      if (status.ok && isOrcaDown(status.result)) {
        return { status: "orca-not-running", message: "Orca isn't running" };
      }
    }
    return { status: "error", message: failure.message };
  }

  function logPlan(plan: { ms: number | null; reason: string }) {
    if (loggedPlan && plan.ms === loggedPlan.ms && plan.reason === loggedPlan.reason) return;
    loggedPlan = plan;
    log(`poll interval ${plan.ms === null ? "off" : `${plan.ms} ms`} (${plan.reason})`);
  }

  function scheduleNext() {
    if (!running) return;
    const plan = pollPlan(mode, view, busy);
    logPlan(plan);
    if (plan.ms === null) return;
    pendingMs = plan.ms;
    pending = schedule(tick, plan.ms);
  }

  function storedRenames(): RenameRecord {
    try {
      return deps.renames?.all() ?? {};
    } catch (error) {
      console.error("rename store", error);
      return {};
    }
  }

  function dropStaleRenames(ps: PsResult, readAt: number) {
    const renames = deps.renames;
    if (!renames) return;
    try {
      renames.drop(staleRenames(ps, renames.all(), readAt));
    } catch (error) {
      console.error("rename store", error);
    }
  }

  function rowsFor(ps: PsResult): AgentRow[] {
    return toAgentRows(ps, titlesOf(storedRenames()), sharedQuota, now());
  }

  async function readView(): Promise<AgentsView> {
    busy = false;
    if (view.status === "orca-not-running") {
      const status = await deps.runner.run("status");
      if (status.ok && isOrcaDown(status.result)) return view;
    }
    const readAt = now();
    const ps = await deps.runner.run("ps");
    if (ps.ok) {
      busy = ps.result.worktrees.some((worktree) =>
        worktree.agents.some((agent) => isBusyState(agent.state)),
      );
      dropStaleRenames(ps.result, readAt);
      sharedQuota = await readSharedQuota(ps.result, now());
      lastPs = ps.result;
      lastRows = rowsFor(ps.result);
      return { status: "ready", agents: classifyRows(lastRows, seen), at: now() };
    }
    lastPs = null;
    lastRows = null;
    return viewAfterFailure(ps);
  }

  function refresh() {
    if (view.status !== "ready" || !lastPs) return;
    lastRows = rowsFor(lastPs);
    publish({ status: "ready", agents: classifyRows(lastRows, seen), at: now() });
  }

  async function poll() {
    if (polling) return;
    polling = true;
    try {
      publish(await readView());
    } catch (error) {
      publish({ status: "error", message: error instanceof Error ? error.message : String(error) });
    } finally {
      polling = false;
      if (pollAgain && running && mode !== "hidden") {
        pollAgain = false;
        poll().catch(logFailure);
      } else {
        pollAgain = false;
        scheduleNext();
      }
    }
  }

  function tick() {
    pending = undefined;
    if (running && mode !== "hidden") poll().catch(logFailure);
  }

  function setMode(next: OverlayMode) {
    if (next === mode) return;
    const previous = mode;
    mode = next;
    if (!running) return;
    if (next === "hidden") {
      pending?.cancel();
      pending = undefined;
      logPlan(pollPlan(mode, view, busy));
      return;
    }
    if (previous === "hidden") {
      if (polling) pollAgain = true;
      else poll().catch(logFailure);
      return;
    }
    const plan = pollPlan(mode, view, busy);
    if (plan.ms === pendingMs && pending) return;
    logPlan(plan);
    if (polling) return;
    pending?.cancel();
    scheduleNext();
  }

  return {
    events,
    current: () => view,
    setMode,
    refresh,
    mode: () => mode,
    start() {
      if (running) return;
      running = true;
      poll().catch(logFailure);
    },
    stop() {
      running = false;
      pending?.cancel();
      pending = undefined;
    },
  };
}

export type Poller = ReturnType<typeof createPoller>;
