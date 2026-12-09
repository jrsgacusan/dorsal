import { ArrowUpRight, ChevronUp, Settings2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import {
  GROUP_ORDER,
  type AgentRow,
  type AgentState,
  type AgentsView,
  type OpenResult,
} from "../../../shared/agents";
import type { Layout } from "../../../shared/layout";
import { markKind, StateMark } from "@/components/StateMark";
import { Button } from "@/components/ui/button";
import { relativeTime } from "@/lib/relativeTime";
import { countStates } from "@/lib/summary";

const FADE =
  "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150 ease-out motion-reduce:transition-none";

const HEADER_HEIGHT = 44;
const CAPSULE_INSET = 16;

const GROUP_LABEL: Record<AgentState, string> = {
  "needs-you": "Needs you",
  working: "Working",
  done: "Done",
};

const STATE_WORDS: Record<AgentState, string> = {
  "needs-you": "needs you",
  working: "working",
  done: "done",
};

function bodyMaxHeight(layout: Layout): number {
  const inset = layout.anchor === "corner" ? CAPSULE_INSET : 0;
  return Math.max(0, layout.maxHeight - HEADER_HEIGHT - inset);
}

function Row({
  agent,
  now,
  onOpen,
}: {
  agent: AgentRow;
  now: number;
  onOpen: (terminal: string) => Promise<OpenResult>;
}) {
  const id = useId();
  const [opening, setOpening] = useState<{ pending: boolean; error: string | null }>({
    pending: false,
    error: null,
  });
  const inFlight = useRef(false);
  const terminal = agent.terminal;

  async function open() {
    if (!terminal || inFlight.current) return;
    inFlight.current = true;
    setOpening((current) => ({ ...current, pending: true }));
    let error: string | null = null;
    try {
      const result = await onOpen(terminal);
      if (!result.ok) error = result.message;
    } catch (thrown) {
      error = thrown instanceof Error ? thrown.message : "Unknown error";
    }
    inFlight.current = false;
    setOpening({ pending: false, error });
  }

  const time = relativeTime(agent.updatedAt, now);
  const place = [agent.repo, agent.worktree].filter(Boolean).join(" · ");
  const done = agent.state === "done";
  const labelIds = [`${id}-title`, `${id}-state`];
  if (place) labelIds.push(`${id}-place`);
  if (time) labelIds.push(`${id}-time`);
  return (
    <li
      tabIndex={0}
      aria-labelledby={labelIds.join(" ")}
      aria-describedby={agent.lastMessage ? `${id}-message` : undefined}
      className="group relative flex gap-2.5 rounded-[10px] px-3 py-2 outline-hidden hover:bg-row-hover focus-visible:bg-row-hover focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <StateMark kind={markKind(agent.state, agent.failed)} className="mt-px shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span
            id={`${id}-title`}
            className={`truncate text-[13px] ${done ? "font-medium text-text-2" : "font-semibold text-text-1"}`}
          >
            {agent.title}
          </span>
          <span id={`${id}-state`} className="sr-only">
            {agent.failed ? "failed" : STATE_WORDS[agent.state]}
          </span>
          {place && (
            <span id={`${id}-place`} className="truncate font-mono text-[11px] text-text-3">
              {place}
            </span>
          )}
          <span
            id={`${id}-time`}
            className="ml-auto shrink-0 text-[11px] text-text-3 tabular-nums group-hover:invisible group-focus-within:invisible"
          >
            {time}
          </span>
        </div>
        {agent.lastMessage && (
          <p
            id={`${id}-message`}
            className={`line-clamp-2 text-[12.5px] leading-[17px] ${done ? "text-text-3" : "text-text-2"}`}
          >
            {agent.lastMessage}
          </p>
        )}
        {opening.error && terminal && (
          <p role="alert" className="m-0 flex items-center gap-2 text-[12px] text-amber">
            <span className="line-clamp-2">Couldn't open in Orca: {opening.error}</span>
            <Button
              variant="ghost"
              size="xs"
              focusableWhenDisabled
              disabled={opening.pending}
              onClick={() => void open()}
              className="text-text-1"
            >
              Retry
            </Button>
          </p>
        )}
      </div>
      <div className={`absolute top-2 right-2.5 flex items-center gap-2 ${FADE}`}>
        {!terminal && (
          <span id={`${id}-no-terminal`} className="text-[11px] text-text-3">
            No terminal yet
          </span>
        )}
        <Button
          variant="ghost"
          size="xs"
          focusableWhenDisabled
          disabled={opening.pending || !terminal}
          aria-busy={opening.pending || undefined}
          aria-label={`Open in Orca: ${agent.title}`}
          aria-describedby={terminal ? undefined : `${id}-no-terminal`}
          onClick={() => void open()}
          className="bg-quiet text-[11.5px] text-text-1 hover:bg-quiet-hover aria-disabled:text-text-3"
        >
          <ArrowUpRight aria-hidden="true" />
          Open in Orca
        </Button>
      </div>
    </li>
  );
}

function Group({
  state,
  agents,
  now,
  onOpen,
}: {
  state: AgentState;
  agents: AgentRow[];
  now: number;
  onOpen: (terminal: string) => Promise<OpenResult>;
}) {
  if (agents.length === 0) return null;
  return (
    <div>
      <h2
        className={`px-3 pt-2 pb-1 text-[11px] font-semibold tracking-wide uppercase ${state === "needs-you" ? "text-amber" : "text-text-3"}`}
      >
        {GROUP_LABEL[state]} <span className="tabular-nums">{agents.length}</span>
      </h2>
      <ul className="m-0 list-none p-0">
        {agents.map((agent) => (
          <Row key={agent.key} agent={agent} now={now} onOpen={onOpen} />
        ))}
      </ul>
    </div>
  );
}

function Message({ heading, detail }: { heading: string; detail?: string }) {
  return (
    <div className="px-4 py-5 text-[13px] text-text-2">
      <p className="m-0">{heading}</p>
      {detail && <p className="m-0 mt-1 text-[12px] text-text-3">{detail}</p>}
    </div>
  );
}

function Body({
  view,
  onOpen,
}: {
  view: AgentsView;
  onOpen: (terminal: string) => Promise<OpenResult>;
}) {
  switch (view.status) {
    case "loading":
      return <Message heading="Loading agents…" />;
    case "orca-not-running":
      if (view.message !== "Orca isn't running") {
        return <Message heading={view.message} detail="Install Orca, or set ORCA_CLI_PATH" />;
      }
      return (
        <Message heading="Orca isn't running" detail="Dorsal checks again every few seconds" />
      );
    case "error":
      return <Message heading="Can't read Orca" detail={view.message} />;
    case "ready":
      if (view.agents.length === 0) return <Message heading="No agents running in Orca" />;
      return GROUP_ORDER.map((state) => (
        <Group
          key={state}
          state={state}
          agents={view.agents.filter((agent) => agent.state === state)}
          now={view.at}
          onOpen={onOpen}
        />
      ));
  }
}

export function AgentList({
  view,
  onCollapse,
  onOpenSettings,
  onOpen,
  layout,
}: {
  view: AgentsView;
  onCollapse: () => void;
  onOpenSettings: () => void;
  onOpen: (terminal: string) => Promise<OpenResult>;
  layout: Layout;
}) {
  const corner = layout.anchor === "corner";
  const ref = useRef<HTMLElement>(null);
  const { needs } = countStates(view);

  useEffect(() => {
    ref.current?.focus();
  }, []);

  const collapseRef = useRef(onCollapse);
  collapseRef.current = onCollapse;

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      collapseRef.current();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-label="Dorsal agents"
      className={`relative mx-auto w-[400px] bg-panel text-text-1 outline-hidden backdrop-blur ${corner ? "rounded-[16px] shadow-[0_2px_6px_rgba(0,0,0,0.4),0_0_0_1px_rgba(255,255,255,0.08)]" : "rounded-b-[18px] before:absolute before:top-0 before:-left-2.5 before:size-2.5 before:bg-[radial-gradient(circle_at_0_100%,transparent_10px,#0a0a0b_10.5px)] after:absolute after:top-0 after:-right-2.5 after:size-2.5 after:bg-[radial-gradient(circle_at_100%_100%,transparent_10px,#0a0a0b_10.5px)]"}`}
    >
      <header
        className={`flex h-11 items-center gap-2 bg-tab px-3 text-[12.5px] font-medium text-text-2 ${corner ? "rounded-t-[16px]" : ""}`}
      >
        {needs > 0 ? (
          <>
            <span className="min-w-[18px] rounded-full bg-amber-counter px-1.5 text-center text-[11px] leading-[18px] font-semibold text-amber-counter-bg tabular-nums">
              {needs}
            </span>
            <span>need you</span>
          </>
        ) : (
          <span>Agents</span>
        )}
        {view.status === "ready" && (
          <span className="ml-auto text-text-3 tabular-nums">
            {view.agents.length} {view.agents.length === 1 ? "agent" : "agents"}
          </span>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Placement settings"
          onClick={onOpenSettings}
          className={`text-text-2 ${view.status === "ready" ? "" : "ml-auto"}`}
        >
          <Settings2 aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Collapse to the tab"
          onClick={onCollapse}
          className="text-text-2"
        >
          <ChevronUp aria-hidden="true" />
        </Button>
      </header>
      <div
        className={`overflow-y-auto overscroll-contain p-1.5 ${corner ? "rounded-b-[16px]" : "rounded-b-[18px]"}`}
        style={{ maxHeight: bodyMaxHeight(layout) }}
      >
        <Body view={view} onOpen={onOpen} />
      </div>
    </section>
  );
}
