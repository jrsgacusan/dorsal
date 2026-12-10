import type { DiffLine } from "../../shared/agents";

export type RawItem =
  | { kind: "user" | "agent" | "thinking"; text: string; at: number | null }
  | { kind: "call"; id: string; name: string; input: unknown; at: number | null }
  | {
      kind: "result";
      id: string;
      output: string;
      error: boolean;
      file: string | null;
      diff: DiffLine[] | null;
      at: number | null;
    };

export function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function str(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function time(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseLine(line: string): Record<string, unknown> | null {
  try {
    return record(JSON.parse(line));
  } catch {
    return null;
  }
}

const SYSTEM_REMINDER = /<system-reminder>[\s\S]*?<\/system-reminder>/g;
const COMMAND_TAG = /<(command-message|command-name|command-args)>([\s\S]*?)<\/\1>/g;
const HIDDEN_USER =
  /^\s*(<local-command-|<environment_context>|<user_instructions>|<turn_aborted>|<skill>|<task-notification>|# AGENTS\.md|Caveat: |\[Request interrupted)/;

export function userText(text: string): string | null {
  const cleaned = text.replace(SYSTEM_REMINDER, "").trim();
  if (!cleaned || HIDDEN_USER.test(cleaned)) return null;
  const parts = new Map<string, string>();
  const rest = cleaned.replace(COMMAND_TAG, (_match, tag: string, value: string) => {
    parts.set(tag, value.trim());
    return "";
  });
  const name = parts.get("command-name");
  if (!name || rest.trim()) return cleaned;
  const args = parts.get("command-args");
  return args ? `${name} ${args}` : name;
}

export function patchDiff(patch: string): { file: string | null; diff: DiffLine[] } {
  const diff: DiffLine[] = [];
  let file: string | null = null;
  for (const line of patch.split("\n")) {
    const header = /^\*\*\* (?:Update|Add|Delete) File: (.+)$/.exec(line);
    if (header) {
      file ??= header[1] ?? null;
      if (diff.length > 0) diff.push({ kind: "gap", text: header[1] ?? "", line: null });
      continue;
    }
    if (line.startsWith("***")) continue;
    if (line.startsWith("@@")) {
      if (diff.length > 0) diff.push({ kind: "gap", text: "", line: null });
      continue;
    }
    if (line.startsWith("+")) diff.push({ kind: "add", text: line.slice(1), line: null });
    else if (line.startsWith("-")) diff.push({ kind: "del", text: line.slice(1), line: null });
    else if (line.startsWith(" ")) diff.push({ kind: "ctx", text: line.slice(1), line: null });
  }
  return { file, diff };
}
