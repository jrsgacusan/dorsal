import type { AgentRow, GroupChange } from "../../shared/agents";

export type SeenCheck = (key: string, updatedAt: number | null) => boolean;

export function endsWithQuestion(message: string): boolean {
  return message.trimEnd().endsWith("?");
}

export function classifyRows(rows: AgentRow[], isSeen: SeenCheck): AgentRow[] {
  return rows.map((row) => {
    if (row.state !== "done") return row;
    if (row.rateLimit) return { ...row, state: "rate-limited" };
    if (row.failed) return row;
    if (endsWithQuestion(row.lastMessage)) return { ...row, state: "needs-you" };
    if (!isSeen(row.key, row.updatedAt)) return { ...row, state: "your-turn" };
    return row;
  });
}

export function diffGroups(previous: AgentRow[], next: AgentRow[]): GroupChange[] {
  const before = new Map(previous.map((row) => [row.key, row]));
  const after = new Set(next.map((row) => row.key));
  const changes: GroupChange[] = [];
  for (const row of next) {
    const old = before.get(row.key);
    if (old?.state === row.state) continue;
    changes.push({
      key: row.key,
      title: row.title,
      lastMessage: row.lastMessage,
      updatedAt: row.updatedAt,
      from: old?.state ?? null,
      to: row.state,
    });
  }
  for (const row of previous) {
    if (after.has(row.key)) continue;
    changes.push({
      key: row.key,
      title: row.title,
      lastMessage: row.lastMessage,
      updatedAt: row.updatedAt,
      from: row.state,
      to: null,
    });
  }
  return changes;
}
