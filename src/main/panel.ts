import { createRequire } from "node:module";

type Addon = typeof import("@dorsal/panel");
type NonActivatingAddon = Pick<Addon, "makeNonActivating">;
type KeyAddon = Pick<Addon, "makeKey">;
type ResignAddon = Pick<Addon, "resignKey">;

export type PanelResult = { ok: true } | { ok: false; reason: string };

function loadAddon(): Addon {
  return createRequire(import.meta.url)("@dorsal/panel") as Addon;
}

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function applyNonActivating(
  handle: Buffer,
  load: () => NonActivatingAddon = loadAddon,
): PanelResult {
  try {
    if (load().makeNonActivating(handle)) return { ok: true };
    return { ok: false, reason: "makeNonActivating returned false" };
  } catch (error) {
    return { ok: false, reason: reasonOf(error) };
  }
}

export function makeKeyWindow(handle: Buffer, load: () => KeyAddon = loadAddon): PanelResult {
  try {
    if (load().makeKey(handle)) return { ok: true };
    return { ok: false, reason: "makeKey returned false" };
  } catch (error) {
    return { ok: false, reason: reasonOf(error) };
  }
}

export function resignKeyWindow(handle: Buffer, load: () => ResignAddon = loadAddon): PanelResult {
  try {
    if (load().resignKey(handle)) return { ok: true };
    return { ok: false, reason: "resignKey returned false" };
  } catch (error) {
    return { ok: false, reason: reasonOf(error) };
  }
}
