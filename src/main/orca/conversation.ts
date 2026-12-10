import type { ChatEntry, ChatStep, ChatTurn } from "../../shared/agents";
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

const TOOL_TITLES = new Map<string, string>([
  ["Bash", "Ran a command"],
  ["exec_command", "Ran a command"],
  ["shell", "Ran a command"],
  ["exec", "Ran a script"],
  ["Read", "Read a file"],
  ["Edit", "Edited a file"],
  ["MultiEdit", "Edited a file"],
  ["Write", "Wrote a file"],
  ["NotebookEdit", "Edited a notebook"],
  ["apply_patch", "Edited files"],
  ["Grep", "Searched the code"],
  ["Glob", "Looked for files"],
  ["Agent", "Ran a subagent"],
  ["Task", "Ran a subagent"],
  ["WebFetch", "Read a web page"],
  ["WebSearch", "Searched the web"],
  ["TodoWrite", "Updated the to-do list"],
  ["Skill", "Used a skill"],
  ["ToolSearch", "Loaded tools"],
]);

export function toolTitle(name: string): string {
  const known = TOOL_TITLES.get(name);
  if (known) return known;
  const mcp = /^mcp__(.+?)__(.+)$/.exec(name);
  if (mcp) return `${mcp[2]?.replace(/[_-]+/g, " ")} (${mcp[1]?.replace(/^plugin_/, "")})`;
  return name;
}

function toolStep(name: string): ChatStep {
  return {
    kind: "tool",
    name,
    title: toolTitle(name),
    detail: null,
    output: null,
    error: false,
    pending: false,
    file: null,
    diff: null,
  };
}

export function toChatEntries(result: AgentReadResult): ChatEntry[] {
  const entries: ChatEntry[] = [];
  let work: Extract<ChatEntry, { kind: "work" }> | null = null;
  for (const entry of result.entries) {
    if (entry.kind && entry.kind !== "message") continue;
    const text = entry.text?.trim() ? entry.text : null;
    if (entry.role === "user" && text) {
      work = null;
      entries.push({ kind: "user", text: typedCommand(text), at: null });
      continue;
    }
    if (entry.role !== "assistant") continue;
    const tools = (entry.tools ?? []).map((tool) => tool.name).filter((name) => name);
    if (text) {
      work = null;
      entries.push({ kind: "agent", text, at: null });
    }
    if (tools.length > 0) {
      if (!work) {
        work = { kind: "work", steps: [], ms: null };
        entries.push(work);
      }
      for (const name of tools) if (name) work.steps.push(toolStep(name));
    }
  }
  const last = entries.at(-1);
  const lastStep = last?.kind === "work" ? last.steps.at(-1) : undefined;
  if (result.state === "working" && lastStep?.kind === "tool") lastStep.pending = true;
  return entries;
}
