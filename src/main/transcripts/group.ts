import type { ChatEntry, ChatStep } from "../../shared/agents";
import { record, str, type RawItem } from "./raw";

const MAX_OUTPUT = 4000;
const MAX_DIFF = 240;
const MAX_ENTRIES = 60;

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}\n…` : text;
}

function firstLine(text: string): string {
  return text.trim().split("\n")[0] ?? "";
}

function base(path: string): string {
  return path.split("/").filter(Boolean).at(-1) ?? path;
}

function commandOf(input: Record<string, unknown> | null): string | null {
  const value = input?.command ?? input?.cmd;
  if (Array.isArray(value)) return value.filter((part) => typeof part === "string").join(" ");
  return str(value);
}

const SCRIPT_CMD = /\bcmd\s*:\s*(?:"((?:[^"\\]|\\.)*)"|`([^`]*)`|'((?:[^'\\]|\\.)*)')/g;
const SCRIPT_TOOL = /\btools\.(\w+)\(/g;

function scriptedCommands(input: string): string | null {
  const commands = [...input.matchAll(SCRIPT_CMD)].map((match) =>
    firstLine(match[1] ?? match[2] ?? match[3] ?? ""),
  );
  if (commands.length === 1) return commands[0] ?? null;
  if (commands.length > 1) return `Ran ${commands.length} commands: ${commands[0]}`;
  const tools = [...new Set([...input.matchAll(SCRIPT_TOOL)].map((match) => match[1]))];
  return tools.length > 0 ? tools.join(", ") : null;
}

export function describe(
  name: string,
  input: unknown,
): { title: string; detail: string | null; file: string | null } {
  const args = record(input);
  const path = str(args?.file_path) ?? str(args?.path) ?? str(args?.notebook_path);
  const command = commandOf(args);
  if (command) {
    return { title: str(args?.description) ?? firstLine(command), detail: command, file: null };
  }
  if (path) return { title: `${name} ${base(path)}`, detail: path, file: path };
  if (typeof input === "string") {
    const patch = /\*\*\* (?:Update|Add|Delete) File: (.+)/.exec(input);
    if (patch?.[1]) return { title: `Edit ${base(patch[1])}`, detail: null, file: patch[1] };
    const scripted = scriptedCommands(input);
    if (scripted) return { title: scripted, detail: clip(input, MAX_OUTPUT), file: null };
    return { title: name, detail: clip(input, MAX_OUTPUT), file: null };
  }
  const pattern = str(args?.pattern) ?? str(args?.query) ?? str(args?.url) ?? str(args?.prompt);
  if (pattern) return { title: `${name} ${firstLine(pattern)}`, detail: null, file: null };
  return { title: name, detail: null, file: null };
}

export function group(items: RawItem[]): ChatEntry[] {
  const entries: ChatEntry[] = [];
  const calls = new Map<string, Extract<ChatStep, { kind: "tool" }>>();
  let work: Extract<ChatEntry, { kind: "work" }> | null = null;
  let workStart: number | null = null;

  function closeWork(at: number | null) {
    if (work && workStart !== null && at !== null) work.ms = Math.max(0, at - workStart);
    work = null;
    workStart = null;
  }

  function openWork(at: number | null): Extract<ChatEntry, { kind: "work" }> {
    if (!work) {
      work = { kind: "work", steps: [], ms: null };
      workStart = at;
      entries.push(work);
    }
    return work;
  }

  for (const item of items) {
    if (item.kind === "user" || item.kind === "agent") {
      closeWork(item.at);
      entries.push({ kind: item.kind, text: item.text, at: item.at });
    } else if (item.kind === "thinking") {
      openWork(item.at).steps.push({ kind: "thinking", text: clip(item.text, MAX_OUTPUT) });
    } else if (item.kind === "call") {
      const { title, detail, file } = describe(item.name, item.input);
      const step: Extract<ChatStep, { kind: "tool" }> = {
        kind: "tool",
        name: item.name,
        title,
        detail,
        output: null,
        error: false,
        pending: true,
        file,
        diff: null,
      };
      calls.set(item.id, step);
      openWork(item.at).steps.push(step);
    } else if (item.kind === "result") {
      const step = calls.get(item.id);
      if (!step) continue;
      step.pending = false;
      step.error = item.error;
      step.output = item.output ? clip(item.output, MAX_OUTPUT) : null;
      step.file = item.file ?? step.file;
      step.diff = item.diff ? item.diff.slice(0, MAX_DIFF) : null;
    }
  }
  return entries.slice(-MAX_ENTRIES);
}

export function lastAgentText(items: RawItem[]): string | null {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index];
    if (item?.kind === "agent" && item.text.trim()) return item.text;
  }
  return null;
}
