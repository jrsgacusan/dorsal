import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SKIM } from "../../../shared/theme";
import { useSkim } from "./useSkim";

type Input = {
  stage: Parameters<typeof useSkim>[0];
  preferences: typeof DEFAULT_SKIM;
  reduced: boolean;
};
const initial: Input = {
  stage: {
    surface: "pill",
    mood: "idle",
    loading: false,
    visible: true,
    placement: "tab",
    nudgeId: null,
  },
  preferences: DEFAULT_SKIM,
  reduced: false,
};
const mount = (input = initial) =>
  renderHook(({ stage, preferences, reduced }: Input) => useSkim(stage, preferences, reduced), {
    initialProps: input,
  });
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
describe("Skim playback", () => {
  it("surfaces on first launch, rests after 600 ms, and skips remounts", () => {
    const hook = mount();
    expect(hook.result.current.cue?.gesture).toBe("launch");
    act(() => {
      vi.advanceTimersByTime(601);
    });
    expect(hook.result.current.cue).toBeNull();
    hook.unmount();
    expect(mount().result.current.cue).toBeNull();
  });
  it("plays semantic changes once, ignores matching polls and cancels immediately on reduce", () => {
    const hook = mount();
    const busy: Input = { ...initial, stage: { ...initial.stage, mood: "busy" } };
    hook.rerender(busy);
    const cue = hook.result.current.cue;
    expect(cue?.gesture).toBe("start");
    hook.rerender({ ...busy, stage: { ...busy.stage } });
    expect(hook.result.current.cue).toBe(cue);
    hook.rerender({ ...busy, reduced: true });
    expect(hook.result.current.cue).toBeNull();
    hook.rerender(busy);
    expect(hook.result.current.cue).toBeNull();
    hook.rerender({ ...initial, stage: { ...initial.stage, mood: "error" } });
    expect(hook.result.current.cue?.gesture).toBe("flinch");
    hook.rerender({ ...initial, stage: { ...initial.stage, mood: "done" } });
    expect(hook.result.current.cue?.gesture).toBe("nod");
  });
  it("never replays a question after a hide, still-mode change or return to the same notification", () => {
    const hook = mount();
    const question: Input = {
      ...initial,
      stage: { ...initial.stage, surface: "nudge", mood: "needs-you", nudgeId: "agent:1" },
    };
    hook.rerender(question);
    expect(hook.result.current.cue?.gesture).toBe("breach");
    hook.rerender({ ...question, stage: { ...question.stage, visible: false } });
    expect(hook.result.current.cue).toBeNull();
    hook.rerender(question);
    expect(hook.result.current.cue).toBeNull();
    hook.rerender(initial);
    hook.rerender(question);
    expect(hook.result.current.cue).toBeNull();
    const other = { ...question, stage: { ...question.stage, nudgeId: "agent:2" } };
    hook.rerender({ ...other, preferences: { ...DEFAULT_SKIM, still: true } });
    hook.rerender(other);
    expect(hook.result.current.cue).toBeNull();
  });
  it("does not replay the same question when the overlay renderer remounts", () => {
    const question: Input = {
      ...initial,
      stage: { ...initial.stage, nudgeId: "agent:1", mood: "needs-you" },
    };
    const open: Input = { ...question, stage: { ...question.stage, surface: "nudge" } };
    const first = mount(question);
    first.rerender(open);
    expect(first.result.current.cue?.gesture).toBe("breach");
    first.unmount();
    const next = mount(question);
    next.rerender(open);
    expect(next.result.current.cue).toBeNull();
  });
  it("salutes on deliberate entry and sleeps on an empty transition", () => {
    const hook = mount();
    act(() => {
      vi.advanceTimersByTime(610);
    });
    act(() => hook.result.current.greet());
    expect(hook.result.current.cue?.gesture).toBe("salute");
    hook.rerender({ ...initial, stage: { ...initial.stage, surface: "header" } });
    expect(hook.result.current.cue?.surface).toBe("header");
    hook.rerender({ ...initial, stage: { ...initial.stage, surface: "empty", mood: "sleeping" } });
    expect(hook.result.current.cue?.gesture).toBe("sleep");
  });
});
