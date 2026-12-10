import { useSubscription } from "@trpc/tanstack-react-query";
import { useLayoutEffect, useState } from "react";
import { resolvePalette, resolveVariant, themeTokens } from "../../../shared/theme";
import type { AppearanceState, Palette } from "../../../shared/theme";
import { useTRPC } from "@/lib/trpc";

export function useTheme(draft: Palette | null): AppearanceState | null {
  const trpc = useTRPC();
  const [state, setState] = useState<AppearanceState | null>(null);
  useSubscription(
    trpc.appearance.onChange.subscriptionOptions(undefined, {
      onData: setState,
      onError: (error) => {
        console.error("appearance subscription", error);
      },
    }),
  );
  useLayoutEffect(() => {
    if (!state) return;
    const root = document.documentElement.style;
    const palette = draft ?? resolvePalette(state.appearance, state.system);
    for (const [name, value] of Object.entries(themeTokens(palette))) {
      root.setProperty(name, value);
    }
    root.colorScheme = resolveVariant(state.appearance.mode, state.system);
  }, [state, draft]);
  return state;
}
