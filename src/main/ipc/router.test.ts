import { EventEmitter } from "node:events";
import { initTRPC } from "@trpc/server";
import { describe, expect, it, vi } from "vitest";
import type { AgentsView } from "../../shared/agents";
import { createAppRouter } from "./router";

const ready: AgentsView = { status: "ready", agents: [], at: 1 };

function setup(view: AgentsView = ready) {
  const events = new EventEmitter();
  const overlay = { setSize: vi.fn(), setExpanded: vi.fn() };
  const visibilityEvents = new EventEmitter();
  const visibility = {
    state: () => ({ visible: true, seq: 0 }),
    settled: vi.fn(),
    events: visibilityEvents,
  };
  const router = createAppRouter({ poller: { current: () => view, events }, overlay, visibility });
  const createCaller = initTRPC.create().createCallerFactory(router);
  return { events, overlay, visibility, visibilityEvents, createCaller };
}

describe("app router", () => {
  it("snapshot returns the poller's current view", async () => {
    const { createCaller } = setup({ status: "error", message: "nope" });
    expect(await createCaller({}).agents.snapshot()).toEqual({ status: "error", message: "nope" });
  });

  it("onChange yields each change and stops when aborted", async () => {
    const { createCaller, events } = setup();
    const controller = new AbortController();
    const stream = await createCaller({}, { signal: controller.signal }).agents.onChange();
    const iterator = stream[Symbol.asyncIterator]();
    expect(await iterator.next()).toEqual({ done: false, value: ready });
    const first = iterator.next();
    const second: AgentsView = { status: "loading" };
    events.emit("change", ready);
    expect(await first).toEqual({ done: false, value: ready });
    const next = iterator.next();
    events.emit("change", second);
    expect(await next).toEqual({ done: false, value: second });
    const last = iterator.next();
    controller.abort();
    expect((await last).done).toBe(true);
    expect(events.listenerCount("change")).toBe(0);
  });

  it("onChange yields the current view first", async () => {
    const current: AgentsView = { status: "error", message: "now" };
    const { createCaller } = setup(current);
    const controller = new AbortController();
    const stream = await createCaller({}, { signal: controller.signal }).agents.onChange();
    const iterator = stream[Symbol.asyncIterator]();
    expect(await iterator.next()).toEqual({ done: false, value: current });
    controller.abort();
  });

  it("setSize forwards the size", async () => {
    const { createCaller, overlay } = setup();
    await createCaller({}).overlay.setSize({ width: 400, height: 120 });
    expect(overlay.setSize).toHaveBeenCalledWith({ width: 400, height: 120 });
  });

  it("setSize rejects non-positive sizes", async () => {
    const { createCaller, overlay } = setup();
    await expect(createCaller({}).overlay.setSize({ width: 0, height: 10 })).rejects.toThrow();
    await expect(createCaller({}).overlay.setSize({ width: 10, height: -5 })).rejects.toThrow();
    await expect(createCaller({}).overlay.setSize({ width: 10.5, height: 5 })).rejects.toThrow();
    expect(overlay.setSize).not.toHaveBeenCalled();
  });

  it("setExpanded forwards the flag", async () => {
    const { createCaller, overlay } = setup();
    await createCaller({}).overlay.setExpanded({ expanded: true });
    await createCaller({}).overlay.setExpanded({ expanded: false });
    expect(overlay.setExpanded.mock.calls).toEqual([[true], [false]]);
  });

  it("onVisibility yields the current state then each change and stops when aborted", async () => {
    const { createCaller, visibilityEvents } = setup();
    const controller = new AbortController();
    const stream = await createCaller({}, { signal: controller.signal }).overlay.onVisibility();
    const iterator = stream[Symbol.asyncIterator]();
    expect(await iterator.next()).toEqual({ done: false, value: { visible: true, seq: 0 } });
    const first = iterator.next();
    visibilityEvents.emit("change", { visible: false, seq: 1 });
    expect(await first).toEqual({ done: false, value: { visible: false, seq: 1 } });
    const last = iterator.next();
    controller.abort();
    expect((await last).done).toBe(true);
    expect(visibilityEvents.listenerCount("change")).toBe(0);
  });

  it("settled passes the sequence through", async () => {
    const { createCaller, visibility } = setup();
    await createCaller({}).overlay.settled({ seq: 4 });
    expect(visibility.settled).toHaveBeenCalledWith(4);
  });

  it("settled rejects a negative sequence", async () => {
    const { createCaller, visibility } = setup();
    await expect(createCaller({}).overlay.settled({ seq: -1 })).rejects.toThrow();
    expect(visibility.settled).not.toHaveBeenCalled();
  });
});
