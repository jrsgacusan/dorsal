import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PsResultSchema } from "./schema";
import { staleRenames, toAgentRows } from "./snapshot";

function loadPs(name: string) {
  const raw: unknown = JSON.parse(
    readFileSync(join(import.meta.dirname, "fixtures", name), "utf8"),
  );
  const envelope = raw as { result: unknown };
  return PsResultSchema.parse(envelope.result);
}

function psWith(agent: Record<string, unknown>) {
  return PsResultSchema.parse({
    worktrees: [
      {
        repo: "api",
        displayName: "main",
        branch: "main",
        path: "/p",
        agents: [{ address: "term_a", state: "waiting", ...agent }],
      },
    ],
  });
}

describe("toAgentRows", () => {
  it("keeps the same order when Orca reshuffles worktrees by activity", () => {
    const worktree = (name: string, address: string, stateStartedAt: number | null) => ({
      repo: "api",
      displayName: name,
      path: `/${name}`,
      agents: [{ address, state: "working", stateStartedAt, updatedAt: Date.now() }],
    });
    const a = worktree("a", "term_a", 100);
    const b = worktree("b", "term_b", 300);
    const c = worktree("c", "term_c", 200);
    const d = worktree("d", "term_d", null);
    const order = (worktrees: unknown[]) =>
      toAgentRows(PsResultSchema.parse({ worktrees })).map((row) => row.key);
    const expected = ["term_b", "term_c", "term_a", "term_d"];
    expect(order([a, b, c, d])).toEqual(expected);
    expect(order([d, c, a, b])).toEqual(expected);
    expect(order([c, d, b, a])).toEqual(expected);
  });

  it("an agent with agentWait is a menu", () => {
    const rows = toAgentRows(
      psWith({ agentWait: { source: "hook", since: 1 }, toolName: "AskUserQuestion" }),
    );
    expect(rows[0]?.menu).toBe(true);
  });

  it("agentWait null is not a menu", () => {
    expect(toAgentRows(psWith({ agentWait: null }))[0]?.menu).toBe(false);
  });

  it("missing agentWait is not a menu", () => {
    expect(toAgentRows(psWith({}))[0]?.menu).toBe(false);
  });

  it("maps ps-ready to rows", () => {
    const rows = toAgentRows(loadPs("ps-ready.json"));
    expect(rows.map((row) => [row.key, row.state, row.failed])).toEqual([
      ["term_a1", "working", false],
      ["term_a2", "needs-you", false],
      ["term_b1", "needs-you", false],
      ["term_b2", "done", false],
      ["term_b3", "done", true],
    ]);
    expect(rows[0]).toEqual({
      key: "term_a1",
      state: "working",
      failed: false,
      title: "checkout fix",
      repo: "api",
      worktree: "checkout-fix",
      lastMessage: "Running the checkout tests.",
      updatedAt: 1796823000000,
      terminal: "term_a1",
      sessionId: "session-a1",
      menu: false,
      agent: "claude",
    });
  });

  it("parses extra unknown fields and maps an unknown state to working", () => {
    const rows = toAgentRows(loadPs("ps-extra-fields.json"));
    expect(rows).toHaveLength(5);
    expect(rows[0]?.state).toBe("working");
  });

  it("keeps a provider-limited agent's session, pane and reported reset message", () => {
    expect(toAgentRows(loadPs("ps-rate-limit.json"))).toMatchObject([
      {
        key: "session-quota",
        sessionId: "session-quota",
        terminal: null,
        openPane: { worktreeId: "repo-api::/work/api/quota", paneKey: "tab-quota:leaf-1" },
        state: "done",
        failed: true,
        rateLimit: { message: "Usage limit reached. Resets at 4 PM." },
        lastMessage: "Should I retry?",
      },
    ]);
  });

  it.each([undefined, null, "   ", { changed: true }])(
    "retains a structured rate limit when its reset message is unavailable (%j)",
    (message) => {
      const ps = psWith({
        state: "done",
        mainAgent: { failure: { error: "rate_limit", message } },
      });
      expect(toAgentRows(ps)[0]?.rateLimit).toEqual({ message: null });
    },
  );

  it.each([
    { mainAgent: { outcome: "failure" } },
    { mainAgent: { failure: { error: "authentication_error" } } },
    { activity: { status: "failed" } },
    { programStatus: { state: "error" } },
  ])("honors explicit errors on completion without assuming a rate limit (%j)", (fields) => {
    const [row] = toAgentRows(psWith({ state: "done", interrupted: false, ...fields }));
    expect(row).toMatchObject({ state: "done", failed: true });
    expect(row).not.toHaveProperty("rateLimit");
  });

  it("drops stale provider failures when the agent resumes", () => {
    const ps = loadPs("ps-rate-limit.json");
    const [row] = toAgentRows({
      worktrees: ps.worktrees.map((worktree) => ({
        ...worktree,
        agents: worktree.agents.map((agent) => ({ ...agent, state: "working" })),
      })),
    });
    expect(row).toMatchObject({ key: "session-quota", state: "working", failed: false });
    expect(row).not.toHaveProperty("rateLimit");
  });

  it("does not revive a previous failure after a successful completion", () => {
    const [row] = toAgentRows(
      psWith({
        state: "done",
        mainAgent: { outcome: "success", failure: { error: "rate_limit" } },
      }),
    );
    expect(row?.failed).toBe(false);
    expect(row).not.toHaveProperty("rateLimit");
  });

  it("ignores malformed metadata and discussion of rate limits", () => {
    const [row] = toAgentRows(
      psWith({
        state: "done",
        mainAgent: { outcome: { code: "failure" }, failure: "rate_limit" },
        programStatus: [],
        activity: { title: "Rate limit handling", status: 429 },
        lastAssistantMessage: "Should we handle rate_limit errors?",
      }),
    );
    expect(row).toMatchObject({ state: "done", failed: false, title: "Rate limit handling" });
    expect(row).not.toHaveProperty("rateLimit");
  });

  it("parses missing optional fields", () => {
    const rows = toAgentRows(loadPs("ps-missing-optional.json"));
    expect(rows).toHaveLength(3);
    expect(rows[0]).toEqual({
      key: "term_a1",
      state: "working",
      failed: false,
      title: "Agent",
      repo: "api",
      worktree: "checkout-fix",
      lastMessage: "",
      updatedAt: null,
      terminal: "term_a1",
      sessionId: null,
      menu: false,
      agent: "",
    });
    expect(rows[2]).toMatchObject({ repo: "", worktree: "" });
  });

  it("falls back to agentType for the title and to the branch for the worktree", () => {
    const rows = toAgentRows(
      PsResultSchema.parse({
        worktrees: [
          {
            branch: "refs/heads/feature-x",
            agents: [{ address: "t1", state: "done", agentType: "codex", stateStartedAt: 42 }],
          },
        ],
      }),
    );
    expect(rows).toEqual([
      {
        key: "t1",
        state: "done",
        failed: false,
        title: "codex",
        repo: "",
        worktree: "feature-x",
        lastMessage: "",
        updatedAt: 42,
        terminal: null,
        sessionId: null,
        menu: false,
        agent: "codex",
      },
    ]);
  });

  it("rows carry the agent type", () => {
    expect(toAgentRows(loadPs("ps-ready.json"))[0]?.agent).toBe("claude");
    expect(toAgentRows(psWith({ address: "t1", state: "working" }))[0]?.agent).toBe("");
  });

  it("carries the orca session id", () => {
    const rows = toAgentRows(
      PsResultSchema.parse({
        worktrees: [
          {
            agents: [
              { address: "t1", orcaSessionId: " sess-1 " },
              { address: "t2", orcaSessionId: "  " },
              { address: "t3" },
            ],
          },
        ],
      }),
    );
    expect(rows.map((row) => row.sessionId)).toEqual(["sess-1", null, null]);
  });

  it("orders the title sources and skips blank ones", () => {
    const rows = toAgentRows(
      PsResultSchema.parse({
        worktrees: [
          {
            agents: [
              {
                address: "t1",
                state: "working",
                taskTitle: "  ",
                displayName: " Named ",
                prompt: "p",
              },
              { address: "t2", state: "working", conversationName: "Chat", prompt: "p" },
              { address: "t3", state: "working", activity: { title: "Act" }, prompt: "p" },
              { address: "t4", state: "working", prompt: " do it " },
            ],
          },
        ],
      }),
    );
    expect(rows.map((row) => row.title)).toEqual(["Named", "Chat", "Act", "do it"]);
  });

  it("takes the terminal handle from the address", () => {
    const rows = toAgentRows(
      PsResultSchema.parse({
        worktrees: [{ agents: [{ address: "term_abc", state: "working" }] }],
      }),
    );
    expect(rows[0]?.terminal).toBe("term_abc");
  });

  it("has no terminal without a term_ address", () => {
    const rows = toAgentRows(
      PsResultSchema.parse({
        worktrees: [
          {
            agents: [
              { orcaSessionId: "s1", state: "working" },
              { address: "pane:1", state: "working" },
            ],
          },
        ],
      }),
    );
    expect(rows.map((row) => row.terminal)).toEqual([null, null]);
  });

  it("keeps pane-only navigation separate from terminal and session handles", () => {
    const [row] = toAgentRows(
      PsResultSchema.parse({
        worktrees: [
          {
            hostId: "local",
            worktreeId: "repo::/work/a project",
            agents: [{ paneKey: "tab-1:leaf-2", state: "working" }],
          },
        ],
      }),
    );
    expect(row).toMatchObject({
      key: "tab-1:leaf-2",
      openPane: { worktreeId: "repo::/work/a project", paneKey: "tab-1:leaf-2" },
      sessionId: null,
      terminal: null,
    });
  });

  it.each([
    { hostId: "remote" },
    { hostId: undefined },
    { worktreeId: " " },
    { worktreeId: undefined },
    { paneKey: "tab-only" },
    { paneKey: "tab:" },
    { paneKey: ":leaf" },
    { paneKey: "tab:leaf:other" },
    { paneKey: "tab: leaf" },
    { paneKey: " " },
    { paneKey: undefined },
    { paneKey: 12 },
    { address: "term_live" },
  ])("omits an unusable or redundant pane locator (%j)", (overrides) => {
    const { hostId, worktreeId, paneKey, address } = {
      hostId: "local",
      worktreeId: "workspace-a",
      paneKey: "tab-1:leaf-1",
      address: null,
      ...overrides,
    };
    const ps = PsResultSchema.parse({
      worktrees: [
        { hostId, worktreeId, agents: [{ orcaSessionId: "session-a", paneKey, address }] },
      ],
    });
    const [row] = toAgentRows(ps);
    expect(row).toBeDefined();
    expect(row).not.toHaveProperty("openPane");
    expect(row?.terminal).toBe(address);
  });

  it("keys chat agents by orcaSessionId", () => {
    const rows = toAgentRows(
      PsResultSchema.parse({
        worktrees: [
          {
            agents: [
              { orcaSessionId: "sess-1", paneKey: "pane-1", state: "working" },
              { paneKey: "pane-2", state: "working" },
            ],
          },
        ],
      }),
    );
    expect(rows.map((row) => row.key)).toEqual(["pane-2", "sess-1"]);
  });

  it("drops agents with no key and collapses duplicate keys", () => {
    const rows = toAgentRows(
      PsResultSchema.parse({
        worktrees: [
          {
            agents: [
              { state: "working", taskTitle: "no key" },
              { address: "dup", state: "working", taskTitle: "first" },
              { address: "dup", state: "done", taskTitle: "last" },
              { address: "solo", state: "working" },
            ],
          },
        ],
      }),
    );
    expect(rows.map((row) => [row.key, row.title, row.state])).toEqual([
      ["dup", "last", "done"],
      ["solo", "Agent", "working"],
    ]);
  });

  it("returns no rows for ps-empty", () => {
    expect(toAgentRows(loadPs("ps-empty.json"))).toEqual([]);
  });

  it("an agent with state null maps to working and does not fail the reply", () => {
    const ps = PsResultSchema.parse({
      worktrees: [{ agents: [{ address: "t1", state: null }] }],
    });
    expect(toAgentRows(ps).map((row) => row.state)).toEqual(["working"]);
  });
});

