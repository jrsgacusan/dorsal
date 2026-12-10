import { defineRule } from "@oxlint/plugins";
import type { ESTree } from "@oxlint/plugins";

const ORCA_TOP_LEVEL = new Set([
  "open",
  "serve",
  "status",
  "agent",
  "worktree",
  "terminal",
  "repo",
  "plugin",
  "hooks",
  "orchestration",
  "account",
  "automations",
  "file",
  "chat",
  "project",
  "skills",
  "artifacts",
  "environment",
  "host",
  "mcp",
  "reference",
  "search",
  "workspace",
  "ports",
  "vm",
  "bot",
  "slack",
  "gmail",
  "calendar",
  "drive",
  "docs",
  "sheets",
  "diagnostics",
  "agent-context",
  "claude-teams",
]);

const BANNED_VERBS = new Set(["launch", "create", "rm", "hooks", "install"]);
const READ_FLAGS = new Set(["--read", "--unread"]);
const WHOLE_TAB_FLAGS = new Set(["--tab", "--all", "--worktree"]);
const CHILD_PROCESS_SOURCES = new Set(["node:child_process", "child_process"]);
const VALUE_PARENTS = new Set([
  "VariableDeclarator",
  "AssignmentExpression",
  "ArrayExpression",
  "ReturnStatement",
]);

const SPAWN_CALLS = new Set([
  "execFile",
  "execFileSync",
  "spawn",
  "spawnSync",
  "exec",
  "execSync",
  "fork",
]);

function isSpawnCall(node: ESTree.Node | null | undefined): boolean {
  if (node?.type !== "CallExpression") return false;
  const callee = node.callee;
  if (callee.type === "Identifier") return SPAWN_CALLS.has(callee.name);
  if (callee.type === "MemberExpression" && callee.property.type === "Identifier") {
    return SPAWN_CALLS.has(callee.property.name);
  }
  return false;
}

function staticString(node: ESTree.Node | undefined | null): string | undefined {
  if (!node) return undefined;
  if (node.type === "Literal" && typeof node.value === "string") return node.value;
  if (node.type === "TemplateLiteral" && node.expressions.length === 0) {
    return node.quasis[0]?.value.cooked ?? undefined;
  }
  return undefined;
}

function staticPrefix(node: ESTree.Node | undefined | null): string | undefined {
  if (node?.type === "TemplateLiteral") return node.quasis[0]?.value.cooked ?? undefined;
  return staticString(node);
}

function isOrcaCommand(elements: ReadonlyArray<ESTree.Node | null>): boolean {
  const first = staticString(elements[0]);
  if (first === undefined || !ORCA_TOP_LEVEL.has(first)) return false;
  if (first === "status") {
    const flag = staticString(elements[1]);
    return flag !== undefined && flag.startsWith("--");
  }
  return true;
}

function isAllowlisted(elements: ReadonlyArray<ESTree.Node | null>): boolean {
  const first = staticString(elements[0]);
  const second = staticString(elements[1]);
  if (first === "status") return true;
  if (first === "account")
    return (
      second === "list" &&
      elements.length === 5 &&
      staticString(elements[2]) === "--agent" &&
      staticString(elements[3]) === "claude" &&
      staticString(elements[4]) === "--json"
    );
  if (first === "worktree") return second === "ps";
  if (first === "agent") return second === "list" || second === "read" || second === "show";
  if (first === "terminal")
    return (
      second === "switch" ||
      second === "send" ||
      second === "read" ||
      second === "rename" ||
      second === "close"
    );
  return false;
}

function isWorktreeTerminalLookup(elements: ReadonlyArray<ESTree.Node | null>): boolean {
  return (
    elements.length === 5 &&
    staticString(elements[0]) === "terminal" &&
    staticString(elements[1]) === "list" &&
    staticString(elements[2]) === "--worktree" &&
    elements[3] != null &&
    elements[3].type !== "SpreadElement" &&
    !staticString(elements[3])?.startsWith("--") &&
    staticString(elements[4]) === "--json"
  );
}

function looksLikeOrcaBinary(value: string): boolean {
  return value.endsWith("/orca") || value.includes("Orca.app/");
}

