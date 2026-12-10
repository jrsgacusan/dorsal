import { describe, expect, it, vi } from "vitest";
import { createFootprintSampler, summarize, type ProcessMetric } from "./footprint";
import type { PhysFootprint } from "./system";

const MB = 1024 * 1024;

function metric(pid: number, percentCPUUsage: number): ProcessMetric {
  return { pid, type: "Browser", cpu: { percentCPUUsage } };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(
  metrics: ProcessMetric[] | (() => ProcessMetric[]),
  physical: (pids: readonly number[]) => Promise<PhysFootprint> = (pids) =>
    Promise.resolve({ bytes: 150 * MB, processes: pids.length }),
) {
  const read = typeof metrics === "function" ? metrics : () => metrics;
  const scheduled: { fn: () => void; ms: number; cancel: ReturnType<typeof vi.fn> }[] = [];
  const log = vi.fn();
  const warn = vi.fn();
  const physicalSpy = vi.fn(physical);
  const sampler = createFootprintSampler({
    metrics: read,
    physical: physicalSpy,
    log,
    warn,
    schedule: (fn, ms) => {
      const cancel = vi.fn();
      scheduled.push({ fn, ms, cancel });
      return { cancel };
    },
  });
  return { sampler, scheduled, log, warn, physical: physicalSpy };
}

function deferred() {
  let resolve: (value: PhysFootprint) => void = () => undefined;
  let reject: (reason: Error) => void = () => undefined;
  const promise = new Promise<PhysFootprint>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

describe("summarize", () => {
  it("summarize collects pids and cpu", () => {
    expect(summarize([metric(1, 0.5), metric(2, 1.25)])).toEqual({
      pids: [1, 2],
      cpuPercent: 1.8,
    });
  });
});

describe("createFootprintSampler", () => {
  const normal = [metric(1, 0.5), metric(2, 1.25)];

  it("samples once after a mode change", async () => {
    const { sampler, scheduled, log, warn, physical } = setup(normal);
    sampler.setMode("collapsed");
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]?.ms).toBe(30000);
    scheduled[0]?.fn();
    await flush();
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(
      "footprint collapsed: 150 MB phys_footprint, 1.8% CPU over 2 processes",
    );
    expect(physical).toHaveBeenCalledWith([1, 2]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("cancels the pending sample on a new mode", async () => {
    const { sampler, scheduled, log } = setup(normal);
    sampler.setMode("collapsed");
    sampler.setMode("expanded");
    expect(scheduled[0]?.cancel).toHaveBeenCalledTimes(1);
    scheduled[1]?.fn();
    await flush();
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0]?.[0]).toContain("footprint expanded:");
  });

  it("warns above 250 MB", async () => {
    const { sampler, scheduled, log, warn } = setup([metric(1, 2)], () =>
      Promise.resolve({ bytes: 260 * MB, processes: 1 }),
    );
    sampler.setMode("expanded");
    scheduled[0]?.fn();
    await flush();
    expect(log).toHaveBeenCalledWith(
      "footprint expanded: 260 MB phys_footprint, 2% CPU over 1 processes",
    );
    expect(warn).toHaveBeenCalledWith(
      "footprint expanded: 260 MB phys_footprint is above the 250 MB limit",
    );
  });

  it("logs the processes footprint measured", async () => {
    const { sampler, scheduled, log } = setup(normal, () =>
      Promise.resolve({ bytes: 150 * MB, processes: 1 }),
    );
    sampler.setMode("collapsed");
    scheduled[0]?.fn();
    await flush();
    expect(log).toHaveBeenCalledWith(
      "footprint collapsed: 150 MB phys_footprint, 1.8% CPU over 1 processes",
    );
  });

  it("warns just above 250 MB", async () => {
    const { sampler, scheduled, warn } = setup([metric(1, 2)], () =>
      Promise.resolve({ bytes: 250 * MB + 1, processes: 1 }),
    );
    sampler.setMode("expanded");
    scheduled[0]?.fn();
    await flush();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toContain("above the 250 MB limit");
  });

  it("does not warn at exactly 250 MB", async () => {
    const { sampler, scheduled, warn } = setup([metric(1, 2)], () =>
      Promise.resolve({ bytes: 250 * MB, processes: 1 }),
    );
    sampler.setMode("expanded");
    scheduled[0]?.fn();
    await flush();
    expect(warn).not.toHaveBeenCalled();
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

  it("warns when reading metrics fails", async () => {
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
    await flush();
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

  it("warns on an empty or non-finite sample", async () => {
    const empty = setup([]);
    empty.sampler.setMode("collapsed");
    empty.scheduled[0]?.fn();
    await flush();
    expect(empty.warn.mock.calls.at(-1)?.[0]).toContain("footprint sample failed");
    expect(empty.log).not.toHaveBeenCalled();
    expect(empty.physical).not.toHaveBeenCalled();
    const nan = setup([metric(1, Number.NaN)]);
    nan.sampler.setMode("collapsed");
    nan.scheduled[0]?.fn();
    await flush();
    expect(nan.warn.mock.calls.at(-1)?.[0]).toContain("footprint sample failed");
    expect(nan.log).not.toHaveBeenCalled();
  });

  it("warns when the physical read fails", async () => {
    const { sampler, scheduled, log, warn } = setup(normal, () =>
      Promise.reject(new Error("exit 66")),
    );
    sampler.setMode("collapsed");
    scheduled[0]?.fn();
    await flush();
    expect(warn.mock.calls[0]?.[0]).toContain("footprint sample failed: exit 66");
    expect(log).not.toHaveBeenCalled();
  });

  it("warns on a non-finite physical total", async () => {
    const { sampler, scheduled, log, warn } = setup(normal, () =>
      Promise.resolve({ bytes: Number.NaN, processes: 2 }),
    );
    sampler.setMode("collapsed");
    scheduled[0]?.fn();
    await flush();
    expect(warn.mock.calls[0]?.[0]).toContain("footprint sample failed");
    expect(log).not.toHaveBeenCalled();
  });

  it("drops a result that arrives after a mode change", async () => {
    const pending = deferred();
    const { sampler, scheduled, log, warn } = setup(normal, () => pending.promise);
    sampler.setMode("collapsed");
    scheduled[0]?.fn();
    sampler.setMode("expanded");
    pending.resolve({ bytes: 300 * MB, processes: 2 });
    await flush();
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it("drops a result that arrives after stop", async () => {
    const pending = deferred();
    const { sampler, scheduled, log, warn } = setup(normal, () => pending.promise);
    sampler.setMode("collapsed");
    scheduled[0]?.fn();
    sampler.stop();
    pending.resolve({ bytes: 300 * MB, processes: 2 });
    await flush();
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it("drops a failure that arrives after a mode change", async () => {
    const pending = deferred();
    const { sampler, scheduled, warn } = setup(normal, () => pending.promise);
    sampler.setMode("collapsed");
    scheduled[0]?.fn();
    sampler.setMode("expanded");
    pending.reject(new Error("late"));
    await flush();
    expect(warn.mock.calls.some((call) => String(call[0]).includes("late"))).toBe(false);
  });

  it("drops a failure that arrives after stop", async () => {
    const pending = deferred();
    const { sampler, scheduled, warn } = setup(normal, () => pending.promise);
    sampler.setMode("collapsed");
    scheduled[0]?.fn();
    sampler.stop();
    pending.reject(new Error("late"));
    await flush();
    expect(warn.mock.calls.some((call) => String(call[0]).includes("late"))).toBe(false);
  });
});
