import { createRequire } from "node:module";
import type { NativeScreen } from "@dorsal/panel";

type Addon = typeof import("@dorsal/panel");

export type ScreenProbe = { screens(): NativeScreen[] };

function loadAddon(): Addon {
  return createRequire(import.meta.url)("@dorsal/panel") as Addon;
}

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createScreenProbe(
  load: () => Pick<Addon, "screens"> = loadAddon,
  log: (message: string) => void = (message) => console.error(message),
): ScreenProbe {
  let logged = false;

  function read<T>(pick: (addon: Pick<Addon, "screens">) => T[]): T[] {
    try {
      return pick(load());
    } catch (error) {
      if (!logged) {
        logged = true;
        log(`screen geometry unavailable: ${reasonOf(error)}`);
      }
      return [];
    }
  }

  return {
    screens: () => read((addon) => addon.screens()),
  };
}
