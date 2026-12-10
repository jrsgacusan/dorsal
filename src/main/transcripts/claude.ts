import type { DiffLine } from "../../shared/agents";
import { parseLine, record, str, time, userText, type RawItem } from "./raw";

function resultText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => str(record(part)?.text) ?? "")
    .filter(Boolean)
    .join("\n");
}

function structuredDiff(result: Record<string, unknown> | null): DiffLine[] | null {
  const hunks = result?.structuredPatch;
  if (!Array.isArray(hunks) || hunks.length === 0) return null;
  const diff: DiffLine[] = [];
  for (const entry of hunks) {
    const hunk = record(entry);
    if (!hunk || !Array.isArray(hunk.lines)) continue;
    if (diff.length > 0) diff.push({ kind: "gap", text: "", line: null });
    let oldLine = typeof hunk.oldStart === "number" ? hunk.oldStart : 0;
    let newLine = typeof hunk.newStart === "number" ? hunk.newStart : 0;
    for (const raw of hunk.lines) {
      if (typeof raw !== "string") continue;
      const body = raw.slice(1);
      if (raw.startsWith("+")) diff.push({ kind: "add", text: body, line: newLine++ });
      else if (raw.startsWith("-")) diff.push({ kind: "del", text: body, line: oldLine++ });
      else {
        diff.push({ kind: "ctx", text: body, line: newLine++ });
        oldLine += 1;
      }
    }
  }
  return diff.length > 0 ? diff : null;
}

function createdDiff(result: Record<string, unknown> | null): DiffLine[] | null {
  if (result?.type !== "create") return null;
  const content = str(result.content);
  if (!content) return null;
  return content.split("\n").map((text, index) => ({ kind: "add", text, line: index + 1 }));
}

export function decodeClaude(lines: string[]): RawItem[] {
  const items: RawItem[] = [];
  for (const line of lines) {
    const entry = parseLine(line);
    if (!entry || entry.isSidechain === true) continue;
    if (entry.type !== "user" && entry.type !== "assistant") continue;
    const at = time(entry.timestamp);
    const content = record(entry.message)?.content;
    const parts = typeof content === "string" ? [{ type: "text", text: content }] : content;
    if (!Array.isArray(parts)) continue;
    const toolResult = record(entry.toolUseResult);
    for (const value of parts) {
      const part = record(value);
      if (!part) continue;
      if (part.type === "text") {
        const text = str(part.text);
        if (!text) continue;
        if (entry.type === "assistant") items.push({ kind: "agent", text, at });
        else if (entry.isMeta !== true) {
          const shown = userText(text);
          if (shown) items.push({ kind: "user", text: shown, at });
        }
      } else if (part.type === "thinking") {
        const text = str(part.thinking);
        if (text) items.push({ kind: "thinking", text, at });
      } else if (part.type === "tool_use") {
        items.push({
          kind: "call",
          id: str(part.id) ?? "",
          name: str(part.name) ?? "tool",
          input: part.input,
          at,
        });
      } else if (part.type === "tool_result") {
        items.push({
          kind: "result",
          id: str(part.tool_use_id) ?? "",
          output: resultText(part.content),
          error: part.is_error === true,
          file: str(toolResult?.filePath),
          diff: structuredDiff(toolResult) ?? createdDiff(toolResult),
          at,
        });
      }
    }
  }
  return items;
}
