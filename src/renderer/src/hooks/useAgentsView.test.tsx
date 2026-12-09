import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { createTRPCClient, TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable, type Observer } from "@trpc/server/observable";
import { afterEach, describe, expect, it } from "vitest";
import type { AgentsView } from "../../../shared/agents";
import type { AppRouter } from "../../../main/ipc/router";
import { TRPCProvider } from "@/lib/trpc";
import { useAgentsView } from "./useAgentsView";

afterEach(cleanup);

type Envelope = { result: { type: "started" } | { type: "data"; data: unknown } };

function testLink(options: { snapshot: () => AgentsView | Error }) {
  const subscribers: Array<Observer<Envelope, TRPCClientError<AppRouter>>> = [];
  const link: TRPCLink<AppRouter> =
    () =>
    ({ op }) =>
      observable<Envelope, TRPCClientError<AppRouter>>((observer) => {
        if (op.path === "agents.snapshot") {
          const reply = options.snapshot();
          if (reply instanceof Error) {
            observer.error(TRPCClientError.from(reply));
            return;
          }
          observer.next({ result: { type: "data", data: reply } });
          observer.complete();
          return;
        }
        subscribers.push(observer);
        observer.next({ result: { type: "started" } });
      });
  return {
    link,
    subscriptions: () => subscribers.length,
    push: (view: AgentsView) => {
      for (const observer of subscribers) {
        observer.next({ result: { type: "data", data: view } });
      }
    },
  };
}

function Probe() {
  const view = useAgentsView();
  return <output>{JSON.stringify(view)}</output>;
}

function mount(link: TRPCLink<AppRouter>) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const trpcClient = createTRPCClient<AppRouter>({ links: [link] });
  render(
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        <Probe />
      </TRPCProvider>
    </QueryClientProvider>,
  );
}

const shown = () => JSON.parse(screen.getByRole("status").textContent ?? "null") as AgentsView;

describe("useAgentsView", () => {
  it("returns loading, then the snapshot, then the pushed view", async () => {
    const first: AgentsView = { status: "ready", agents: [], at: 1 };
    const later: AgentsView = { status: "orca-not-running", message: "Orca isn't running" };
    const { link, push, subscriptions } = testLink({ snapshot: () => first });
    mount(link);
    expect(shown()).toEqual({ status: "loading" });
    await waitFor(() => expect(shown()).toEqual(first));
    await waitFor(() => expect(subscriptions()).toBe(1));
    act(() => push(later));
    await waitFor(() => expect(shown()).toEqual(later));
  });

  it("returns an error view when the snapshot fails", async () => {
    const { link } = testLink({ snapshot: () => new Error("boom") });
    mount(link);
    await waitFor(() =>
      expect(shown()).toEqual({
        status: "error",
        message: "Dorsal lost its connection to its main process",
      }),
    );
  });
});
