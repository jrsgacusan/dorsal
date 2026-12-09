import { skipToken } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatView } from "../../../shared/agents";
import { useConversation } from "./useConversation";

type Options = {
  onData: (view: ChatView) => void;
  onError: (error: { message: string }) => void;
};

const captured = vi.hoisted(() => ({
  input: undefined as unknown,
  options: undefined as unknown,
}));

vi.mock("@/lib/trpc", () => ({
  useTRPC: () => ({
    agents: {
      conversation: {
        subscriptionOptions: (input: unknown, options: unknown) => {
          captured.input = input;
          captured.options = options;
          return { input, options };
        },
      },
    },
  }),
}));

vi.mock("@trpc/tanstack-react-query", () => ({
  useSubscription: () => undefined,
}));

function options(): Options {
  return captured.options as Options;
}

const READY: ChatView = {
  status: "ready",
  turns: [{ role: "agent", text: "hello" }],
  limited: false,
  at: 1,
};

beforeEach(() => {
  captured.input = undefined;
  captured.options = undefined;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("useConversation", () => {
  it("stays loading and skips the subscription without a session", () => {
    const { result } = renderHook(() => useConversation(null));
    expect(captured.input).toBe(skipToken);
    expect(result.current).toEqual({ status: "loading" });
  });

  it("returns the latest view for the current session", () => {
    const { result } = renderHook(() => useConversation("a"));
    expect(captured.input).toEqual({ sessionId: "a" });
    act(() => options().onData(READY));
    expect(result.current).toEqual(READY);
    const next: ChatView = { ...READY, at: 2 };
    act(() => options().onData(next));
    expect(result.current).toEqual(next);
  });

  it("does not show another session's view", () => {
    const { result, rerender } = renderHook(({ id }) => useConversation(id), {
      initialProps: { id: "a" as string | null },
    });
    act(() => options().onData(READY));
    expect(result.current).toEqual(READY);
    rerender({ id: "b" });
    expect(result.current).toEqual({ status: "loading" });
  });

  it("turns a subscription error into an error view", () => {
    const { result } = renderHook(() => useConversation("a"));
    act(() => options().onError({ message: "boom" }));
    expect(result.current).toEqual({ status: "error", message: "boom" });
  });
});
