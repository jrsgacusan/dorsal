import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";
import { orcaCommandBoundary } from "./orca-command-boundary";

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } });

const inModule = "src/main/orca/commands.ts";
const inRunner = "src/main/orca/run.ts";
const outside = "src/main/agents/poller.ts";
const options = [{ moduleDir: "src/main/orca/" }];
const inSystem = "src/main/system/footprint.ts";
const systemOptions = [{ moduleDir: "src/main/orca/", processModuleDirs: ["src/main/system/"] }];

ruleTester.run("orca-command-boundary", orcaCommandBoundary, {
  valid: [
    { code: 'const c=["account","list","--agent","claude","--json"]', filename: inModule, options },
    {
      code: 'import { execFile } from "node:child_process"',
      filename: inSystem,
      options: systemOptions,
    },
    { code: 'import { execFile } from "node:child_process"', filename: inSystem, options },
    { code: 'const c = ["status", "--json"]', filename: inModule, options },
    { code: 'const c = ["worktree", "ps", "--agent-wait", "--json"]', filename: inModule, options },
    { code: 'const c = ["agent", "list", "--json"]', filename: inModule, options },
    {
      code: 'const c = ["terminal", "list", "--worktree", id, "--json"]',
      filename: inModule,
      options,
    },
    { code: 'const c = ["agent", "show", "--id", id, "--json"]', filename: inModule, options },
    {
      code: 'const c = ["agent", "read", "--id", id, "--limit", "20", "--json"]',
      filename: inModule,
      options,
    },
    {
      code: 'const c = ["terminal", "switch", "--terminal", handle, "--json"]',
      filename: inModule,
      options,
    },
    {
      code: 'const c = ["terminal", "send", "--terminal", h]',
      filename: inModule,
      options,
    },
    {
      code: 'const c = ["terminal", "close", "--terminal", handle, "--json"]',
      filename: inModule,
      options,
    },
    {
      code: 'const c = ["terminal", "read", "--terminal", h, "--screen", "--json"]',
      filename: inModule,
      options,
    },
    {
      code: 'const c = ["terminal", "rename", "--terminal", h, "--title", t, "--json"]',
      filename: inModule,
      options,
    },
    { code: 'import { execFile } from "node:child_process"', filename: inModule, options },
    {
      code: 'const p = "/Applications/Orca.app/Contents/Resources/bin/orca"',
      filename: inModule,
      options,
    },
    { code: 'const xs = ["a", "b"]', filename: inModule, options },
    { code: 'import { createOrcaRunner } from "../orca"', filename: outside, options },
    { code: 'const label = "Orca isn\'t running"', filename: outside, options },
    { code: 'const s = ["status", "ok"]', filename: outside, options },
    { code: 'const f = { kind: "orca" }', filename: outside, options },
    { code: 'const same = failure.kind === "orca"', filename: outside, options },
    { code: 'fail("orca", "Orca is not running")', filename: outside, options },
    { code: 'type Kind = "orca" | "spawn"', filename: outside, options },
    { code: 'const view = { status: "orca-not-running" }', filename: outside, options },
  ],
  invalid: [
    {
      code: 'const c=["account","select","--agent","claude","--json"]',
      filename: inModule,
      options,
      errors: [{ messageId: "notAllowlisted" }],
    },
    {
      code: 'const c=["account","list","--json"]',
      filename: inModule,
      options,
      errors: [{ messageId: "notAllowlisted" }],
    },
    {
      code: 'const c = ["terminal", "list", "--worktree", id, "--json"]',
      filename: outside,
      options,
      errors: [{ messageId: "outsideModule" }],
    },
    {
      code: 'const c = ["terminal", "list", "--json"]',
      filename: inModule,
      options,
      errors: [{ messageId: "notAllowlisted" }],
    },
    {
      code: 'const c = ["terminal", "list", "--worktree", id, "--all", "--json"]',
      filename: inModule,
      options,
      errors: [{ messageId: "wholeTab" }],
    },
    {
      code: 'const c = ["terminal", "list", "--worktree", ...values, "--json"]',
      filename: inModule,
      options,
      errors: [{ messageId: "wholeTab" }],
    },
    {
      code: 'const a = ["worktree", "ps"]',
      filename: inSystem,
      options: systemOptions,
      errors: [{ messageId: "outsideModule" }],
    },
    {
      code: 'execFile("orca", args)',
      filename: inSystem,
      options: systemOptions,
      errors: [{ messageId: "outsideModule" }],
    },
    {
      code: 'import { execFile } from "node:child_process"',
      filename: inSystem,
      options: [{ moduleDir: "src/main/orca/", processModuleDirs: [] }],
      errors: [{ messageId: "childProcessOutsideModule" }],
    },
    {
      code: 'import { spawn } from "child_process"',
      filename: "src/main/systemx/a.ts",
      options: systemOptions,
      errors: [{ messageId: "childProcessOutsideModule" }],
    },
    {
      code: 'const c = ["worktree", "set", "--worktree", w, "--read"]',
      filename: inModule,
      options,
      errors: [{ messageId: "markRead" }],
    },
    {
      code: 'const c = ["worktree", "set", "--worktree", w, "--unread"]',
      filename: inModule,
      options,
      errors: [{ messageId: "markRead" }],
    },
    {
      code: 'const c = ["worktree", "set", "--worktree", w, "--read"]',
      filename: outside,
      options,
      errors: [{ messageId: "markRead" }],
    },
    {
      code: 'const c = ["agent", sub, "--json"]',
      filename: inRunner,
      options,
      errors: [{ messageId: "notAllowlisted" }],
    },
    {
      code: 'const c = ["worktree", ...rest]',
      filename: inRunner,
      options,
      errors: [{ messageId: "notAllowlisted" }],
    },
    {
      code: 'const c = ["worktree", sub]',
      filename: outside,
      options,
      errors: [{ messageId: "outsideModule" }],
    },
    {
      code: 'const s = "orca worktree rm x"',
      filename: outside,
      options,
      errors: [{ messageId: "outsideModule" }],
    },
    {
      code: "const s = `orca agent send ${id}`",
      filename: outside,
      options,
      errors: [{ messageId: "outsideModule" }],
    },
    {
      code: 'const c = ["agent", "launch", "x"]',
      filename: inRunner,
      options,
      errors: [{ messageId: "notAllowlisted" }],
    },
    {
      code: 'const c = ["worktree", "create"]',
      filename: inRunner,
      options,
      errors: [{ messageId: "notAllowlisted" }],
    },
    {
      code: 'const c = ["worktree", "rm", "--force"]',
      filename: inRunner,
      options,
      errors: [{ messageId: "notAllowlisted" }],
    },
    {
      code: 'const c = ["plugin", "install", "x"]',
      filename: inRunner,
      options,
      errors: [{ messageId: "notAllowlisted" }],
    },
    {
      code: 'const c = ["terminal", "close", "--terminal", h, "--tab", "--json"]',
      filename: inModule,
      options,
      errors: [{ messageId: "wholeTab" }],
    },
    {
      code: 'const c = ["terminal", "close", "--worktree", "active", "--all"]',
      filename: inModule,
      options,
      errors: [{ messageId: "wholeTab" }],
    },
    {
      code: 'const c = ["terminal", "split", "--terminal", h]',
      filename: inModule,
      options,
      errors: [{ messageId: "notAllowlisted" }],
    },
    {
      code: 'const c = ["terminal", "switch", "--terminal", h]',
      filename: outside,
      options,
      errors: [{ messageId: "outsideModule" }],
    },
    {
      code: 'const c = ["terminal", "close", "--terminal", h, "--json"]',
      filename: outside,
      options,
      errors: [{ messageId: "outsideModule" }],
    },
    {
      code: 'const c = ["hooks"]',
      filename: inRunner,
      options,
      errors: [{ messageId: "notAllowlisted" }],
    },
    {
      code: 'const verb = "launch"',
      filename: inRunner,
      options,
      errors: [{ messageId: "bannedVerb" }],
    },
    {
      code: 'args.push("rm")',
      filename: inRunner,
      options,
      errors: [{ messageId: "bannedVerb" }],
    },
    {
      code: 'const bin = "orca"',
      filename: outside,
      options,
      errors: [{ messageId: "outsideModule" }],
    },
    {
      code: 'const bin = "/usr/local/bin/orca"',
      filename: outside,
      options,
      errors: [{ messageId: "outsideModule" }],
    },
    {
      code: "const p = `/Applications/Orca.app/Contents/Resources/bin/x`",
      filename: outside,
      options,
      errors: [{ messageId: "outsideModule" }],
    },
    {
      code: 'execFile("orca", args)',
      filename: outside,
      options,
      errors: [{ messageId: "outsideModule" }],
    },
    {
      code: 'import { execFile } from "node:child_process"',
      filename: outside,
      options,
      errors: [{ messageId: "childProcessOutsideModule" }],
    },
    {
      code: 'import { spawn } from "child_process"',
      filename: outside,
      options,
      errors: [{ messageId: "childProcessOutsideModule" }],
    },
    {
      code: 'import { ORCA_COMMANDS } from "../orca/commands"',
      filename: outside,
      options,
      errors: [{ messageId: "deepImport" }],
    },
    {
      code: 'const a = ["worktree", "ps"]',
      filename: outside,
      options,
      errors: [{ messageId: "outsideModule" }],
    },
    {
      code: 'const a = ["agent", "send"]',
      filename: outside,
      options,
      errors: [{ messageId: "outsideModule" }],
    },
    {
      code: 'const a = ["status", "--json"]',
      filename: outside,
      options,
      errors: [{ messageId: "outsideModule" }],
    },
  ],
});
