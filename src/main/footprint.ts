import type { OverlayMode } from "./agents/plan";

export type ProcessMetric = {
  type: string;
  memory: { workingSetSize: number };
  cpu: { percentCPUUsage: number };
};

export type Footprint = { memoryMB: number; cpuPercent: number; processes: number };

export const FOOTPRINT_LIMIT_MB = 250;
export const FOOTPRINT_SAMPLE_MS = 30000;

type Schedule = (fn: () => void, ms: number) => { cancel(): void };

const defaultSchedule: Schedule = (fn, ms) => {
  const timer = setTimeout(fn, ms);
  return { cancel: () => clearTimeout(timer) };
};

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function summarize(metrics: ProcessMetric[]): Footprint {
  const kb = metrics.reduce((sum, metric) => sum + metric.memory.workingSetSize, 0);
  const cpu = metrics.reduce((sum, metric) => sum + metric.cpu.percentCPUUsage, 0);
  return { memoryMB: round1(kb / 1024), cpuPercent: round1(cpu), processes: metrics.length };
}

export function createFootprintSampler(deps: {
  metrics: () => ProcessMetric[];
  log: (line: string) => void;
  warn: (line: string) => void;
  schedule?: Schedule;
  sampleMs?: number;
}): { setMode(mode: OverlayMode): void; stop(): void } {
  const schedule = deps.schedule ?? defaultSchedule;
  const sampleMs = deps.sampleMs ?? FOOTPRINT_SAMPLE_MS;
  let pending: { cancel(): void } | undefined;

  function stop() {
    pending?.cancel();
    pending = undefined;
  }

  function failed(reason: string) {
    deps.warn(`footprint sample failed: ${reason}`);
  }

  function sample(mode: OverlayMode) {
    pending = undefined;
    let footprint: Footprint;
    try {
      footprint = summarize(deps.metrics());
    } catch (error) {
      failed(error instanceof Error ? error.message : String(error));
      return;
    }
    if (
      footprint.processes === 0 ||
      !Number.isFinite(footprint.memoryMB) ||
      !Number.isFinite(footprint.cpuPercent)
    ) {
      failed("no usable metrics");
      return;
    }
    const line = `footprint ${mode}: ${footprint.memoryMB} MB, ${footprint.cpuPercent}% CPU over ${footprint.processes} processes`;
    if (footprint.memoryMB > FOOTPRINT_LIMIT_MB) {
      deps.warn(`${line}, over the ${FOOTPRINT_LIMIT_MB} MB limit`);
      return;
    }
    deps.log(line);
  }

  return {
    setMode(mode) {
      stop();
      try {
        deps.metrics();
      } catch (error) {
        failed(error instanceof Error ? error.message : String(error));
      }
      pending = schedule(() => sample(mode), sampleMs);
    },
    stop,
  };
}
