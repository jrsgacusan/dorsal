import type { AgentsView } from "../../../shared/agents";
import { StateMark } from "@/components/StateMark";
import { Button } from "@/components/ui/button";
import { type PillSummary, summarize } from "@/lib/summary";

function Ring({ color, dim }: { color: string; dim?: boolean }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={dim ? "opacity-50" : undefined}
    >
      <circle cx="8" cy="8" r="6.25" stroke={color} strokeWidth="1.5" />
    </svg>
  );
}

function PowerMark() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className="opacity-50"
    >
      <path
        d="M5 3.9a5.5 5.5 0 1 0 6 0M8 1.75v5"
        stroke="#71747D"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function PillIcon({ view, pill }: { view: AgentsView; pill: PillSummary }) {
  if (pill.needCount !== undefined) return null;
  if (view.status === "orca-not-running") return <PowerMark />;
  if (view.status === "loading") return <Ring color="#71747D" dim />;
  if (view.status === "error") return <Ring color="#F5B544" />;
  if (pill.tone === "blue") return <StateMark kind="working" className="size-3.5" />;
  if (view.status === "ready" && view.agents.length > 0) {
    return <StateMark kind="done" className="size-3.5" />;
  }
  return <Ring color="#71747D" />;
}

export function Pill({
  view,
  expanded,
  onToggle,
}: {
  view: AgentsView;
  expanded: boolean;
  onToggle: () => void;
}) {
  const { sentence, pill } = summarize(view);
  const dimmed = pill.tone === "dim";
  return (
    <Button
      aria-label={`Dorsal: ${sentence}. ${expanded ? "Hide" : "Show"} agents`}
      aria-expanded={expanded}
      onClick={onToggle}
      className={`relative mx-auto h-[34px] min-w-[176px] max-w-[288px] justify-center gap-2 rounded-t-none rounded-b-[16px] border-0 bg-tab py-0 pr-3 pl-2.5 text-[12.5px] leading-[18px] font-medium text-text-2 hover:bg-tab before:absolute before:top-0 before:-left-2.5 before:size-2.5 before:bg-[radial-gradient(circle_at_0_100%,transparent_10px,#0a0a0b_10.5px)] after:absolute after:top-0 after:-right-2.5 after:size-2.5 after:bg-[radial-gradient(circle_at_100%_100%,transparent_10px,#0a0a0b_10.5px)] ${dimmed ? "text-text-3" : ""}`}
    >
      <span
        data-slot="mascot"
        className="size-[22px] shrink-0 rounded-md border border-dashed border-white/40 bg-white/[0.04]"
      />
      <PillIcon view={view} pill={pill} />
      {pill.needCount !== undefined && (
        <span className="min-w-[18px] rounded-full bg-amber-counter px-1.5 text-center text-[11px] leading-[18px] font-semibold text-amber-counter-bg tabular-nums">
          {pill.needCount}
        </span>
      )}
      <span className="truncate">{pill.text}</span>
      {pill.workingText !== undefined && (
        <span className="truncate text-text-3">{pill.workingText}</span>
      )}
    </Button>
  );
}
