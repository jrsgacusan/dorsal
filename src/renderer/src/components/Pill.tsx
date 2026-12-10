import { useContext } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { AgentsView } from "../../../shared/agents";
import type { Layout, NotchLayout } from "../../../shared/layout";
import { FADE_IN, FADE_OUT } from "../../../shared/motion";
import { Mascot } from "@/components/Mascot";
import { StateMark } from "@/components/StateMark";
import { Button } from "@/components/ui/button";
import { SkimContext } from "@/hooks/useSkim";
import type { Mood } from "@/lib/summary";
import { type PillSummary, summarize } from "@/lib/summary";

function Ring({ color, dim }: { color: string; dim?: boolean }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={dim ? "size-3.5 opacity-50" : "size-3.5"}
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
      className="size-3.5 opacity-50"
    >
      <path
        d="M5 3.9a5.5 5.5 0 1 0 6 0M8 1.75v5"
        stroke="var(--color-done)"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function PillIcon({ view, pill }: { view: AgentsView; pill: PillSummary }) {
  if (pill.needCount !== undefined) return null;
  if (view.status === "orca-not-running") return <PowerMark />;
  if (view.status === "loading") return <Ring color="var(--color-done)" dim />;
  if (pill.tone === "limited") return <StateMark kind="rate-limited" className="size-3.5" />;
  if (view.status === "error" || pill.tone === "failed")
    return <StateMark kind="failed" className="size-3.5" />;
  if (pill.tone === "blue") return <StateMark kind="working" className="size-3.5" />;
  if (view.status === "ready" && view.agents.length > 0) {
    return (
      <StateMark kind={pill.text === "Your turn" ? "your-turn" : "done"} className="size-3.5" />
    );
  }
  return <Ring color="var(--color-done)" />;
}

const BASE =
  "relative border-0 bg-transparent py-0 text-[12.5px] leading-[18px] font-medium text-text-2 hover:bg-transparent focus-visible:ring-inset";

export function Badge({ count }: { count: number }) {
  return (
    <span className="min-w-[18px] rounded-full bg-amber-counter px-1.5 text-center text-[11px] leading-[18px] font-semibold text-amber-counter-bg tabular-nums">
      {count}
    </span>
  );
}

function Counter({ pill, className }: { pill: PillSummary; className: string }) {
  return (
    <AnimatePresence initial={false}>
      {pill.needCount !== undefined && (
        <motion.span
          key="counter"
          data-slot="counter"
          className={className}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: FADE_IN.duration, ease: FADE_IN.ease } }}
          exit={{ opacity: 0, transition: FADE_OUT }}
        >
          <Badge count={pill.needCount} />
          <span className="truncate text-amber">{pill.text}</span>
        </motion.span>
      )}
    </AnimatePresence>
  );
}

function NotchPill({
  view,
  pill,
  mood,
  notch,
  ...button
}: {
  view: AgentsView;
  pill: PillSummary;
  mood: Mood;
  notch: NotchLayout;
  "aria-label": string;
  "aria-expanded": boolean;
  onClick: () => void;
  onPointerEnter: () => void;
}) {
  return (
    <Button
      {...button}
      style={{ width: notch.width, height: notch.height + notch.chin }}
      className={`${BASE} mx-auto block px-0`}
    >
      <span
        aria-hidden="true"
        data-slot="housing"
        style={{ height: notch.height }}
        className="block"
      />
      <span
        data-slot="chin"
        style={{ height: notch.chin }}
        className="flex items-center gap-1.5 px-2"
      >
        <Mascot mood={mood} surface="pill" size={24} />
        <PillIcon view={view} pill={pill} />
        <Counter pill={pill} className="flex min-w-0 items-center gap-1.5" />
        {pill.needCount === undefined && <span className="truncate">{pill.text}</span>}
      </span>
    </Button>
  );
}

export function Pill({
  view,
  expanded,
  onToggle,
  layout,
}: {
  view: AgentsView;
  expanded: boolean;
  onToggle: () => void;
  layout: Layout;
}) {
  const { sentence, pill, mood } = summarize(view);
  const { greet } = useContext(SkimContext);
  const dimmed = pill.tone === "dim";
  const label = `Dorsal: ${sentence}. ${expanded ? "Hide" : "Show"} agents`;
  if (layout.shape === "notch" && layout.notch) {
    return (
      <NotchPill
        view={view}
        pill={pill}
        mood={mood}
        notch={layout.notch}
        aria-label={label}
        aria-expanded={expanded}
        onClick={onToggle}
        onPointerEnter={greet}
      />
    );
  }
  return (
    <Button
      aria-label={label}
      aria-expanded={expanded}
      onClick={onToggle}
      onPointerEnter={greet}
      className={`${BASE} mx-auto flex h-[34px] min-w-[176px] max-w-[288px] justify-center gap-2 pr-3 pl-2.5 ${dimmed ? "text-text-3" : ""}`}
    >
      <Mascot mood={mood} surface="pill" />
      <PillIcon view={view} pill={pill} />
      <Counter pill={pill} className="flex min-w-0 items-center gap-2" />
      {pill.needCount === undefined && <span className="truncate">{pill.text}</span>}
      {pill.workingText !== undefined && (
        <span className="truncate text-text-3">{pill.workingText}</span>
      )}
    </Button>
  );
}
