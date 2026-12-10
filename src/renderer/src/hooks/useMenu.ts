import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import type { AgentRow, MenuPickResult, MenuView } from "../../../shared/agents";
import { useTRPC } from "@/lib/trpc";

export type MenuControl = {
  view: MenuView;
  pick: (option: string, signature: string) => Promise<MenuPickResult>;
};

export function keepForAgent(
  key: string | null,
): (
  previous: MenuView | undefined,
  previousQuery: { queryKey: readonly unknown[] } | undefined,
) => MenuView | undefined {
  return (previous, previousQuery) => {
    const params = previousQuery?.queryKey[1];
    if (typeof params !== "object" || params === null || !("input" in params)) return undefined;
    const input = params.input;
    if (typeof input !== "object" || input === null || !("key" in input)) return undefined;
    return input.key === key ? previous : undefined;
  };
}

export function useMenu(agent: AgentRow | null, enabled: boolean): MenuControl {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const active =
    enabled &&
    agent !== null &&
    agent.terminal !== null &&
    agent.state !== "rate-limited" &&
    agent.menu;
  const query = useQuery(
    trpc.agents.menu.queryOptions(active ? { key: agent.key, at: agent.updatedAt } : skipToken, {
      placeholderData: keepForAgent(agent?.key ?? null),
    }),
  );
  const mutation = useMutation(trpc.agents.pickMenu.mutationOptions());
  const { mutateAsync } = mutation;
  const key = agent?.key ?? null;
  const pick = useCallback(
    async (option: string, signature: string): Promise<MenuPickResult> => {
      if (key === null) {
        return { ok: false, reason: "failed", message: "That agent is no longer in Orca" };
      }
      if (!active)
        return { ok: false, reason: "changed", message: "This menu is no longer available." };
      try {
        return await mutateAsync({ key, option, signature });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown error";
        return { ok: false, reason: "failed", message };
      } finally {
        await queryClient.invalidateQueries({ queryKey: trpc.agents.menu.pathKey() });
      }
    },
    [active, key, mutateAsync, queryClient, trpc],
  );
  let view: MenuView;
  if (!enabled) view = { status: "off" };
  else if (!active) view = { status: "none" };
  else if (query.error) view = { status: "error", message: query.error.message };
  else if (query.data) view = query.data;
  else view = { status: "loading" };
  return { view, pick };
}
