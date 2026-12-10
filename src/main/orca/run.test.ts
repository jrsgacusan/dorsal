import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { menuEnterArgs, menuKeyArgs, ORCA_COMMANDS, screenReadArgs } from "./commands";
import { createOrcaRunner, type ExecFileLike } from "./run";

function fixture(name: string): string {
  return readFileSync(join(import.meta.dirname, "fixtures", name), "utf8");
}

type Call = { file: string; args: readonly string[]; options: Record<string, unknown> };

function fakeExec(reply: {
  error?: Partial<Error> & { code?: unknown; killed?: boolean };
  stdout?: string;
}) {
  const calls: Call[] = [];
  const pending: Array<() => void> = [];
  const execFile: ExecFileLike = (file, args, options, callback) => {
    calls.push({ file, args, options });
    pending.push(() =>
      callback((reply.error as Error | undefined) ?? null, reply.stdout ?? "", ""),
    );
    return undefined;
  };
  return { execFile, calls, flush: () => pending.splice(0).forEach((fire) => fire()) };
}

function queueExec(replies: Array<{ error?: Error; stdout?: string }>) {
  const calls: Call[] = [];
  const execFile: ExecFileLike = (file, args, options, callback) => {
    calls.push({ file, args, options });
    const reply = replies[calls.length - 1] ?? {};
    queueMicrotask(() => callback(reply.error ?? null, reply.stdout ?? "", ""));
    return undefined;
  };
  return { execFile, calls };
}

function runnerFor(exec: ReturnType<typeof fakeExec>) {
  return createOrcaRunner({ execFile: exec.execFile, findBinary: () => "/bin/orca" });
}

