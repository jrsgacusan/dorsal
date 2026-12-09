import { describe, expect, it } from "vitest";
import { createOrcaRunner, ORCA_COMMANDS, type OrcaCommand } from "./index";

const ALLOWED_PREFIXES = [["status"], ["worktree", "ps"], ["agent", "list"]];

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

  it("every command parses against the installed Orca", async () => {
    for (const key of Object.keys(ORCA_COMMANDS) as OrcaCommand[]) {
      const result = await runner.run(key);
      expect(result, key).toMatchObject({ ok: true });
    }
  });

  it("ps and agent list report the same agents", async () => {
    const ps = await runner.run("ps");
    const agents = await runner.run("agents");
    if (!ps.ok || !agents.ok) throw new Error("Orca did not answer");
    const fromPs = ps.result.worktrees
      .flatMap((worktree) => worktree.agents)
      .map((agent) => agent.orcaSessionId)
      .filter((id): id is string => Boolean(id));
    const fromList = agents.result.agents
      .map((agent) => agent.orcaSessionId)
      .filter((id): id is string => Boolean(id));
    expect(new Set(fromList)).toEqual(new Set(fromPs));
  });
});
