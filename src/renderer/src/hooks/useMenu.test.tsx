import { QueryClient, skipToken } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import { createTRPCClient } from "@trpc/client";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentRow, MenuView } from "../../../shared/agents";
import type { AppRouter } from "../../../main/ipc/router";
import { keepForAgent, useMenu } from "./useMenu";

const state = vi.hoisted(() => ({
  queryInput: undefined as unknown,
  queryOptions: undefined as unknown,
  query: { data: undefined, error: null } as { data?: unknown; error: { message: string } | null },
  mutateAsync: vi.fn(),
  invalidate: vi.fn(async () => undefined),
}));

vi.mock("@/lib/trpc", () => ({
  useTRPC: () => ({
    agents: {
      menu: {
        queryOptions: (input: unknown, options?: unknown) => {
          state.queryInput = input;
          state.queryOptions = options;
          return { input };
        },
        pathKey: () => ["agents", "menu"],
      },
      pickMenu: { mutationOptions: () => ({}) },
    },
  }),
}));

vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();
  return {
    ...actual,
    useQuery: () => state.query,
    useMutation: () => ({ mutateAsync: state.mutateAsync }),
    useQueryClient: () => ({ invalidateQueries: state.invalidate }),
  };
});

const AGENT: AgentRow = {
  key: "term_a",
  state: "working",
  failed: false,
  title: "Fix the tax",
  repo: "api",
  worktree: "checkout-fix",
  lastMessage: "",
  updatedAt: 42,
  terminal: "term_a",
  sessionId: "s-1",
  menu: true,
  agent: "claude",
};

const READY: MenuView = {
  status: "ready",
  menu: { question: "Which?", options: [{ key: "1", label: "A", detail: "a" }], signature: "sig" },
};

beforeEach(() => {
  state.queryInput = undefined;
  state.queryOptions = undefined;
  state.query = { data: undefined, error: null };
  state.mutateAsync = vi.fn();
  state.invalidate = vi.fn(async () => undefined);
});

afterEach(cleanup);

describe("useMenu", () => {
  it("is off and skips the query when disabled", () => {
    const { result } = renderHook(() => useMenu(AGENT, false));
    expect(state.queryInput).toBe(skipToken);
    expect(result.current.view).toEqual({ status: "off" });
  });

  it("is none for an agent not on a menu", () => {
    const { result } = renderHook(() => useMenu({ ...AGENT, menu: false }, true));
    expect(state.queryInput).toBe(skipToken);
    expect(result.current.view).toEqual({ status: "none" });
  });

  it("is none without an agent", () => {
    const { result } = renderHook(() => useMenu(null, true));
    expect(result.current.view).toEqual({ status: "none" });
  });

  it.each([
    { ...AGENT, state: "rate-limited" as const },
    { ...AGENT, terminal: null, openPane: { worktreeId: "wt", paneKey: "pane" } },
  ])("skips reads and picks when a menu cannot accept input", async (agent) => {
    state.query.data = READY;
    const { result } = renderHook(() => useMenu(agent, true));
    expect(result.current.view).toEqual({ status: "none" });
    expect(state.queryInput).toBe(skipToken);
    expect(await result.current.pick("1", "sig")).toMatchObject({ ok: false });
    expect(state.mutateAsync).not.toHaveBeenCalled();
  });

  it("passes key and updatedAt to the query", () => {
    renderHook(() => useMenu(AGENT, true));
    expect(state.queryInput).toEqual({ key: "term_a", at: 42 });
  });

  it("is loading until the query answers", () => {
    const { result } = renderHook(() => useMenu(AGENT, true));
    expect(result.current.view).toEqual({ status: "loading" });
  });

  it("maps a query error to error", () => {
    state.query = { error: { message: "Orca timed out" } };
    const { result } = renderHook(() => useMenu(AGENT, true));
    expect(result.current.view).toEqual({ status: "error", message: "Orca timed out" });
  });

  it("returns the query data", () => {
    state.query = { data: READY, error: null };
    const { result } = renderHook(() => useMenu(AGENT, true));
    expect(result.current.view).toBe(READY);
  });

  it("pick returns the mutation result", async () => {
    state.mutateAsync.mockResolvedValue({ ok: true });
    const { result } = renderHook(() => useMenu(AGENT, true));
    let picked: unknown;
    await act(async () => {
      picked = await result.current.pick("1", "sig");
    });
    expect(picked).toEqual({ ok: true });
    expect(state.mutateAsync).toHaveBeenCalledWith({
      key: "term_a",
      option: "1",
      signature: "sig",
    });
  });

  it("pick turns a thrown mutation into failed", async () => {
    state.mutateAsync.mockRejectedValue(new Error("boom"));
    const { result } = renderHook(() => useMenu(AGENT, true));
    let picked: unknown;
    await act(async () => {
      picked = await result.current.pick("1", "sig");
    });
    expect(picked).toEqual({ ok: false, reason: "failed", message: "boom" });
  });

  it("pick invalidates the menu query after it settles", async () => {
    state.mutateAsync.mockResolvedValue({ ok: true });
    const { result } = renderHook(() => useMenu(AGENT, true));
    await act(async () => {
      await result.current.pick("1", "sig");
    });
    expect(state.invalidate).toHaveBeenCalledWith({ queryKey: ["agents", "menu"] });
  });

  it("pick without an agent fails without calling the mutation", async () => {
    const { result } = renderHook(() => useMenu(null, true));
    let picked: unknown;
    await act(async () => {
      picked = await result.current.pick("1", "sig");
    });
    expect(picked).toMatchObject({ ok: false, reason: "failed" });
    expect(state.mutateAsync).not.toHaveBeenCalled();
  });
});

describe("keepForAgent", () => {
  const realKey = createTRPCOptionsProxy<AppRouter>({
    client: createTRPCClient<AppRouter>({ links: [] }),
    queryClient: new QueryClient(),
  }).agents.menu.queryOptions({ key: "term_a", at: 41 }).queryKey;

  const previousQuery = (key: string) => ({
    queryKey: [["agents", "menu"], { input: { key, at: 41 }, type: "query" }],
  });

  it("keeps the last menu while the same agent refetches", () => {
    expect(keepForAgent("term_a")(READY, previousQuery("term_a"))).toBe(READY);
  });

  it("drops the last menu when the agent changes", () => {
    expect(keepForAgent("term_a")(READY, previousQuery("term_b"))).toBeUndefined();
  });

  it("keeps the last menu for the key tRPC builds", () => {
    expect(keepForAgent("term_a")(READY, { queryKey: realKey })).toBe(READY);
  });

  it("drops the last menu for another agent's real key", () => {
    expect(keepForAgent("term_b")(READY, { queryKey: realKey })).toBeUndefined();
  });

  it("has no placeholder without a previous query", () => {
    expect(keepForAgent("term_a")(READY, undefined)).toBeUndefined();
  });

  it("passes the placeholder to the menu query", () => {
    renderHook(() => useMenu(AGENT, true));
    expect(state.queryOptions).toEqual({ placeholderData: expect.any(Function) });
  });
});
