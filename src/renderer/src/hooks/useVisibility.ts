import { useState } from "react";
import { useSubscription } from "@trpc/tanstack-react-query";
import { INITIAL_VISIBILITY, type VisibilityState } from "../../../shared/visibility";
import { useTRPC } from "@/lib/trpc";

export type Visibility = VisibilityState;

export function useVisibility(): Visibility {
  const trpc = useTRPC();
  const [visibility, setVisibility] = useState<Visibility>(INITIAL_VISIBILITY);
  useSubscription(
    trpc.overlay.onVisibility.subscriptionOptions(undefined, {
      onData: (next) => setVisibility(next),
      onError: (error) => {
        console.error("visibility subscription", error);
        setVisibility((current) => ({ visible: true, seq: current.seq }));
      },
    }),
  );
  return visibility;
}