describe("createOrcaRunner", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns schema when worktrees is missing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const exec = fakeExec({ stdout: fixture("ps-no-worktrees.json") });
    const pending = runnerFor(exec).run("ps");
    exec.flush();
    expect(await pending).toMatchObject({ ok: false, kind: "schema" });
  });

  it("reports output too large, not a timeout, on maxBuffer overflow", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const exec = fakeExec({
      error: Object.assign(new Error("maxBuffer exceeded"), {
        killed: true,
        code: "ERR_CHILD_PROCESS_STDIO_MAXBUFFER",
      }),
    });
    const pending = runnerFor(exec).run("ps");
    exec.flush();
    expect(await pending).toEqual({
      ok: false,
      kind: "spawn",
      message: "Orca returned too much output",
    });
  });

  it("does not show the command line for a failed run", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const exec = fakeExec({
      error: new Error("Command failed: /x/orca worktree ps"),
      stdout: "",
    });
    const pending = runnerFor(exec).run("ps");
    exec.flush();
    expect(await pending).toEqual({ ok: false, kind: "spawn", message: "Orca CLI failed" });
  });

  it("logs why a reply was rejected", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const exec = fakeExec({ stdout: fixture("ps-wrong-shape.json") });
    const pending = runnerFor(exec).run("ps");
    exec.flush();
    await pending;
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]).toContain("ps");
  });

  it("returns the parsed result for ps", async () => {
    const exec = fakeExec({ stdout: fixture("ps-ready.json") });
    const pending = runnerFor(exec).run("ps");
    exec.flush();
    const result = await pending;
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.result.worktrees).toHaveLength(2);
  });

  it("returns kind orca with Orca's message when ok is false", async () => {
    const exec = fakeExec({ stdout: fixture("error-reply.json") });
    const pending = runnerFor(exec).run("ps");
    exec.flush();
    expect(await pending).toEqual({ ok: false, kind: "orca", message: "Orca is not running" });
  });

  it("returns bad-json for a malformed reply", async () => {
    const exec = fakeExec({ stdout: fixture("ps-malformed.txt") });
    const pending = runnerFor(exec).run("ps");
    exec.flush();
    expect(await pending).toMatchObject({ ok: false, kind: "bad-json" });
  });

  it("returns schema for a wrong shape", async () => {
    const exec = fakeExec({ stdout: fixture("ps-wrong-shape.json") });
    const pending = runnerFor(exec).run("ps");
    exec.flush();
    expect(await pending).toMatchObject({ ok: false, kind: "schema" });
  });

  it("returns timeout when the process was killed", async () => {
    const exec = fakeExec({ error: Object.assign(new Error("killed"), { killed: true }) });
    const pending = runnerFor(exec).run("ps");
    exec.flush();
    expect(await pending).toMatchObject({ ok: false, kind: "timeout", message: "Orca timed out" });
  });

  it("returns not-installed when no binary is found", async () => {
    const exec = fakeExec({});
    const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => undefined });
    expect(await runner.run("ps")).toEqual({
      ok: false,
      kind: "not-installed",
      message: "Orca CLI not found",
    });
    expect(exec.calls).toHaveLength(0);
  });

  it("returns spawn for ENOENT", async () => {
    const exec = fakeExec({
      error: Object.assign(new Error("spawn orca ENOENT"), { code: "ENOENT" }),
    });
    const pending = runnerFor(exec).run("status");
    exec.flush();
    expect(await pending).toMatchObject({ ok: false, kind: "spawn" });
  });

  it("returns orca with the parsed message when the CLI exits non-zero with an error reply", async () => {
    const exec = fakeExec({
      error: Object.assign(new Error("exit 1"), { code: 1 }),
      stdout: fixture("error-reply.json"),
    });
    const pending = runnerFor(exec).run("ps");
    exec.flush();
    expect(await pending).toEqual({ ok: false, kind: "orca", message: "Orca is not running" });
  });

  it("shares one in-flight call per command", async () => {
    const exec = fakeExec({ stdout: fixture("ps-ready.json") });
    const runner = runnerFor(exec);
    const first = runner.run("ps");
    const second = runner.run("ps");
    exec.flush();
    const [a, b] = await Promise.all([first, second]);
    expect(exec.calls).toHaveLength(1);
    expect(a).toBe(b);
  });

  it("starts a fresh call once the previous one settled", async () => {
    const exec = fakeExec({ stdout: fixture("ps-ready.json") });
    const runner = runnerFor(exec);
    const first = runner.run("ps");
    exec.flush();
    await first;
    const second = runner.run("ps");
    exec.flush();
    await second;
    expect(exec.calls).toHaveLength(2);
  });

  it("passes the argument array, a 10000 ms timeout and no shell", async () => {
    const exec = fakeExec({ stdout: fixture("status-running.json") });
    const pending = runnerFor(exec).run("status");
    exec.flush();
    await pending;
    const call = exec.calls[0];
    expect(call?.file).toBe("/bin/orca");
    expect(call?.args).toEqual(ORCA_COMMANDS.status);
    expect(call?.options).toMatchObject({ timeout: 10000 });
    expect(call?.options).not.toHaveProperty("shell");
  });

  describe("openTerminal", () => {
    const switchOk = { stdout: '{"id":"x","ok":true,"result":{}}' };
    const pane = { worktreeId: "repo::/path/to/tree", paneKey: "tab:leaf" };
    const terminal = {
      worktreeId: pane.worktreeId,
      executionHostId: "local",
      tabId: "tab",
      leafId: "leaf",
      connected: true,
      orphaned: false,
      handle: "term_match",
    };
    const list = (terminals: unknown[]) => ({
      stdout: JSON.stringify({ ok: true, result: { terminals } }),
    });

    it("opens only the exact connected pane from the requested worktree", async () => {
      const exec = queueExec([
        list([
          { ...terminal, leafId: "other", handle: "term_wrong" },
          { ...terminal, writable: false },
        ]),
        switchOk,
        { stdout: "" },
      ]);
      const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => "/bin/orca" });
      expect(await runner.openTerminal(pane)).toEqual({ ok: true });
      expect(exec.calls.map((call) => call.args)).toEqual([
        ["terminal", "list", "--worktree", pane.worktreeId, "--json"],
        ["terminal", "switch", "--terminal", "term_match", "--json"],
        ["-b", "com.stablyai.orca"],
      ]);
    });

    it.each([
      ["missing pane", []],
      ["wrong worktree", [{ ...terminal, worktreeId: "other" }]],
      ["wrong host", [{ ...terminal, executionHostId: "remote" }]],
      ["unknown host", [{ ...terminal, executionHostId: null }]],
      ["wrong tab", [{ ...terminal, tabId: "other" }]],
      ["wrong pane", [{ ...terminal, leafId: "other" }]],
      ["disconnected terminal", [{ ...terminal, connected: false }]],
      ["orphaned terminal", [{ ...terminal, orphaned: true }]],
      ["missing handle", [{ ...terminal, handle: null }]],
      ["invalid handle", [{ ...terminal, handle: "session_123" }]],
      ["empty handle suffix", [{ ...terminal, handle: "term_" }]],
      ["ambiguous pane", [terminal, { ...terminal, handle: "term_other" }]],
    ] as const)("never switches or raises Orca for a %s", async (_reason, terminals) => {
      const exec = queueExec([list([...terminals])]);
      const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => "/bin/orca" });
      expect(await runner.openTerminal(pane)).toMatchObject({ ok: false });
      expect(exec.calls).toHaveLength(1);
    });

    it("returns a failed pane lookup without trying to switch", async () => {
      const exec = queueExec([
        { stdout: '{"ok":false,"error":{"message":"Worktree unavailable"}}' },
      ]);
      const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => "/bin/orca" });
      expect(await runner.openTerminal(pane)).toMatchObject({
        ok: false,
        message: "Worktree unavailable",
      });
      expect(exec.calls).toHaveLength(1);
    });

    it("switches then raises", async () => {
      const exec = queueExec([switchOk, { stdout: "" }]);
      const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => "/bin/orca" });
      expect(await runner.openTerminal("term_a")).toEqual({ ok: true });
      expect(exec.calls[0]).toMatchObject({
        file: "/bin/orca",
        args: ["terminal", "switch", "--terminal", "term_a", "--json"],
      });
      expect(exec.calls[1]).toMatchObject({
        file: "/usr/bin/open",
        args: ["-b", "com.stablyai.orca"],
      });
    });

    it("does not raise when the handle is stale", async () => {
      const exec = queueExec([
        {
          error: Object.assign(new Error("exit 1"), { code: 1 }),
          stdout:
            '{"id":"x","ok":false,"error":{"code":"terminal_handle_stale","message":"terminal_handle_stale"}}',
        },
      ]);
      const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => "/bin/orca" });
      expect(await runner.openTerminal("term_a")).toEqual({
        ok: false,
        kind: "orca",
        message: "terminal_handle_stale",
      });
      expect(exec.calls).toHaveLength(1);
    });

    it("reports a failed raise", async () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      const exec = queueExec([switchOk, { error: new Error("open failed") }]);
      const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => "/bin/orca" });
      expect(await runner.openTerminal("term_a")).toEqual({
        ok: false,
        kind: "spawn",
        message: "Switched to the terminal, but couldn't bring Orca forward",
      });
    });

    it("does not raise on an unparseable switch reply", async () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      const exec = queueExec([{ stdout: "garbage" }]);
      const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => "/bin/orca" });
      expect(await runner.openTerminal("term_a")).toMatchObject({ ok: false, kind: "bad-json" });
      expect(exec.calls).toHaveLength(1);
    });

    it("logs a failed switch", async () => {
      const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const exec = queueExec([
        {
          error: Object.assign(new Error("exit 1"), { code: 1 }),
          stdout:
            '{"id":"x","ok":false,"error":{"code":"terminal_handle_stale","message":"terminal_handle_stale"}}',
        },
      ]);
      const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => "/bin/orca" });
      await runner.openTerminal("term_a");
      expect(logged).toHaveBeenCalledWith(
        "orca",
        "terminal switch",
        "term_a",
        "orca",
        "terminal_handle_stale",
      );
    });

    it("reports a missing CLI", async () => {
      const exec = queueExec([]);
      const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => undefined });
      expect(await runner.openTerminal("term_a")).toEqual({
        ok: false,
        kind: "not-installed",
        message: "Orca CLI not found",
      });
      expect(exec.calls).toHaveLength(0);
    });
  });

  describe("closeTerminal", () => {
    it("closes one pane by handle", async () => {
      const exec = queueExec([{ stdout: '{"ok":true,"result":{}}' }]);
      const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => "/bin/orca" });
      expect(await runner.closeTerminal("term_a")).toEqual({ ok: true });
      expect(exec.calls).toHaveLength(1);
      expect(exec.calls[0]?.args).toEqual(["terminal", "close", "--terminal", "term_a", "--json"]);
    });

    it("accepts a success reply with no result", async () => {
      const exec = queueExec([{ stdout: '{"ok":true}' }]);
      const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => "/bin/orca" });
      expect(await runner.closeTerminal("term_a")).toEqual({ ok: true });
    });

    it("accepts a success reply with a null result", async () => {
      const exec = queueExec([{ stdout: '{"ok":true,"result":null}' }]);
      const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => "/bin/orca" });
      expect(await runner.closeTerminal("term_a")).toEqual({ ok: true });
    });

    it("logs a failed close with its handle", async () => {
      const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const exec = queueExec([
        {
          error: Object.assign(new Error("exit 1"), { code: 1 }),
          stdout: '{"ok":false,"error":{"message":"terminal not found"}}',
        },
      ]);
      const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => "/bin/orca" });
      await runner.closeTerminal("term_a");
      expect(logged).toHaveBeenCalledWith(
        "orca",
        "terminal close",
        "term_a",
        "orca",
        "terminal not found",
      );
    });

    it("returns Orca's error message", async () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      const exec = queueExec([
        {
          error: Object.assign(new Error("exit 1"), { code: 1 }),
          stdout: '{"ok":false,"error":{"message":"terminal not found"}}',
        },
      ]);
      const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => "/bin/orca" });
      expect(await runner.closeTerminal("term_a")).toEqual({
        ok: false,
        kind: "orca",
        message: "terminal not found",
      });
    });

    it("reports a spawn failure when Orca is quit", async () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      const exec = queueExec([{ error: new Error("connect failed"), stdout: "" }]);
      const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => "/bin/orca" });
      expect(await runner.closeTerminal("term_a")).toEqual({
        ok: false,
        kind: "spawn",
        message: "Orca CLI failed",
      });
    });

    it("says to check Orca on a timeout", async () => {
      const exec = queueExec([{ error: Object.assign(new Error("timed out"), { killed: true }) }]);
      const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => "/bin/orca" });
      expect(await runner.closeTerminal("term_a")).toEqual({
        ok: false,
        kind: "timeout",
        message: "Orca didn't confirm in time. Check Orca before you retry",
      });
    });

    it("reports not-installed without a binary", async () => {
      const exec = queueExec([]);
      const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => undefined });
      expect(await runner.closeTerminal("term_a")).toMatchObject({
        ok: false,
        kind: "not-installed",
      });
      expect(exec.calls).toHaveLength(0);
    });
  });
});

