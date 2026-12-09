import { ChevronUp } from "lucide-react";
import type { AgentRow } from "../../../shared/agents";
import { Badge, Mascot } from "@/components/Pill";
import { StateMark } from "@/components/StateMark";
import { Button } from "@/components/ui/button";
import { relativeTime } from "@/lib/relativeTime";

export function Nudge({
  agent,
  count,
  now,
  onShow,
  onDismiss,
}: {
  agent: AgentRow;
  count: number;
  now: number;
  onShow: () => void;
  onDismiss: () => void;
}) {
  const place = [agent.repo, agent.worktree].filter(Boolean).join(" · ");
  const time = relativeTime(agent.updatedAt, now);
  return (
    <section aria-label="Dorsal nudge" className="relative mx-auto w-[380px] text-text-1">
      <header className="flex h-11 items-center gap-2 px-3 text-[12.5px] font-medium">
        <Mascot />
        <Badge count={count} />
        <span className="text-amber">{count === 1 ? "needs you" : "need you"}</span>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Dismiss"
          onClick={onDismiss}
          className="ml-auto text-text-2"
        >
          <ChevronUp aria-hidden="true" />
        </Button>
      </header>
      <div className="flex gap-2.5 px-3 pb-3">
        <StateMark kind="needs-you" className="mt-px shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <span className="truncate text-[13px] font-semibold text-text-1">{agent.title}</span>
            {place && <span className="truncate font-mono text-[11px] text-text-3">{place}</span>}
            {time && (
              <span className="ml-auto shrink-0 text-[11px] text-text-3 tabular-nums">{time}</span>
            )}
          </div>
          {agent.lastMessage && (
            <p className="m-0 line-clamp-3 text-[12.5px] leading-[17px] text-text-2 select-text">
              {agent.lastMessage}
            </p>
          )}
          <Button
            variant="ghost"
            size="xs"
            onClick={onShow}
            className="mt-2 bg-quiet text-[11.5px] text-text-1 hover:bg-quiet-hover"
          >
            Show in list
          </Button>
        </div>
      </div>
    </section>
  );
}
