import { QueryClientProvider, useMutation } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { Overlay } from "@/components/Overlay";
import { useAgentsView } from "@/hooks/useAgentsView";
import { useVisibility } from "@/hooks/useVisibility";
import { createClient, createQueryClient, TRPCProvider, useTRPC } from "@/lib/trpc";

function Connected() {
  const trpc = useTRPC();
  const view = useAgentsView();
  const visibility = useVisibility();
  const size = useMutation(
    trpc.overlay.setSize.mutationOptions({
      onError: (error) => {
        console.error("overlay size failed", error);
      },
    }),
  );
  const expanded = useMutation(
    trpc.overlay.setExpanded.mutationOptions({
      onError: (error) => {
        console.error("overlay expanded failed", error);
      },
    }),
  );
  const settled = useMutation(
    trpc.overlay.settled.mutationOptions({
      onError: (error) => {
        console.error("overlay settled failed", error);
      },
    }),
  );
  const { mutate: mutateSettled } = settled;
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
  const onSettled = useCallback((seq: number) => mutateSettled({ seq }), [mutateSettled]);
  return (
    <Overlay
      view={view}
      setSize={setSize}
      setExpanded={setExpanded}
      visibility={visibility}
      onSettled={onSettled}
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
