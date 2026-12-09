import type { AgentsView } from "../../../shared/agents";
import type { Layout } from "../../../shared/layout";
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

const FILLETS =
  "before:absolute before:top-0 before:-left-2.5 before:size-2.5 before:bg-[radial-gradient(circle_at_0_100%,transparent_10px,var(--fillet)_10.5px)] after:absolute after:top-0 after:-right-2.5 after:size-2.5 after:bg-[radial-gradient(circle_at_100%_100%,transparent_10px,var(--fillet)_10.5px)]";

const BASE = "relative border-0 py-0 text-[12.5px] leading-[18px] font-medium text-text-2";

function Badge({ count }: { count: number }) {
  return (
    <span className="min-w-[18px] rounded-full bg-amber-counter px-1.5 text-center text-[11px] leading-[18px] font-semibold text-amber-counter-bg tabular-nums">
      {count}
    </span>
  );
}

function Mascot() {
  return (
    <span
      data-slot="mascot"
      className="size-[22px] shrink-0 rounded-md border border-dashed border-white/40 bg-white/[0.04]"
    />
  );
}

function NotchPill({
  view,
  pill,
  notchWidth,
  leftEar,
  rightEar,
  height,
  ...button
}: {
  view: AgentsView;
  pill: PillSummary;
  notchWidth: number;
  leftEar: number;
  rightEar: number;
  height: number;
  "aria-label": string;
  "aria-expanded": boolean;
  onClick: () => void;
}) {
  return (
    <Button
      {...button}
      style={{ width: leftEar + notchWidth + rightEar, height }}
      className={`${BASE} mx-auto block rounded-t-none rounded-b-[14px] bg-black px-0 [--fillet:#000] hover:bg-black ${FILLETS}`}
    >
      <span className="flex h-full items-center">
        <span
          data-slot="left-ear"
          style={{ width: leftEar }}
          className="flex shrink-0 items-center justify-center"
        >
          <Mascot />
        </span>
        <span
          aria-hidden="true"
          data-slot="housing"
          style={{ width: notchWidth }}
          className="shrink-0"
        />
        <span
          data-slot="right-ear"
          style={{ width: rightEar }}
          className="flex shrink-0 items-center justify-center"
        >
          {pill.needCount !== undefined ? (
            <Badge count={pill.needCount} />
          ) : (
            <PillIcon view={view} pill={pill} />
          )}
        </span>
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
  const { sentence, pill } = summarize(view);
  const dimmed = pill.tone === "dim";
  const label = `Dorsal: ${sentence}. ${expanded ? "Hide" : "Show"} agents`;
  if (layout.shape === "notch" && layout.notch) {
    return (
      <NotchPill
        view={view}
        pill={pill}
        notchWidth={layout.notch.width}
        leftEar={layout.notch.leftEar}
        rightEar={layout.notch.rightEar}
        height={layout.notch.height}
        aria-label={label}
        aria-expanded={expanded}
        onClick={onToggle}
      />
    );
  }
  const shape =
    layout.shape === "capsule"
      ? "rounded-full shadow-[0_8px_24px_rgba(0,0,0,0.45),0_0_0_1px_rgba(255,255,255,0.08)]"
      : `rounded-t-none rounded-b-[16px] ${FILLETS}`;
  return (
    <Button
      aria-label={label}
      aria-expanded={expanded}
      onClick={onToggle}
      className={`${BASE} mx-auto h-[34px] min-w-[176px] max-w-[288px] justify-center gap-2 bg-tab [--fillet:#0a0a0b] pr-3 pl-2.5 hover:bg-tab ${shape} ${dimmed ? "text-text-3" : ""}`}
    >
      <Mascot />
      <PillIcon view={view} pill={pill} />
      {pill.needCount !== undefined && <Badge count={pill.needCount} />}
      <span className="truncate">{pill.text}</span>
      {pill.workingText !== undefined && (
        <span className="truncate text-text-3">{pill.workingText}</span>
      )}
    </Button>
  );
}