describe("sendReply", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const accepted =
    '{"ok":true,"result":{"accepted":true,"stages":["input_accepted","turn_started"],"requestId":"r1"}}';

  it("sends terminal send with the reply, enter and wait-submit 5", async () => {
    const exec = fakeExec({ stdout: accepted });
    const pending = runnerFor(exec).sendReply("term_a", "line one\nline two");
    exec.flush();
    expect(await pending).toEqual({ ok: true });
    expect(exec.calls[0]?.args).toEqual([
      "terminal",
      "send",
      "--terminal",
      "term_a",
      "--text",
      "line one\nline two",
      "--enter",
      "--wait-submit",
      "5",
      "--json",
    ]);
  });

  it("accepted false is a failure", async () => {
    const exec = fakeExec({ stdout: '{"ok":true,"result":{"accepted":false}}' });
    const pending = runnerFor(exec).sendReply("term_a", "hi");
    exec.flush();
    expect(await pending).toMatchObject({ ok: false, kind: "orca" });
  });

  it("agent_prompt_blocked becomes prompt-blocked", async () => {
    const exec = fakeExec({
      error: Object.assign(new Error("exit 1"), { code: 1 }),
      stdout: '{"ok":false,"error":{"code":"agent_prompt_blocked","message":"blocked"}}',
    });
    const pending = runnerFor(exec).sendReply("term_a", "hi");
    exec.flush();
    expect(await pending).toEqual({ ok: false, kind: "prompt-blocked", message: "blocked" });
  });

  it("two sends are never deduplicated", async () => {
    const exec = fakeExec({ stdout: accepted });
    const runner = runnerFor(exec);
    const first = runner.sendReply("term_a", "hi");
    const second = runner.sendReply("term_a", "hi");
    exec.flush();
    await Promise.all([first, second]);
    expect(exec.calls).toHaveLength(2);
  });

  it("reports a missing CLI without running anything", async () => {
    const exec = fakeExec({ stdout: accepted });
    const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => undefined });
    expect(await runner.sendReply("term_a", "hi")).toMatchObject({
      ok: false,
      kind: "not-installed",
    });
    expect(exec.calls).toHaveLength(0);
  });

  it("a send timeout says to check the terminal", async () => {
    const exec = fakeExec({ error: Object.assign(new Error("killed"), { killed: true }) });
    const pending = runnerFor(exec).sendReply("term_a", "hi");
    exec.flush();
    expect(await pending).toEqual({
      ok: false,
      kind: "timeout",
      message: "Orca didn't confirm in time. Check the agent's terminal before you retry",
    });
  });
});

