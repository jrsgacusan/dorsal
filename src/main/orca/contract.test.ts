import { beforeAll, describe, expect, it } from "vitest";
import {
  createOrcaRunner,
  findOrcaBinary,
  isOrcaDown,
  ORCA_COMMANDS,
  toAgentRows,
  type OrcaCommand,
  type PsResult,
} from "./index";

const ALLOWED_PREFIXES = [
  ["status"],
  ["worktree", "ps"],
  ["agent", "list"],
  ["account", "list", "--agent", "claude", "--json"],
];

type Runner = ReturnType<typeof createOrcaRunner>;

function mappedState(state: string | null | undefined): string {
  if (state === "blocked" || state === "waiting") return "needs-you";
  if (state === "done") return "done";
  return "working";
}

function rowKey(agent: PsResult["worktrees"][number]["agents"][number]): string | undefined {
  for (const value of [agent.address, agent.orcaSessionId, agent.paneKey]) {
    const trimmed = value?.trim();
    if (trimmed) return trimmed;
  }
  return undefined;
}

async function disagreements(runner: Runner): Promise<string[]> {
  const ps = await runner.run("ps");
  const listed = await runner.run("agents");
  if (!ps.ok || !listed.ok) throw new Error("Orca did not answer");
  const rows = new Map(toAgentRows(ps.result).map((row) => [row.key, row.state]));
  const keyBySession = new Map<string, string>();
  for (const worktree of ps.result.worktrees) {
    for (const agent of worktree.agents) {
      const key = rowKey(agent);
      if (agent.orcaSessionId && key) keyBySession.set(agent.orcaSessionId, key);
    }
  }
  const problems: string[] = [];
  for (const agent of listed.result.agents) {
    const id = agent.orcaSessionId;
    if (!id) continue;
    const key = keyBySession.get(id);
    const rowState = key === undefined ? undefined : rows.get(key);
    if (rowState === undefined) problems.push(`${id}: missing from ps`);
    else if (rowState !== mappedState(agent.state)) {
      problems.push(`${id}: ps ${rowState}, agent list ${mappedState(agent.state)}`);
    }
  }
  return problems;
}

describe("Orca command allowlist", () => {
  it("holds only allowlisted read commands", () => {
    for (const command of Object.values(ORCA_COMMANDS)) {
      const allowed = ALLOWED_PREFIXES.some((prefix) =>
        prefix.every((part, index) => command[index] === part),
      );
      expect(allowed).toBe(true);
    }
  });
});

describe.skipIf(process.env["ORCA_CONTRACT"] !== "1")("Orca contract", () => {
  const runner = createOrcaRunner();
  let unavailable: string | undefined;

  beforeAll(async () => {
    if (!findOrcaBinary()) {
      unavailable = "Orca is not installed";
      return;
    }
    const status = await runner.run("status");
    if (status.ok && isOrcaDown(status.result)) {
      unavailable = "Orca is not running";
    }
  });

  it("every command parses against the installed Orca", async (ctx) => {
    if (unavailable) ctx.skip(unavailable);
    for (const key of Object.keys(ORCA_COMMANDS) as OrcaCommand[]) {
      const result = await runner.run(key);
      expect(result, key).toMatchObject({ ok: true });
    }
  });

  it("reads worktree-scoped terminal identities without switching panes", async (ctx) => {
    if (unavailable) ctx.skip(unavailable);
    const ps = await runner.run("ps");
    if (!ps.ok) throw new Error(ps.message);
    const worktree = ps.result.worktrees.find(
      (row) => row.hostId === "local" && row.worktreeId && row.agents.length,
    );
    if (!worktree?.worktreeId) return ctx.skip("No local worktree with agents");
    const listed = await runner.listTerminals(worktree.worktreeId);
    if (!listed.ok) throw new Error(listed.message);
    for (const terminal of listed.result.terminals) {
      expect(terminal.worktreeId).toBe(worktree.worktreeId);
      if (
        terminal.connected &&
        terminal.orphaned === false &&
        terminal.executionHostId === "local"
      ) {
        expect(terminal.tabId).toEqual(expect.any(String));
        expect(terminal.leafId).toEqual(expect.any(String));
      }
    }
  });

  it("ps and agent list report the same agents and states", async (ctx) => {
    if (unavailable) ctx.skip(unavailable);
    const first = await disagreements(runner);
    if (first.length === 0) return;
    expect(await disagreements(runner)).toEqual([]);
  });
});
