import type { StoreLike } from "./settings";

export type RenameEntry = { title: string; at: number };
export type RenameRecord = Record<string, RenameEntry>;

export function createRenameStore(store: StoreLike, now: () => number) {
  function all(): RenameRecord {
    return store.get("renames");
  }

  function set(key: string, title: string, keep: readonly string[]): void {
    const current = all();
    const next: RenameRecord = {};
    for (const kept of keep) {
      const entry = current[kept];
      if (entry && kept !== key) next[kept] = entry;
    }
    if (title !== "") next[key] = { title, at: now() };
    store.set("renames", next);
  }

  function drop(keys: readonly string[]): void {
    if (keys.length === 0) return;
    const next: RenameRecord = { ...all() };
    for (const key of keys) delete next[key];
    store.set("renames", next);
  }

  return { all, set, drop };
}

export type RenameStore = ReturnType<typeof createRenameStore>;