describe("readAgent", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("readAgent runs agent read with the turn limit", async () => {
    const exec = fakeExec({ stdout: fixture("agent-read.json") });
    const pending = runnerFor(exec).readAgent("s-1");
    exec.flush();
    const result = await pending;
    expect(exec.calls[0]?.args).toEqual([
      "agent",
      "read",
      "--id",
      "s-1",
      "--limit",
      "20",
      "--json",
    ]);
    expect(result).toMatchObject({ ok: true, result: { orcaSessionId: "s-1", limited: true } });
  });

  it("readAgent frees the session after a failed read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const exec = fakeExec({ stdout: "not json" });
    const runner = runnerFor(exec);
    const first = runner.readAgent("s-1");
    exec.flush();
    expect(await first).toMatchObject({ ok: false });
    const second = runner.readAgent("s-1");
    expect(exec.calls).toHaveLength(2);
    exec.flush();
    await second;
  });

  it("readAgent shares one call per session while in flight", async () => {
    const exec = fakeExec({ stdout: fixture("agent-read.json") });
    const runner = runnerFor(exec);
    const first = runner.readAgent("s-1");
    const second = runner.readAgent("s-1");
    expect(exec.calls).toHaveLength(1);
    const other = runner.readAgent("s-2");
    expect(exec.calls).toHaveLength(2);
    exec.flush();
    await Promise.all([first, second, other]);
    const again = runner.readAgent("s-1");
    expect(exec.calls).toHaveLength(3);
    exec.flush();
    await again;
  });

  it("readAgent reports orca errors", async () => {
    const exec = fakeExec({
      stdout: '{"ok":false,"error":{"code":"agent_unknown","message":"No agent"}}',
    });
    const pending = runnerFor(exec).readAgent("s-1");
    exec.flush();
    expect(await pending).toEqual({ ok: false, kind: "orca", message: "No agent" });
  });

  it("readAgent reports not-installed", async () => {
    const exec = fakeExec({});
    const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => undefined });
    expect(await runner.readAgent("s-1")).toEqual({
      ok: false,
      kind: "not-installed",
      message: "Orca CLI not found",
    });
    expect(exec.calls).toHaveLength(0);
  });
});