describe("renamed titles", () => {
  it("shows a stored name over Orca's title", () => {
    const rows = toAgentRows(psWith({ taskTitle: "Orca title" }), { term_a: "Cart race" });
    expect(rows[0]?.title).toBe("Cart race");
  });

  it("staleRenames drops a name Orca's activity title no longer matches", () => {
    const ps = psWith({ activity: { title: "Other" } });
    expect(staleRenames(ps, { term_a: { title: "Cart race", at: 1 } }, 2)).toEqual(["term_a"]);
  });

  it("staleRenames keeps a name when the read started before the rename", () => {
    const ps = psWith({ activity: { title: "Other" } });
    expect(staleRenames(ps, { term_a: { title: "Cart race", at: 3 } }, 2)).toEqual([]);
  });

  it("staleRenames keeps a name when Orca reports no activity title", () => {
    const ps = psWith({ activity: null });
    expect(staleRenames(ps, { term_a: { title: "Cart race", at: 1 } }, 2)).toEqual([]);
  });

  it("staleRenames keeps a name stored at the moment the read started", () => {
    const ps = psWith({ activity: { title: "Other" } });
    expect(staleRenames(ps, { term_a: { title: "Cart race", at: 2 } }, 2)).toEqual([]);
  });

  it("staleRenames keeps a name when Orca's activity title is blank", () => {
    const ps = psWith({ activity: { title: "   " } });
    expect(staleRenames(ps, { term_a: { title: "Cart race", at: 1 } }, 2)).toEqual([]);
  });

  it("staleRenames keeps a name that matches Orca's activity title", () => {
    const ps = psWith({ activity: { title: " Cart race " } });
    expect(staleRenames(ps, { term_a: { title: "Cart race", at: 1 } }, 2)).toEqual([]);
  });
});
