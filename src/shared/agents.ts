export type AgentState = "needs-you" | "your-turn" | "working" | "done";

export type AgentRow = {
  key: string;
  state: AgentState;
  failed: boolean;
  title: string;
  repo: string;
  worktree: string;
  lastMessage: string;
  updatedAt: number | null;
  terminal: string | null;
};

export type AgentsView =
  | { status: "loading" }
  | { status: "ready"; agents: AgentRow[]; at: number }
  | { status: "orca-not-running"; message: string }
  | { status: "error"; message: string };

export type OpenResult = { ok: true } | { ok: false; message: string };

export const GROUP_ORDER: readonly AgentState[] = ["needs-you", "your-turn", "working", "done"];

export type GroupChange = {
  key: string;
  title: string;
  lastMessage: string;
  updatedAt: number | null;
  from: AgentState | null;
  to: AgentState | null;
};