describe("menu terminal calls", () => {
  const sent =
    '{"ok":true,"result":{"send":{"handle":"term_menu","accepted":true,"bytesWritten":1}}}';

  it("readScreen returns the rendered rows", async () => {
    const exec = queueExec([{ stdout: fixture("screen-ask-menu.json") }]);
    const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => "/bin/orca" });
    const result = await runner.readScreen("term_menu");
    expect(exec.calls[0]?.args).toEqual(screenReadArgs("term_menu"));
    expect(result).toMatchObject({ ok: true });
    expect(result.ok && result.result).toContain("  Which colour?");
  });

  it("readScreen refuses a stream fallback", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const stdout = JSON.stringify({
      ok: true,
      result: {
        terminal: {
          handle: "term_menu",
          status: "running",
          tail: ["x"],
          source: "screen-unavailable",
        },
      },
    });
    const exec = queueExec([{ stdout }]);
    const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => "/bin/orca" });
    expect(await runner.readScreen("term_menu")).toMatchObject({ ok: false, kind: "schema" });
  });

  it("sendKey sends the digit without Enter", async () => {
    const exec = queueExec([{ stdout: sent }]);
    const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => "/bin/orca" });
    expect(await runner.sendKey("term_menu", "2")).toEqual({ ok: true });
    expect(exec.calls[0]?.args).toEqual([
      "terminal",
      "send",
      "--terminal",
      "term_menu",
      "--text",
      "2",
      "--json",
    ]);
    expect(exec.calls[0]?.args).toEqual(menuKeyArgs("term_menu", "2"));
  });

  it("sendKey refuses a non-digit without spawning", async () => {
    const exec = queueExec([{ stdout: sent }]);
    const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => "/bin/orca" });
    for (const key of ["10", "a", "0"]) {
      expect(await runner.sendKey("term_menu", key)).toEqual({
        ok: false,
        kind: "orca",
        message: "That option can't be sent",
      });
    }
    expect(exec.calls).toHaveLength(0);
  });

  it("sendEnter sends Enter alone", async () => {
    const exec = queueExec([{ stdout: sent }]);
    const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => "/bin/orca" });
    expect(await runner.sendEnter("term_menu")).toEqual({ ok: true });
    expect(exec.calls[0]?.args).toEqual(menuEnterArgs("term_menu"));
    expect(exec.calls[0]?.args).toEqual([
      "terminal",
      "send",
      "--terminal",
      "term_menu",
      "--enter",
      "--json",
    ]);
  });

  it("sendKey reports a refused key", async () => {
    const exec = queueExec([{ stdout: '{"ok":true,"result":{"send":{"accepted":false}}}' }]);
    const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => "/bin/orca" });
    expect(await runner.sendKey("term_menu", "2")).toEqual({
      ok: false,
      kind: "orca",
      message: "Orca didn't take the key",
    });
  });

  it("sendKey treats a missing accepted flag as refused", async () => {
    const exec = queueExec([{ stdout: '{"ok":true,"result":{"send":{"handle":"term_menu"}}}' }]);
    const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => "/bin/orca" });
    expect(await runner.sendKey("term_menu", "2")).toEqual({
      ok: false,
      kind: "orca",
      message: "Orca didn't take the key",
    });
  });

  it("sendEnter reports a refused Enter", async () => {
    const exec = queueExec([{ stdout: '{"ok":true,"result":{"send":{"accepted":false}}}' }]);
    const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => "/bin/orca" });
    expect(await runner.sendEnter("term_menu")).toEqual({
      ok: false,
      kind: "orca",
      message: "Orca didn't take Enter",
    });
  });

  it("readScreen returns schema when the terminal is missing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const exec = queueExec([{ stdout: '{"ok":true,"result":{}}' }]);
    const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => "/bin/orca" });
    expect(await runner.readScreen("term_menu")).toEqual({
      ok: false,
      kind: "schema",
      message: "Orca returned an unexpected reply",
    });
  });

  it("sendKey reports a timeout with check-the-terminal advice", async () => {
    const exec = queueExec([{ error: Object.assign(new Error("killed"), { killed: true }) }]);
    const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => "/bin/orca" });
    expect(await runner.sendKey("term_menu", "2")).toEqual({
      ok: false,
      kind: "timeout",
      message: "Orca didn't confirm in time. Check the agent's terminal before you retry",
    });
  });
});

