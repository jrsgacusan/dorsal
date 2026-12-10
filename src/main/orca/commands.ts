export const ORCA_COMMANDS = {
  status: ["status", "--json"],
  ps: ["worktree", "ps", "--agent-wait", "--json"],
  agents: ["agent", "list", "--json"],
} as const;

export type OrcaCommand = keyof typeof ORCA_COMMANDS;

export const CHAT_LIMIT = 20;

export function agentReadArgs(sessionId: string): readonly string[] {
  return ["agent", "read", "--id", sessionId, "--limit", String(CHAT_LIMIT), "--json"];
}

export function switchTerminalArgs(handle: string): readonly string[] {
  return ["terminal", "switch", "--terminal", handle, "--json"];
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

export const RAISE_ORCA = { file: "/usr/bin/open", args: ["-b", "com.stablyai.orca"] } as const;
