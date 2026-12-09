export const ORCA_COMMANDS = {
  status: ["status", "--json"],
  ps: ["worktree", "ps", "--agent-wait", "--json"],
  agents: ["agent", "list", "--json"],
} as const;

export type OrcaCommand = keyof typeof ORCA_COMMANDS;

export function switchTerminalArgs(handle: string): readonly string[] {
  return ["terminal", "switch", "--terminal", handle, "--json"];
}

export const RAISE_ORCA = { file: "/usr/bin/open", args: ["-b", "com.stablyai.orca"] } as const;
