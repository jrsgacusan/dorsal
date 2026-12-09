import { useSubscription } from "@trpc/tanstack-react-query";
import { useState } from "react";
import type { Layout } from "../../../shared/layout";
import { useTRPC } from "@/lib/trpc";

const INITIAL: Layout = { anchor: "menu-bar", shape: "tab", maxHeight: 600, notch: null };

export function useLayout(): Layout {
  const trpc = useTRPC();
  const [layout, setLayout] = useState(INITIAL);
  useSubscription(
    trpc.overlay.layout.subscriptionOptions(undefined, {
      onData: setLayout,
      onError: (error) => {
        console.error("layout subscription", error);
      },
    }),
  );
  return layout;
}
