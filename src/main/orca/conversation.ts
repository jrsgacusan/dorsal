import type { ChatTurn } from "../../shared/agents";
import type { AgentReadResult } from "./schema";

const ROLES = { user: "user", assistant: "agent" } as const;

export function toChatTurns(result: AgentReadResult): ChatTurn[] {
  const turns: ChatTurn[] = [];
  for (const entry of result.entries) {
    if (entry.kind && entry.kind !== "message") continue;
    const role = entry.role === "user" || entry.role === "assistant" ? ROLES[entry.role] : null;
    const text = entry.text;
    if (!role || !text || !text.trim()) continue;
    turns.push({ role, text });
  }
  return turns;
}
