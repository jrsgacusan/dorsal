import { on } from "node:events";
import type { EventEmitter } from "node:events";
import { initTRPC } from "@trpc/server";
import { z } from "zod";
import type { AgentsView } from "../../shared/agents";
import type { Poller } from "../agents/poller";
import type { VisibilityState } from "../../shared/visibility";

export type RouterDeps = {
  poller: Pick<Poller, "current" | "events">;
  overlay: {
    setSize(size: { width: number; height: number }): void;
    setExpanded(expanded: boolean): void;
  };
  visibility: {
    state(): VisibilityState;
    settled(seq: number): void;
    events: EventEmitter;
  };
};

const t = initTRPC.create();

const VIEW_STATUSES: readonly string[] = ["loading", "ready", "orca-not-running", "error"];

function isAgentsView(value: unknown): value is AgentsView {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    typeof value.status === "string" &&
    VIEW_STATUSES.includes(value.status)
  );
}

const sizeInput = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});

const expandedInput = z.object({ expanded: z.boolean() });

const settledInput = z.object({ seq: z.number().int().nonnegative() });

function isVisibilityState(value: unknown): value is VisibilityState {
  return (
    typeof value === "object" &&
    value !== null &&
    "visible" in value &&
    typeof value.visible === "boolean" &&
    "seq" in value &&
    typeof value.seq === "number"
  );
}

export function createAppRouter(deps: RouterDeps) {
  return t.router({
    agents: t.router({
      snapshot: t.procedure.query((): AgentsView => deps.poller.current()),
      onChange: t.procedure.subscription(async function* ({ signal }) {
        const changes = on(deps.poller.events, "change", { signal });
        try {
          yield deps.poller.current();
          for await (const [view] of changes) {
            if (isAgentsView(view)) yield view;
          }
        } catch (error) {
          if (!signal?.aborted) throw error;
        }
      }),
    }),
    overlay: t.router({
      setSize: t.procedure.input(sizeInput).mutation(({ input }) => {
        deps.overlay.setSize(input);
      }),
      setExpanded: t.procedure.input(expandedInput).mutation(({ input }) => {
        deps.overlay.setExpanded(input.expanded);
      }),
      onVisibility: t.procedure.subscription(async function* ({ signal }) {
        const changes = on(deps.visibility.events, "change", { signal });
        try {
          yield deps.visibility.state();
          for await (const [state] of changes) {
            if (isVisibilityState(state)) yield state;
          }
        } catch (error) {
          if (!signal?.aborted) throw error;
        }
      }),
      settled: t.procedure.input(settledInput).mutation(({ input }) => {
        deps.visibility.settled(input.seq);
      }),
    }),
  });
}

export type AppRouter = ReturnType<typeof createAppRouter>;
