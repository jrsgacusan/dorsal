import { QueryClientProvider, useMutation } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { Overlay } from "@/components/Overlay";
import { useAgentsView } from "@/hooks/useAgentsView";
import { createClient, createQueryClient, TRPCProvider, useTRPC } from "@/lib/trpc";

function Connected() {
  const trpc = useTRPC();
  const view = useAgentsView();
  const size = useMutation(trpc.overlay.setSize.mutationOptions());
  const expanded = useMutation(trpc.overlay.setExpanded.mutationOptions());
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
  return <Overlay view={view} setSize={setSize} setExpanded={setExpanded} />;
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
