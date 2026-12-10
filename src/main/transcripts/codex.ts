import { parseLine, patchDiff, record, str, time, userText, type RawItem } from "./raw";

function contentText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => str(record(part)?.text) ?? "")
    .filter(Boolean)
    .join("\n");
}

function callInput(payload: Record<string, unknown>): unknown {
  if (typeof payload.arguments === "string") {
    try {
      return JSON.parse(payload.arguments);
    } catch {
      return payload.arguments;
    }
  }
  return payload.input ?? payload.action ?? null;
}

function outputOf(value: unknown): { output: string; error: boolean } {
  let output =
    typeof value === "string"
      ? value
      : contentText(Array.isArray(value) ? value : record(value)?.content);
  let error = false;
  const parsed = typeof value === "string" ? parseLine(value) : null;
  if (parsed) {
    output = str(parsed.output) ?? output;
    const exit = record(parsed.metadata)?.exit_code;
    error = typeof exit === "number" && exit !== 0;
  }
  const exit = /(?:Exit code|Process exited with code):? (\d+)/.exec(output);
  if (exit && exit[1] !== "0") error = true;
  if (/\\?"exit_code\\?"\s*:\s*[1-9]/.test(output)) error = true;
  return { output, error };
}

export function decodeCodex(lines: string[]): RawItem[] {
  const items: RawItem[] = [];
  const patches = new Map<string, string>();
  for (const line of lines) {
    const entry = parseLine(line);
    if (!entry || entry.type !== "response_item") continue;
    const payload = record(entry.payload);
    if (!payload) continue;
    const at = time(entry.timestamp);
    const type = payload.type;
    if (type === "message") {
      const text = contentText(payload.content);
      if (!text.trim()) continue;
      if (payload.role === "assistant") items.push({ kind: "agent", text, at });
      else if (payload.role === "user") {
        const shown = userText(text);
        if (shown) items.push({ kind: "user", text: shown, at });
      }
    } else if (type === "reasoning") {
      const summary = Array.isArray(payload.summary) ? contentText(payload.summary) : "";
      if (summary.trim()) items.push({ kind: "thinking", text: summary, at });
    } else if (
      type === "function_call" ||
      type === "custom_tool_call" ||
      type === "local_shell_call"
    ) {
      const id = str(payload.call_id) ?? "";
      const input = callInput(payload);
      const name = str(payload.name) ?? (type === "local_shell_call" ? "shell" : "tool");
      if (typeof input === "string" && input.includes("*** Begin Patch")) patches.set(id, input);
      items.push({ kind: "call", id, name, input, at });
    } else if (type === "function_call_output" || type === "custom_tool_call_output") {
      const id = str(payload.call_id) ?? "";
      const { output, error } = outputOf(payload.output);
      const patch = patches.get(id);
      const parsed = patch ? patchDiff(patch) : null;
      items.push({
        kind: "result",
        id,
        output,
        error,
        file: parsed?.file ?? null,
        diff: parsed && parsed.diff.length > 0 ? parsed.diff : null,
        at,
      });
    }
  }
  return items;
}
