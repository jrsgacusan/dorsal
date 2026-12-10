import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { toChatEntries, toChatTurns, toolTitle } from "./conversation";
import { AgentReadResultSchema, EnvelopeSchema, type AgentReadResult } from "./schema";

function readResult(entries?: unknown[]): AgentReadResult {
  const envelope = EnvelopeSchema.parse(
    JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", "agent-read.json"), "utf8")),
  );
  const base = envelope.result as Record<string, unknown>;
  return AgentReadResultSchema.parse(entries ? { ...base, entries } : base);
}

describe("toChatTurns", () => {
  it("maps user and assistant messages to turns", () => {
    expect(toChatTurns(readResult())).toEqual([
      { role: "user", text: "Fix the tax" },
      { role: "agent", text: "Use `round()`:\n\n- one\n- two" },
    ]);
  });

  it("shows a slash command as it was typed, not its transcript tags", () => {
    const result = readResult([
      {
        kind: "message",
        role: "user",
        text: "<command-message>juel:orchestrate</command-message> <command-name>/juel:orchestrate</command-name> <command-args>tick reviews-f88470</command-args>",
      },
      {
        kind: "message",
        role: "user",
        text: "<command-name>/clear</command-name>\n<command-message>clear</command-message>\n<command-args></command-args>",
      },
    ]);
    expect(toChatTurns(result)).toEqual([
      { role: "user", text: "/juel:orchestrate tick reviews-f88470" },
      { role: "user", text: "/clear" },
    ]);
  });

  it("leaves a message that only mentions command tags among other text alone", () => {
    const text = "Why does `<command-name>/x</command-name>` show up in my chat?";
    const result = readResult([{ kind: "message", role: "user", text }]);
    expect(toChatTurns(result)).toEqual([{ role: "user", text }]);
  });

  it("drops blank and tool-only entries", () => {
    const result = readResult([
      { kind: "message", role: "user", text: "   " },
      { kind: "message", role: "assistant", text: "", tools: [{ name: "Bash" }] },
      { kind: "message", role: "assistant", text: "kept" },
    ]);
    expect(toChatTurns(result)).toEqual([{ role: "agent", text: "kept" }]);
  });

  it("drops unknown roles and non-message kinds", () => {
    const result = readResult([
      { kind: "message", role: "system", text: "hidden" },
      { kind: "event", role: "assistant", text: "hidden too" },
      { role: "user", text: "no kind" },
    ]);
    expect(toChatTurns(result)).toEqual([{ role: "user", text: "no kind" }]);
  });

  it("returns no turns for an empty history", () => {
    expect(toChatTurns(readResult([]))).toEqual([]);
  });
});

describe("toChatEntries", () => {
  it("folds tool-only messages into one worked group between texts", () => {
    const result = readResult([
      { kind: "message", role: "user", text: "Fix it" },
      { kind: "message", role: "assistant", text: "", tools: [{ name: "Bash" }] },
      { kind: "message", role: "assistant", text: "", tools: [{ name: "Edit" }, { name: "Read" }] },
      { kind: "message", role: "assistant", text: "Fixed." },
    ]);
    expect(toChatEntries(result)).toEqual([
      { kind: "user", text: "Fix it", at: null },
      {
        kind: "work",
        ms: null,
        steps: ["Bash", "Edit", "Read"].map((name) => ({
          kind: "tool",
          name,
          title: toolTitle(name),
          detail: null,
          output: null,
          error: false,
          pending: false,
          file: null,
          diff: null,
        })),
      },
      { kind: "agent", text: "Fixed.", at: null },
    ]);
  });

  it("marks the last step as running while the agent is working", () => {
    const result = AgentReadResultSchema.parse({
      state: "working",
      entries: [{ kind: "message", role: "assistant", text: "", tools: [{ name: "Bash" }] }],
    });
    const [work] = toChatEntries(result);
    expect(work).toMatchObject({ kind: "work", steps: [{ name: "Bash", pending: true }] });
  });

  it("names known tools in words and MCP tools by their tool and server", () => {
    expect(toolTitle("Bash")).toBe("Ran a command");
    expect(toolTitle("apply_patch")).toBe("Edited files");
    expect(toolTitle("mcp__plugin_linear_linear__get_issue")).toBe("get issue (linear_linear)");
    expect(toolTitle("SomethingNew")).toBe("SomethingNew");
  });
});
