import { QueryClientProvider, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSubscription } from "@trpc/tanstack-react-query";
import { useCallback, useEffect, useState } from "react";
import type { Placement } from "../../shared/layout";
import { Overlay } from "@/components/Overlay";
import { useAgentsView } from "@/hooks/useAgentsView";
import { useLayout } from "@/hooks/useLayout";
import { createClient, createQueryClient, TRPCProvider, useTRPC } from "@/lib/trpc";

const NO_PLACEMENT: Placement = { anchor: "menu-bar", displayId: null, displayLabel: null };

function Connected() {
  const trpc = useTRPC();
  const view = useAgentsView();
  const layout = useLayout();
  const size = useMutation(trpc.overlay.setSize.mutationOptions());
  const expanded = useMutation(trpc.overlay.setExpanded.mutationOptions());
  const queryClient = useQueryClient();
  const displays = useQuery(trpc.displays.list.queryOptions());
  const placement = useQuery(trpc.settings.placement.queryOptions());
  const setPlacement = useMutation(
    trpc.settings.setPlacement.mutationOptions({
      onSuccess: () =>
        Promise.all([
          queryClient.invalidateQueries({ queryKey: trpc.displays.list.queryKey() }),
          queryClient.invalidateQueries({ queryKey: trpc.settings.placement.queryKey() }),
        ]),
    }),
  );
  const [settingsRequest, setSettingsRequest] = useState(0);
  useSubscription(
    trpc.overlay.commands.subscriptionOptions(undefined, {
      onData: (command) => {
        if (command === "open-settings") setSettingsRequest((count) => count + 1);
      },
      onError: (error) => {
        console.error("commands subscription", error);
      },
    }),
  );
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: trpc.displays.list.queryKey() });
    void queryClient.invalidateQueries({ queryKey: trpc.settings.placement.queryKey() });
  }, [layout, queryClient, trpc]);
  const { mutate: mutateSize } = size;
  const { mutate: mutateExpanded } = expanded;
  const setSize = useCallback(
    (next: { width: number; height: number }) => mutateSize(next),
    [mutateSize],
  );
  const setExpanded = useCallback(
    (next: boolean) => mutateExpanded({ expanded: next }),
    [mutateExpanded],
  );
  return (
    <Overlay
      view={view}
      layout={layout}
      displays={displays.data ?? []}
      placement={placement.data ?? NO_PLACEMENT}
      settingsRequest={settingsRequest}
      onPlacementChange={(next) => setPlacement.mutate(next)}
      setSize={setSize}
      setExpanded={setExpanded}
    />
  );
}

export function App() {
  const [queryClient] = useState(createQueryClient);
  const [trpcClient] = useState(createClient);
  return (
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        <Connected />
      </TRPCProvider>
    </QueryClientProvider>
  );
}
