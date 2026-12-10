import { AnimatePresence, motion } from "motion/react";
import type { AgentState } from "../../../shared/agents";
import { STATE_POP, STATE_POPOUT } from "../../../shared/motion";
import { cn } from "@/lib/utils";

export type MarkKind = AgentState | "failed";

export const MARK_COLOR: Record<MarkKind, string> = {
  "needs-you": "var(--color-needs)",
  "your-turn": "var(--color-turn)",
  "rate-limited": "var(--color-failed)",
  working: "var(--color-working)",
  done: "var(--color-done)",
  failed: "var(--color-failed)",
};

export function markKind(state: AgentState, failed: boolean): MarkKind {
  return failed && state !== "rate-limited" ? "failed" : state;
}

export function StateMark({ kind, className }: { kind: MarkKind; className?: string }) {
  const color = MARK_COLOR[kind];
  return (
    <span data-slot="state-mark" className={cn("relative inline-block size-4", className)}>
      <AnimatePresence initial={false}>
        <motion.span
          key={kind}
          className="absolute inset-0"
          initial={{ opacity: 0, scale: 0.6 }}
          animate={{ opacity: 1, scale: 1, transition: STATE_POP }}
          exit={{ opacity: 0, scale: 0.8, transition: STATE_POPOUT }}
        >
          <svg
            data-mark={kind}
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
            className="size-full"
          >
            <circle
              cx="8"
              cy="8"
              r="6.25"
              stroke={color}
              strokeWidth="1.5"
              opacity={kind === "working" ? 0.35 : undefined}
            />
            {kind === "needs-you" && (
              <path
                d="M6.2 6.3a1.9 1.9 0 1 1 2.7 1.7c-.6.3-.9.7-.9 1.3M8 11.2v.1"
                stroke={color}
                strokeWidth="1.5"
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
            {kind === "rate-limited" && (
              <path
                d="M6 5.7v4.6m4-4.6v4.6"
                stroke={color}
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            )}
          </svg>
          {kind === "working" && (
            <svg
              data-part="arc"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
              className="loop-spin absolute inset-0 size-full"
            >
              <path
                d="M8 1.75a6.25 6.25 0 0 1 6.25 6.25"
                stroke={color}
                strokeWidth="2.25"
                strokeLinecap="round"
              />
            </svg>
          )}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
