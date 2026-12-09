import { useState } from "react";
import { useSubscription } from "@trpc/tanstack-react-query";
import { useTRPC } from "@/lib/trpc";

export type Visibility = { visible: boolean; seq: number };

export function useVisibility(): Visibility {
  const trpc = useTRPC();
  const [visibility, setVisibility] = useState<Visibility>({ visible: true, seq: 0 });
  useSubscription(
    trpc.overlay.onVisibility.subscriptionOptions(undefined, {
      onData: (next) => setVisibility(next),
      onError: (error) => {
        console.error("visibility subscription", error);
      },
    }),
  );
  return visibility;
}
