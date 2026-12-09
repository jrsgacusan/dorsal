import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSubscription } from "@trpc/tanstack-react-query";
import type { AgentsView } from "../../../shared/agents";
import { useTRPC } from "@/lib/trpc";

const LOADING: AgentsView = { status: "loading" };

export function useAgentsView(): AgentsView {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const snapshot = useQuery(trpc.agents.snapshot.queryOptions());
  useSubscription(
    trpc.agents.onChange.subscriptionOptions(undefined, {
      onData: (view) => {
        queryClient.setQueryData(trpc.agents.snapshot.queryKey(), view);
      },
    }),
  );
  return snapshot.data ?? LOADING;
}
