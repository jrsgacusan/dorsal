import { describe, expect, it, vi } from "vitest";
import { claudeQuotaWindow, createSharedClaudeQuota } from "./claudeQuota";
import { toAgentRows } from "./snapshot";
import type { PsResult } from "./schema";

const at = Date.parse("2026-12-10T14:30:00Z");
const reset = Date.parse("2026-12-10T15:00:00Z");
const message = "You've hit your 5-hour limit · resets 11pm (Asia/Manila)";
const limited = {
  address: "term_limit",
  agentType: "claude",
  state: "done",
  mainAgent: { stateStartedAt: at, outcome: "failure", failure: { error: "rate_limit", message } },
};
const done = {
  address: "term_done",
  agentType: "claude",
  state: "done",
  lastAssistantMessage: "The PR was merged.",
};
const local = (...agents: PsResult["worktrees"][number]["agents"]) => ({
  worktrees: [{ hostId: "local", agents }],
});

describe("shared Claude quota", () => {
  it("uses the clock and time zone of the provider notice, including a reset after midnight", () => {
    expect(claudeQuotaWindow(limited)?.resetsAt).toBe(reset);
    const midnight = {
      ...limited,
      mainAgent: {
        ...limited.mainAgent,
        failure: {
          error: "rate_limit",
          message: "You've hit your 5-hour limit · resets 12:15am (Asia/Manila)",
        },
      },
    };
    expect(claudeQuotaWindow(midnight)?.resetsAt).toBe(Date.parse("2026-12-10T16:15:00Z"));
  });

  it.each([
    "No reset time.",
    "You've hit your 5-hour limit · resets 11pm (Not/AZone)",
    "You've hit your weekly limit · resets 11pm (Asia/Manila)",
    "You've hit your 5-hour limit · resets 10am (Asia/Manila)",
  ])("keeps an unverified reset local to its reporting agent", async (text) => {
    const ps = local(
      {
        ...limited,
        mainAgent: { ...limited.mainAgent, failure: { error: "rate_limit", message: text } },
      },
      done,
    );
    const lookup = vi.fn(async () => true);
    expect(await createSharedClaudeQuota(lookup)(ps, at)).toBeNull();
    expect(lookup).not.toHaveBeenCalled();
    expect(
      toAgentRows(ps, {}, null, at).find((row) => row.key === "term_limit")?.rateLimit?.message,
    ).toBe(text);
  });

  it("shares only with settled local Claude sessions and retains their real work result", async () => {
    const ps = local(
      limited,
      done,
      { ...done, address: "term_work", state: "working" },
      { ...done, address: "term_ask", state: "waiting" },
      { ...done, address: "term_codex", agentType: "codex" },
    );
    ps.worktrees.push({ hostId: "remote", agents: [{ ...done, address: "term_remote" }] });
    const quota = await createSharedClaudeQuota(async () => true)(ps, at);
    const rows = toAgentRows(ps, {}, quota, at);
    expect(rows.find((row) => row.key === "term_done")).toMatchObject({
      failed: false,
      lastMessage: done.lastAssistantMessage,
      rateLimit: {
        source: "shared-account",
        message: "Shared Claude account limit · resets 11pm (Asia/Manila)",
      },
    });
    expect(
      rows
        .filter((row) => row.rateLimit)
        .map((row) => row.key)
        .sort(),
    ).toEqual(["term_done", "term_limit"]);
  });

  it("holds a confirmed window if the reporting pane closes, then releases it at the reset", async () => {
    const lookup = vi.fn(async () => true);
    const read = createSharedClaudeQuota(lookup);
    const window = await read(local(limited, done), at);
    expect(window).not.toBeNull();
    expect(await read(local(done), at + 5000)).toEqual(window);
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(await read(local(limited, done), reset)).toBeNull();
    expect(
      toAgentRows(local(limited, done), {}, window, reset).every((row) => !row.rateLimit),
    ).toBe(true);
  });

  it("withdraws the inference if account ownership changes or a newer successful turn contradicts it", async () => {
    let systemOnly = true;
    const read = createSharedClaudeQuota(async () => systemOnly);
    expect(await read(local(limited, done), at)).not.toBeNull();
    systemOnly = false;
    expect(await read(local(limited, done), at + 60_000)).toBeNull();
    const recovered = createSharedClaudeQuota(async () => true);
    expect(await recovered(local(limited, done), at)).not.toBeNull();
    expect(
      await recovered(
        local(limited, { ...done, mainAgent: { outcome: "success", stateStartedAt: at + 30_000 } }),
        at + 30_000,
      ),
    ).toBeNull();
    expect(await recovered(local(limited, done), at + 35_000)).toBeNull();
  });
});
