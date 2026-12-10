import type { ChatTurn } from "../../shared/agents";
import type { AgentReadResult } from "./schema";

const ROLES = { user: "user", assistant: "agent" } as const;

const COMMAND_TAG = /<(command-message|command-name|command-args)>([\s\S]*?)<\/\1>/g;

function typedCommand(text: string): string {
  const parts = new Map<string, string>();
  const rest = text.replace(COMMAND_TAG, (_match, tag: string, value: string) => {
    parts.set(tag, value.trim());
    return "";
  });
  const name = parts.get("command-name");
  if (!name || rest.trim()) return text;
  const args = parts.get("command-args");
  return args ? `${name} ${args}` : name;
}

export function toChatTurns(result: AgentReadResult): ChatTurn[] {
  const turns: ChatTurn[] = [];
  for (const entry of result.entries) {
    if (entry.kind && entry.kind !== "message") continue;
    const role = entry.role === "user" || entry.role === "assistant" ? ROLES[entry.role] : null;
    const text = entry.text;
    if (!role || !text || !text.trim()) continue;
    turns.push({ role, text: role === "user" ? typedCommand(text) : text });
  }
  return turns;
}
