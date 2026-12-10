import { useSubscription } from "@trpc/tanstack-react-query";
import { useLayoutEffect, useState } from "react";
import {
  DEFAULT_APPEARANCE,
  resolveGlass,
  resolvePalette,
  resolveVariant,
  themeTokens,
} from "../../../shared/theme";
import type { AppearanceState, Palette } from "../../../shared/theme";
import { useTRPC } from "@/lib/trpc";

const FALLBACK: AppearanceState = {
  appearance: DEFAULT_APPEARANCE,
  system: { dark: true, accent: null, reduceTransparency: false },
};

export function useTheme(draft: Palette | null): AppearanceState | null {
  const trpc = useTRPC();
  const [state, setState] = useState<AppearanceState | null>(null);
  useSubscription(
    trpc.appearance.onChange.subscriptionOptions(undefined, {
      onData: setState,
      onError: (error) => {
        console.error("appearance subscription", error);
        setState((current) => current ?? FALLBACK);
      },
    }),
  );
  useLayoutEffect(() => {
    if (!state) return;
    const root = document.documentElement.style;
    const palette = draft ?? resolvePalette(state.appearance, state.system);
    const glass = draft ? null : resolveGlass(state.appearance, state.system);
    for (const [name, value] of Object.entries(themeTokens(palette, glass))) {
      root.setProperty(name, value);
    }
    root.colorScheme = resolveVariant(state.appearance.mode, state.system);
  }, [state, draft]);
  return state;
}
