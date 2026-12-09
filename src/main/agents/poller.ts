import { EventEmitter } from "node:events";
import type { AgentsView } from "../../shared/agents";
import {
  isOrcaDown,
  toAgentRows,
  type OrcaFailure,
  type OrcaResult,
  type OrcaResultFor,
} from "../orca";

type Scheduled = { cancel(): void };

export type PollerDeps = {
  runner: { run<K extends "ps" | "status">(key: K): Promise<OrcaResult<OrcaResultFor<K>>> };
  refreshMs?: number;
  intervalMs?: number;
  now?: () => number;
  schedule?: (fn: () => void, ms: number) => Scheduled;
};

const DEFAULT_INTERVAL_MS = 5000;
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

function logFailure(error: unknown) {
  console.error("poller", error);
}

export function createPoller(deps: PollerDeps) {
  const intervalMs = deps.intervalMs ?? DEFAULT_INTERVAL_MS;
  const refreshMs = deps.refreshMs ?? DEFAULT_REFRESH_MS;
  const now = deps.now ?? Date.now;
  const schedule = deps.schedule ?? defaultSchedule;
  const events = new EventEmitter();
  let view: AgentsView = { status: "loading" };
  let running = false;
  let polling = false;
  let pending: Scheduled | undefined;
  let lastEmitAt = 0;

  function publish(next: AgentsView) {
    const changed = withoutTime(next) !== withoutTime(view);
    view = next;
    const time = now();
    const stale = next.status === "ready" && time - lastEmitAt >= refreshMs;
    if (!changed && !stale) return;
    lastEmitAt = time;
    try {
      events.emit("change", view);
    } catch (error) {
      console.error("poller", error);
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

  async function readView(): Promise<AgentsView> {
    const ps = await deps.runner.run("ps");
    if (ps.ok) {
      return { status: "ready", agents: toAgentRows(ps.result), at: now() };
    }
    return viewAfterFailure(ps);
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
      if (running) pending = schedule(tick, intervalMs);
    }
  }

  function tick() {
    pending = undefined;
    if (running) poll().catch(logFailure);
  }

  return {
    events,
    current: () => view,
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
