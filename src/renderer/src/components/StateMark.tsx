import type { AgentState } from "../../../shared/agents";

export type MarkKind = AgentState | "failed";

export const MARK_COLOR: Record<MarkKind, string> = {
  "needs-you": "var(--color-needs)",
  "your-turn": "var(--color-turn)",
  working: "var(--color-working)",
  done: "var(--color-done)",
  failed: "var(--color-failed)",
};

export function markKind(state: AgentState, failed: boolean): MarkKind {
  return failed ? "failed" : state;
}

export function StateMark({ kind, className }: { kind: MarkKind; className?: string }) {
  const color = MARK_COLOR[kind];
  return (
    <svg
      data-mark={kind}
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <circle cx="8" cy="8" r="6.25" stroke={color} strokeWidth="1.5" />
      {kind === "needs-you" && (
        <path
          d="M6.2 6.3a1.9 1.9 0 1 1 2.7 1.7c-.6.3-.9.7-.9 1.3M8 11.2v.1"
          stroke={color}
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      )}
      {kind === "working" && (
        <path
          d="M8 1.75a6.25 6.25 0 0 1 6.25 6.25"
          stroke={color}
          strokeWidth="2.25"
          strokeLinecap="round"
        />
      )}
      {(kind === "done" || kind === "your-turn") && (
        <path
          d="M5.2 8.2l2 2 3.6-4"
          stroke={color}
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {kind === "failed" && (
        <path d="M3.6 12.4l8.8-8.8" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
      )}
    </svg>
  );
}
