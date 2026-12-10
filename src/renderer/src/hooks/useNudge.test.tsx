import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createTRPCClient, TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable, type Observer } from "@trpc/server/observable";
import { afterEach, describe, expect, it } from "vitest";
import type { AgentRow, AgentsView, GroupChange } from "../../../shared/agents";
import type { AppRouter } from "../../../main/ipc/router";
import { TRPCProvider } from "@/lib/trpc";
import { useNudge } from "./useNudge";

afterEach(cleanup);

type Envelope = { result: { type: "started" } | { type: "data"; data: unknown } };

function testLink() {
  const subscribers: Array<Observer<Envelope, TRPCClientError<AppRouter>>> = [];
  const link: TRPCLink<AppRouter> =
    () =>
    ({ op }) =>
      observable<Envelope, TRPCClientError<AppRouter>>((observer) => {
        if (op.path === "agents.onGroupChange") subscribers.push(observer);
        observer.next({ result: { type: "started" } });
      });
  return {
    link,
    subscriptions: () => subscribers.length,
    push: (changes: GroupChange[]) => {
      for (const observer of subscribers) {
        observer.next({ result: { type: "data", data: changes } });
      }
    },
  };
}

function row(key: string, state: AgentRow["state"], updatedAt: number): AgentRow {
  return {
    key,
    state,
    failed: false,
    title: key,
    repo: "api",
    worktree: "main",
    lastMessage: "Which migration should I keep?",
    updatedAt,
    terminal: `term_${key}`,
    sessionId: null,
    menu: false,
    agent: "claude",
  };
}

function change(key: string, updatedAt: number, to: GroupChange["to"]): GroupChange {
  return {
    key,
    title: key,
    lastMessage: "Which migration should I keep?",
    updatedAt,
    from: "working",
    to,
  };
}

function Probe({ view }: { view: AgentsView }) {
  const { agent, id, dismiss } = useNudge(view);
  return (
    <>
      <output>{JSON.stringify({ key: agent?.key ?? null, id })}</output>
      <button onClick={dismiss}>dismiss</button>
    </>
  );
}

function mount(view: AgentsView) {
  const { link, push, subscriptions } = testLink();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const trpcClient = createTRPCClient<AppRouter>({ links: [link] });
  render(
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        <Probe view={view} />
      </TRPCProvider>
    </QueryClientProvider>,
  );
  return { push, subscriptions };
}

const shown = () =>
  JSON.parse(screen.getByRole("status").textContent ?? "null") as {
    key: string | null;
    id: string | null;
  };

const NONE = { key: null, id: null };

const asking: AgentsView = {
  status: "ready",
  agents: [row("q", "needs-you", 1000), row("w", "working", 900)],
  at: 5000,
};

describe("useNudge", () => {
  it("nudges the agent that moved into needs-you", async () => {
    const { push, subscriptions } = mount(asking);
    expect(shown()).toEqual(NONE);
    await waitFor(() => expect(subscriptions()).toBe(1));
    act(() => push([change("q", 1000, "needs-you")]));
    await waitFor(() => expect(shown()).toEqual({ key: "q", id: "q:1000" }));
  });

  it("dismiss clears the nudge", async () => {
    const { push, subscriptions } = mount(asking);
    await waitFor(() => expect(subscriptions()).toBe(1));
    act(() => push([change("q", 1000, "needs-you")]));
    await waitFor(() => expect(shown()).toEqual({ key: "q", id: "q:1000" }));
    fireEvent.click(screen.getByRole("button", { name: "dismiss" }));
    await waitFor(() => expect(shown()).toEqual(NONE));
  });

  it("keeps the nudge when a batch has no move into needs-you", async () => {
    const { push, subscriptions } = mount(asking);
    await waitFor(() => expect(subscriptions()).toBe(1));
    act(() => push([change("q", 1000, "needs-you")]));
    await waitFor(() => expect(shown()).toEqual({ key: "q", id: "q:1000" }));
    act(() => push([change("w", 900, "done")]));
    await act(async () => undefined);
    expect(shown()).toEqual({ key: "q", id: "q:1000" });
  });

  it("returns no nudge when the agent left needs-you", async () => {
    const left: AgentsView = {
      status: "ready",
      agents: [row("q", "working", 1100)],
      at: 6000,
    };
    const { push, subscriptions } = mount(left);
    await waitFor(() => expect(subscriptions()).toBe(1));
    act(() => push([change("q", 1000, "needs-you")]));
    await act(async () => undefined);
    expect(shown()).toEqual(NONE);
  });
});