export const orcaCommandBoundary = defineRule({
  meta: {
    type: "problem",
    messages: {
      outsideModule: "Orca commands and binary paths belong in the Orca module, not here.",
      childProcessOutsideModule:
        "Only the Orca module and the system module may import child_process.",
      deepImport: "Import the Orca module through its index, not a file inside it.",
      notAllowlisted:
        "Allowed commands are status, worktree ps, agent list/read/show, account list --agent claude --json, terminal list --worktree, and single-terminal read/switch/send/rename/close.",
      bannedVerb: "The Orca module never uses launch, create, rm, hooks or install.",
      markRead: "Dorsal never changes Orca's own unread flag.",
      wholeTab: "Dorsal closes one terminal pane only, never a whole tab or workspace.",
    },
    schema: [
      {
        type: "object",
        properties: {
          moduleDir: { type: "string" },
          processModuleDirs: { type: "array", items: { type: "string" } },
        },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const option = context.options[0] as
      | { moduleDir?: string; processModuleDirs?: string[] }
      | undefined;
    const dir = option?.moduleDir ?? "src/main/orca/";
    const processDirs = option?.processModuleDirs ?? ["src/main/system/"];
    const filename = context.filename.replaceAll("\\", "/");
    const inDir = (candidate: string) =>
      filename.startsWith(candidate) || filename.includes(`/${candidate}`);
    const inModule = inDir(dir);
    const inProcessModule = processDirs.some(inDir);
    const moduleSources = new WeakSet<ESTree.Node>();

    function checkSource(node: ESTree.Node, source: ESTree.Node | null | undefined) {
      const value = staticString(source);
      if (value === undefined || !source) return;
      moduleSources.add(source);
      if (inModule) return;
      if (CHILD_PROCESS_SOURCES.has(value)) {
        if (inProcessModule) return;
        context.report({ messageId: "childProcessOutsideModule", node });
        return;
      }
      if (/(^|\/)orca\/[^/]+/.test(value)) context.report({ messageId: "deepImport", node });
    }

    function checkString(node: ESTree.Node) {
      if (moduleSources.has(node)) return;
      const parentType = node.parent?.type;
      if (!inModule && staticPrefix(node)?.startsWith("orca ")) {
        context.report({ messageId: "outsideModule", node });
        return;
      }
      const value = staticString(node);
      if (value === undefined) return;
      if (inModule) {
        if (BANNED_VERBS.has(value) && parentType !== "ArrayExpression") {
          context.report({ messageId: "bannedVerb", node });
        }
        return;
      }
      const isPath = looksLikeOrcaBinary(value);
      const isBareName =
        value === "orca" &&
        ((parentType !== undefined && VALUE_PARENTS.has(parentType)) || isSpawnCall(node.parent));
      if (isPath || isBareName) context.report({ messageId: "outsideModule", node });
    }

    return {
      ImportDeclaration(node) {
        checkSource(node, node.source);
      },
      ExportNamedDeclaration(node) {
        checkSource(node, node.source);
      },
      ExportAllDeclaration(node) {
        checkSource(node, node.source);
      },
      ImportExpression(node) {
        checkSource(node, node.source);
      },
      Literal: checkString,
      TemplateLiteral: checkString,
      ArrayExpression(node) {
        const elements = node.elements as ReadonlyArray<ESTree.Node | null>;
        if (!isOrcaCommand(elements)) return;
        if (elements.some((element) => READ_FLAGS.has(staticString(element) ?? ""))) {
          context.report({ messageId: "markRead", node });
          return;
        }
        const terminalLookup = isWorktreeTerminalLookup(elements);
        if (
          !terminalLookup &&
          elements.some((element) => WHOLE_TAB_FLAGS.has(staticString(element) ?? ""))
        ) {
          context.report({ messageId: "wholeTab", node });
          return;
        }
        if (!inModule) {
          context.report({ messageId: "outsideModule", node });
          return;
        }
        if (!terminalLookup && !isAllowlisted(elements))
          context.report({ messageId: "notAllowlisted", node });
      },
    };
  },
});
