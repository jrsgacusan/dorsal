export type AgentState = "needs-you" | "your-turn" | "working" | "rate-limited" | "done";

export type AgentRow = {
  key: string;
  state: AgentState;
  failed: boolean;
  rateLimit?: { message: string | null; source?: "shared-account" };
  title: string;
  repo: string;
  worktree: string;
  lastMessage: string;
  updatedAt: number | null;
  terminal: string | null;
  openPane?: { worktreeId: string; paneKey: string };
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

export type DiffLine = {
  kind: "add" | "del" | "ctx" | "gap";
  text: string;
  line: number | null;
};

export type ChatStep =
  | { kind: "thinking"; text: string }
  | {
      kind: "tool";
      name: string;
      title: string;
      detail: string | null;
      output: string | null;
      error: boolean;
      pending: boolean;
      file: string | null;
      diff: DiffLine[] | null;
    };

export type ChatEntry =
  | { kind: "user"; text: string; at: number | null }
  | { kind: "agent"; text: string; at: number | null }
  | { kind: "work"; steps: ChatStep[]; ms: number | null };

export type ChatSource = "claude" | "codex" | "orca";

export type ChatView =
  | { status: "loading" }
  | {
      status: "ready";
      turns: ChatTurn[];
      limited: boolean;
      at: number;
      rich?: { source: ChatSource; entries: ChatEntry[] };
    }
  | { status: "orca-not-running"; message: string }
  | { status: "error"; message: string };

export type OpenResult = { ok: true } | { ok: false; message: string };

export type RenameResult = { ok: true } | { ok: false; message: string };

export type CloseResult = { ok: true } | { ok: false; message: string };

export type ReplyResult = { ok: true } | { ok: false; reason: "menu" | "failed"; message: string };

export const GROUP_ORDER: readonly AgentState[] = [
  "needs-you",
  "your-turn",
  "working",
  "rate-limited",
  "done",
];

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