describe("renameTerminal", () => {
  const renamed = '{"ok":true,"result":{"rename":{"handle":"term_a","tabId":"t","title":"New"}}}';

  it("sends terminal rename with the handle, title and json", async () => {
    const exec = queueExec([{ stdout: renamed }]);
    const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => "/bin/orca" });
    expect(await runner.renameTerminal("term_a", "New")).toEqual({ ok: true });
    expect(exec.calls[0]?.args).toEqual([
      "terminal",
      "rename",
      "--terminal",
      "term_a",
      "--title",
      "New",
      "--json",
    ]);
  });

  it("passes an empty title to reset", async () => {
    const stdout = '{"ok":true,"result":{"rename":{"handle":"term_a","tabId":"t","title":null}}}';
    const exec = queueExec([{ stdout }]);
    const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => "/bin/orca" });
    expect(await runner.renameTerminal("term_a", "")).toEqual({ ok: true });
    expect(exec.calls[0]?.args).toContain("");
    expect(exec.calls[0]?.args.slice(-3)).toEqual(["--title", "", "--json"]);
  });

  it("treats a reply without rename as unexpected", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const exec = queueExec([{ stdout: '{"ok":true,"result":{}}' }]);
    const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => "/bin/orca" });
    expect(await runner.renameTerminal("term_a", "New")).toMatchObject({
      ok: false,
      kind: "schema",
    });
  });

  it("returns Orca's error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const stdout = '{"ok":false,"error":{"message":"Terminal not found"}}';
    const exec = queueExec([{ stdout }]);
    const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => "/bin/orca" });
    expect(await runner.renameTerminal("term_a", "New")).toEqual({
      ok: false,
      kind: "orca",
      message: "Terminal not found",
    });
  });

  it("reports a missing CLI without running anything", async () => {
    const exec = queueExec([{ stdout: renamed }]);
    const runner = createOrcaRunner({ execFile: exec.execFile, findBinary: () => undefined });
    expect(await runner.renameTerminal("term_a", "New")).toMatchObject({
      ok: false,
      kind: "not-installed",
    });
    expect(exec.calls).toHaveLength(0);
  });
});
