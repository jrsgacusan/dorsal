import { createRequire } from "node:module";

type PanelAddon = Pick<typeof import("@dorsal/panel"), "makeNonActivating">;

export type PanelResult = { ok: true } | { ok: false; reason: string };

function loadAddon(): PanelAddon {
  return createRequire(import.meta.url)("@dorsal/panel") as PanelAddon;
}

export function applyNonActivating(
  handle: Buffer,
  load: () => PanelAddon = loadAddon,
): PanelResult {
  try {
    if (load().makeNonActivating(handle)) return { ok: true };
    return { ok: false, reason: "makeNonActivating returned false" };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
}
