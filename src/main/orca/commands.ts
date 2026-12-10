export const ORCA_COMMANDS = {
  status: ["status", "--json"],
  ps: ["worktree", "ps", "--agent-wait", "--json"],
  agents: ["agent", "list", "--json"],
  claudeAccounts: ["account", "list", "--agent", "claude", "--json"],
} as const;

export type OrcaCommand = keyof typeof ORCA_COMMANDS;

export const CHAT_LIMIT = 20;

export function agentReadArgs(sessionId: string): readonly string[] {
  return ["agent", "read", "--id", sessionId, "--limit", String(CHAT_LIMIT), "--json"];
}

export function agentShowArgs(sessionId: string): readonly string[] {
  return ["agent", "show", "--id", sessionId, "--json"];
}

export function switchTerminalArgs(handle: string): readonly string[] {
  return ["terminal", "switch", "--terminal", handle, "--json"];
}

export function terminalListArgs(worktreeId: string): readonly string[] {
  return ["terminal", "list", "--worktree", worktreeId, "--json"];
}

export function renameTerminalArgs(handle: string, title: string): readonly string[] {
  return ["terminal", "rename", "--terminal", handle, "--title", title, "--json"];
}

export function closeTerminalArgs(handle: string): readonly string[] {
  return ["terminal", "close", "--terminal", handle, "--json"];
}

export function replyArgs(handle: string, text: string): readonly string[] {
  return [
    "terminal",
    "send",
    "--terminal",
    handle,
    "--text",
    text,
    "--enter",
    "--wait-submit",
    "5",
    "--json",
  ];
}

export function screenReadArgs(handle: string): readonly string[] {
  return ["terminal", "read", "--terminal", handle, "--screen", "--json"];
}

export function menuKeyArgs(handle: string, key: string): readonly string[] {
  return ["terminal", "send", "--terminal", handle, "--text", key, "--json"];
}

export function menuEnterArgs(handle: string): readonly string[] {
  return ["terminal", "send", "--terminal", handle, "--enter", "--json"];
}

export const RAISE_ORCA = { file: "/usr/bin/open", args: ["-b", "com.stablyai.orca"] } as const;
