export const ORCA_COMMANDS = {
  status: ["status", "--json"],
  ps: ["worktree", "ps", "--agent-wait", "--json"],
  agents: ["agent", "list", "--json"],
} as const;

export type OrcaCommand = keyof typeof ORCA_COMMANDS;
