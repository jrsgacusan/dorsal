import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { toChatTurns } from "./conversation";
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
