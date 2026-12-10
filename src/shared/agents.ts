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
  sessionId: string | null;
  menu: boolean;
  agent: string;
};

export type AgentsView =
  | { status: "loading" }
  | { status: "ready"; agents: AgentRow[]; at: number }
  | { status: "orca-not-running"; message: string }
  | { status: "error"; message: string };

export type ChatTurn = { role: "user" | "agent"; text: string };

export type ChatView =
  | { status: "loading" }
  | { status: "ready"; turns: ChatTurn[]; limited: boolean; at: number }
  | { status: "orca-not-running"; message: string }
  | { status: "error"; message: string };

export type OpenResult = { ok: true } | { ok: false; message: string };

export type RenameResult = { ok: true } | { ok: false; message: string };

export type CloseResult = { ok: true } | { ok: false; message: string };

export type ReplyResult = { ok: true } | { ok: false; reason: "menu" | "failed"; message: string };

export const GROUP_ORDER: readonly AgentState[] = ["needs-you", "your-turn", "working", "done"];

export type GroupChange = {
  key: string;
  title: string;
  lastMessage: string;
  updatedAt: number | null;
  from: AgentState | null;
  to: AgentState | null;
};

export type MenuOption = { key: string; label: string; detail: string };

export type Menu = { question: string; options: MenuOption[]; signature: string };

export type MenuView =
  | { status: "off" }
  | { status: "none" }
  | { status: "loading" }
  | { status: "ready"; menu: Menu }
  | { status: "error"; message: string };

export type MenuPickResult =
  | { ok: true }
  | { ok: false; reason: "changed" | "off" | "failed"; message: string };
