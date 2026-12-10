import { describe, expect, it, vi } from "vitest";
import { createFootprintSampler, summarize, type ProcessMetric } from "./footprint";

function metric(workingSetSize: number, percentCPUUsage: number): ProcessMetric {
  return { type: "Browser", memory: { workingSetSize }, cpu: { percentCPUUsage } };
}

function setup(metrics: ProcessMetric[] | (() => ProcessMetric[])) {
  const read = typeof metrics === "function" ? metrics : () => metrics;
  const scheduled: { fn: () => void; ms: number; cancel: ReturnType<typeof vi.fn> }[] = [];
  const log = vi.fn();
  const warn = vi.fn();
  const sampler = createFootprintSampler({
    metrics: read,
    log,
    warn,
    schedule: (fn, ms) => {
      const cancel = vi.fn();
      scheduled.push({ fn, ms, cancel });
      return { cancel };
    },
  });
  return { sampler, scheduled, log, warn };
}

describe("summarize", () => {
  it("summarize sums memory and cpu", () => {
    expect(summarize([metric(102400, 0.5), metric(51200, 1.25)])).toEqual({
      memoryMB: 150,
      cpuPercent: 1.8,
      processes: 2,
    });
  });
});

describe("createFootprintSampler", () => {
  const normal = [metric(102400, 0.5), metric(51200, 1.25)];

  it("samples once after a mode change", () => {
    const { sampler, scheduled, log } = setup(normal);
    sampler.setMode("collapsed");
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]?.ms).toBe(30000);
    scheduled[0]?.fn();
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith("footprint collapsed: 150 MB, 1.8% CPU over 2 processes");
  });

  it("cancels the pending sample on a new mode", () => {
    const { sampler, scheduled, log } = setup(normal);
    sampler.setMode("collapsed");
    sampler.setMode("expanded");
    expect(scheduled[0]?.cancel).toHaveBeenCalledTimes(1);
    scheduled[1]?.fn();
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0]?.[0]).toContain("footprint expanded:");
  });

  it("warns above the limit", () => {
    const { sampler, scheduled, log, warn } = setup([metric(307200, 2)]);
    sampler.setMode("expanded");
    scheduled[0]?.fn();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toContain("over the 250 MB limit");
    expect(warn.mock.calls[0]?.[0]).toContain("footprint expanded: 300 MB");
    expect(log).not.toHaveBeenCalled();
  });

  it("stop cancels the pending sample", () => {
    const { sampler, scheduled, log } = setup(normal);
    sampler.setMode("collapsed");
    sampler.stop();
    expect(scheduled[0]?.cancel).toHaveBeenCalledTimes(1);
    expect(log).not.toHaveBeenCalled();
  });

  it("resets the CPU window when the mode changes", () => {
    const metrics = vi.fn(() => normal);
    const { sampler, scheduled } = setup(metrics);
    sampler.setMode("expanded");
    expect(metrics).toHaveBeenCalledTimes(1);
    scheduled[0]?.fn();
    expect(metrics).toHaveBeenCalledTimes(2);
  });

  it("warns when reading metrics fails", () => {
    let calls = 0;
    const { sampler, scheduled, log, warn } = setup(() => {
      calls += 1;
      if (calls > 1) {
        throw new Error("boom");
      }
      return normal;
    });
    sampler.setMode("collapsed");
    scheduled[0]?.fn();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toContain("footprint sample failed: boom");
    expect(log).not.toHaveBeenCalled();
  });

  it("warns when the reset read fails and still schedules", () => {
    let calls = 0;
    const { sampler, scheduled, warn } = setup(() => {
      calls += 1;
      if (calls === 1) {
        throw new Error("boom");
      }
      return normal;
    });
    expect(() => sampler.setMode("collapsed")).not.toThrow();
    expect(warn.mock.calls[0]?.[0]).toContain("footprint sample failed: boom");
    expect(scheduled).toHaveLength(1);
  });

  it("warns on an empty or non-finite sample", () => {
    const empty = setup([]);
    empty.sampler.setMode("collapsed");
    empty.scheduled[0]?.fn();
    expect(empty.warn.mock.calls.at(-1)?.[0]).toContain("footprint sample failed");
    expect(empty.log).not.toHaveBeenCalled();
    const nan = setup([metric(Number.NaN, 1)]);
    nan.sampler.setMode("collapsed");
    nan.scheduled[0]?.fn();
    expect(nan.warn.mock.calls.at(-1)?.[0]).toContain("footprint sample failed");
    expect(nan.log).not.toHaveBeenCalled();
  });
});
