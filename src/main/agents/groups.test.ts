import { describe, expect, it } from "vitest";
import { GROUP_ORDER, type AgentRow, type AgentState } from "../../shared/agents";
import { classifyRows, diffGroups, endsWithQuestion } from "./groups";

function row(
  key: string,
  state: AgentState,
  lastMessage = "",
  updatedAt: number | null = 1,
): AgentRow {
  return {
    key,
    state,
    failed: false,
    title: `title ${key}`,
    repo: "repo",
    worktree: "wt",
    lastMessage,
    updatedAt,
    terminal: null,
    sessionId: null,
    menu: false,
    agent: "claude",
  };
}

const seen = () => true;
const unseen = () => false;

describe("classifyRows", () => {
  it("classifies a done agent whose message ends with a question as needs-you", () => {
    const [result] = classifyRows([row("a", "done", "Which migration should I keep?")], seen);
    expect(result?.state).toBe("needs-you");
  });

  it("treats trailing whitespace after the question mark as a question", () => {
    const [result] = classifyRows([row("a", "done", "Keep it?\n  ")], seen);
    expect(result?.state).toBe("needs-you");
  });

  it("does not treat a question mark mid-message as a question", () => {
    const [result] = classifyRows([row("a", "done", "Is it? Yes.")], unseen);
    expect(result?.state).toBe("your-turn");
  });

  it("puts an unseen finished turn under your-turn and a seen one under done", () => {
    const rows = [row("a", "done", "Finished."), row("b", "done", "Finished.")];
    const result = classifyRows(rows, (key) => key === "b");
    expect(result.map((r) => r.state)).toEqual(["your-turn", "done"]);
  });

  it("places rate limits ahead of completion, regardless of a question or unread turn", () => {
    const limit = { message: "Resets at 4 PM." };
    const rows = [
      { ...row("a", "done", "Try again?"), failed: true, rateLimit: limit },
      { ...row("b", "done", "Previous message"), failed: true, rateLimit: limit },
    ];
    for (const isSeen of [seen, unseen]) {
      expect(classifyRows(rows, isSeen)).toEqual(
        rows.map((agent) => ({ ...agent, state: "rate-limited" })),
      );
    }
    expect(GROUP_ORDER).toEqual(["needs-you", "your-turn", "working", "rate-limited", "done"]);
  });

  it("keeps generic failures under done even if their last message is unseen or a question", () => {
    const rows = ["Try again?", "Previous message"].map((message) => ({
      ...row("a", "done", message),
      failed: true,
    }));
    expect(classifyRows(rows, unseen)).toEqual(rows);
  });

  it("leaves working and needs-you rows as they are", () => {
    const rows = [row("a", "working", "Why?"), row("b", "needs-you", "ok")];
    expect(classifyRows(rows, unseen)).toEqual(rows);
  });

  it("endsWithQuestion ignores a message with no question mark", () => {
    expect(endsWithQuestion("Done.")).toBe(false);
  });
});

describe("diffGroups", () => {
  it("returns nothing when no agent changed group", () => {
    const before = [row("a", "working", "one")];
    const after = [row("a", "working", "two")];
    expect(diffGroups(before, after)).toEqual([]);
  });

  it("reports an agent moving from working to needs-you", () => {
    const before = [row("a", "working")];
    const after = [row("a", "needs-you", "Ship it?", 9)];
    expect(diffGroups(before, after)).toEqual([
      {
        key: "a",
        title: "title a",
        lastMessage: "Ship it?",
        updatedAt: 9,
        from: "working",
        to: "needs-you",
      },
    ]);
  });

  it("reports a new agent with from null and a removed one with to null", () => {
    const changes = diffGroups([row("old", "done")], [row("new", "working")]);
    expect(changes.map((c) => [c.key, c.from, c.to])).toEqual([
      ["new", null, "working"],
      ["old", "done", null],
    ]);
  });
});
