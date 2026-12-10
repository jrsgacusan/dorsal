import { ArrowUpRight, ChevronUp } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import type { AgentRow, OpenResult } from "../../../shared/agents";
import { Mascot } from "@/components/Mascot";
import { Badge } from "@/components/Pill";
import { ReplyBox } from "@/components/ReplyBox";
import { StateMark } from "@/components/StateMark";
import { Button } from "@/components/ui/button";
import { MessagePreview } from "@/components/MessagePreview";
import { plainText } from "@/lib/plainText";
import { relativeTime } from "@/lib/relativeTime";
import type { ReplyStore } from "@/lib/replies";
import { orcaOpenTarget } from "@/lib/summary";

export function Nudge({
  agent,
  count,
  now,
  onShow,
  onDismiss,
  replies,
  keyboard,
  onOpen,
}: {
  agent: AgentRow;
  count: number;
  now: number;
  onShow: () => void;
  onDismiss: () => void;
  replies: ReplyStore;
  keyboard: (take: boolean) => void;
  onOpen: (terminal: string) => Promise<OpenResult>;
}) {
  const [opening, setOpening] = useState<{ pending: boolean; error: string | null }>({
    pending: false,
    error: null,
  });
  const inFlight = useRef(false);
  const preview = useMemo(() => plainText(agent.lastMessage), [agent.lastMessage]);
  const terminal = agent.terminal;
  const openTarget = orcaOpenTarget(agent);
  const menu = agent.menu;

  async function open() {
    if (!openTarget || inFlight.current) return;
    inFlight.current = true;
    setOpening((current) => ({ ...current, pending: true }));
    let error: string | null = null;
    try {
      const result = await onOpen(openTarget);
      if (!result.ok) error = result.message;
    } catch (thrown) {
      error = thrown instanceof Error ? thrown.message : "Unknown error";
    }
    inFlight.current = false;
    setOpening({ pending: false, error });
  }

  if (agent.state !== "needs-you") return null;
  const place = [agent.repo, agent.worktree].filter(Boolean).join(" · ");
  const time = relativeTime(agent.updatedAt, now);
  return (
    <section aria-label="Dorsal nudge" className="relative mx-auto w-[380px] text-text-1">
      <header className="flex h-11 items-center gap-2 px-3 text-[12.5px] font-medium">
        <Mascot mood="needs-you" surface="nudge" />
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
          {preview && (
            <MessagePreview
              text={preview}
              needsYou
              clamp="line-clamp-3"
              className="m-0 text-[12.5px] leading-[17px] text-text-2 select-text"
            />
          )}
          <div className="mt-2.5">
            {menu ? (
              <div className="flex items-center gap-2">
                <p className="m-0 min-w-0 flex-1 text-[11px] text-text-3">
                  Menus are answered in Orca
                </p>
                <Button
                  size="sm"
                  disabled={opening.pending || !openTarget}
                  aria-busy={opening.pending || undefined}
                  onClick={() => void open()}
                  className="bg-primary text-[12px] text-primary-foreground hover:bg-primary/85"
                >
                  <ArrowUpRight aria-hidden="true" />
                  Answer in Orca
                </Button>
              </div>
            ) : terminal ? (
              <ReplyBox
                agentKey={agent.key}
                title={agent.title}
                store={replies}
                keyboard={keyboard}
                hint="Enter sends to this agent"
                receipt
                onAnswer={() => void open()}
              />
            ) : null}
            {opening.error && (
              <p role="alert" className="m-0 mt-1 text-[12px] text-amber">
                Couldn't open in Orca: {opening.error}
              </p>
            )}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <Button
              variant="ghost"
              size="xs"
              onClick={onShow}
              className="bg-quiet text-[11.5px] text-text-1 hover:bg-quiet-hover"
            >
              Show in list
            </Button>
            {openTarget && !menu && (
              <Button
                variant="ghost"
                size="xs"
                disabled={opening.pending}
                aria-busy={opening.pending || undefined}
                onClick={() => void open()}
                className="bg-quiet text-[11.5px] text-text-1 hover:bg-quiet-hover"
              >
                <ArrowUpRight aria-hidden="true" />
                Show in Orca
              </Button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
