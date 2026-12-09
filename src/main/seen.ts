import type { StoreLike } from "./settings";
import type { SeenCheck } from "./agents/groups";

export type SeenRecord = { since: number | null; turns: Record<string, number | null> };

export function createSeenStore(store: StoreLike, now: () => number) {
  const initial = store.get("seen");
  if (initial.since === null) store.set("seen", { ...initial, since: now() });

  const isSeen: SeenCheck = (key, updatedAt) => {
    const record = store.get("seen");
    if (updatedAt !== null && record.since !== null && updatedAt <= record.since) return true;
    return Object.hasOwn(record.turns, key) && record.turns[key] === updatedAt;
  };

  function mark(key: string, updatedAt: number | null, keep: readonly string[]): void {
    const record = store.get("seen");
    const turns: Record<string, number | null> = {};
    for (const kept of keep) {
      if (Object.hasOwn(record.turns, kept)) turns[kept] = record.turns[kept] ?? null;
    }
    turns[key] = updatedAt;
    store.set("seen", { since: record.since, turns });
  }

  return { isSeen, mark };
}

export type SeenStore = ReturnType<typeof createSeenStore>;
