import type { OverlayMode } from "./agents/plan";
import type { PhysFootprint } from "./system";

export type ProcessMetric = {
  pid: number;
  type: string;
  cpu: { percentCPUUsage: number };
};

export type Footprint = { pids: readonly number[]; cpuPercent: number };

export const FOOTPRINT_LIMIT_MB = 250;
const BYTES_PER_MB = 1048576;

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
  const cpu = metrics.reduce((sum, metric) => sum + metric.cpu.percentCPUUsage, 0);
  return {
    pids: metrics.map((metric) => metric.pid),
    cpuPercent: round1(cpu),
  };
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createFootprintSampler(deps: {
  metrics: () => ProcessMetric[];
  physical: (pids: readonly number[]) => Promise<PhysFootprint>;
  log: (line: string) => void;
  warn: (line: string) => void;
  schedule?: Schedule;
  sampleMs?: number;
}): { setMode(mode: OverlayMode): void; stop(): void } {
  const schedule = deps.schedule ?? defaultSchedule;
  const sampleMs = deps.sampleMs ?? FOOTPRINT_SAMPLE_MS;
  let pending: { cancel(): void } | undefined;
  let generation = 0;

  function stop() {
    generation += 1;
    pending?.cancel();
    pending = undefined;
  }

  function failed(reason: string) {
    deps.warn(`footprint sample failed: ${reason}`);
  }

  function report(mode: OverlayMode, physical: PhysFootprint, cpuPercent: number) {
    const { bytes, processes } = physical;
    if (!Number.isFinite(bytes)) {
      failed("no usable footprint");
      return;
    }
    const mb = round1(bytes / BYTES_PER_MB);
    deps.log(
      `footprint ${mode}: ${mb} MB phys_footprint, ${cpuPercent}% CPU over ${processes} processes`,
    );
    if (bytes > FOOTPRINT_LIMIT_MB * BYTES_PER_MB) {
      deps.warn(
        `footprint ${mode}: ${mb} MB phys_footprint is above the ${FOOTPRINT_LIMIT_MB} MB limit`,
      );
    }
  }

  function sample(mode: OverlayMode) {
    pending = undefined;
    const current = generation;
    let footprint: Footprint;
    try {
      footprint = summarize(deps.metrics());
    } catch (error) {
      failed(message(error));
      return;
    }
    if (footprint.pids.length === 0 || !Number.isFinite(footprint.cpuPercent)) {
      failed("no usable metrics");
      return;
    }
    deps.physical(footprint.pids).then(
      (physical) => {
        if (current !== generation) return;
        report(mode, physical, footprint.cpuPercent);
      },
      (error: unknown) => {
        if (current !== generation) return;
        failed(message(error));
      },
    );
  }

  return {
    setMode(mode) {
      stop();
      try {
        deps.metrics();
      } catch (error) {
        failed(message(error));
      }
      pending = schedule(() => sample(mode), sampleMs);
    },
    stop,
  };
}
