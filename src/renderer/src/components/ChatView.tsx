import { ArrowUpRight, ChevronLeft } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type {
  AgentRow,
  ChatTurn,
  ChatView as ChatViewState,
  OpenResult,
} from "../../../shared/agents";
import type { Layout } from "../../../shared/layout";
import { FADE_IN, INSTANT, OPEN_SPRING } from "../../../shared/motion";
import { bodyMaxHeight, GROUP_LABEL } from "@/components/AgentList";
import { ChatMarkdown } from "@/components/ChatMarkdown";
import { markKind, StateMark } from "@/components/StateMark";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { useStickToBottom } from "@/hooks/useStickToBottom";

const HEADER_EXTRA = 8;

function hash(text: string): string {
  let value = 5381;
  for (let index = 0; index < text.length; index += 1) {
    value = ((value << 5) + value + text.charCodeAt(index)) | 0;
  }
  return (value >>> 0).toString(36);
}

export function turnKeys(turns: ChatTurn[]): string[] {
  const seen = new Map<string, number>();
  return turns.map((turn) => {
    const base = `${turn.role}:${hash(turn.text)}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return `${base}:${count}`;
  });
}

export function retainTurns(shown: ChatTurn[], next: ChatTurn[]): ChatTurn[] {
  const first = turnKeys(next)[0];
  if (first === undefined) return next;
  const shared = turnKeys(shown).indexOf(first);
  if (shared <= 0) return next;
  return [...shown.slice(0, shared), ...next];
}

function scrollSignature(view: ChatViewState): string {
  if (view.status !== "ready") return view.status;
  const lastKey = turnKeys(view.turns).at(-1) ?? "";
  const lastText = view.turns.at(-1)?.text.length ?? 0;
  return `${view.turns.length}:${lastKey}:${lastText}`;
}

function Note({ heading, detail }: { heading: string; detail?: string }) {
  return (
    <div className="px-4 py-5 text-[13px] text-text-2">
      <p className="m-0">{heading}</p>
      {detail && <p className="m-0 mt-1 text-[12px] text-text-3">{detail}</p>}
    </div>
  );
}

function Turn({
  turn,
  animate,
  instant,
  onLink,
}: {
  turn: ChatTurn;
  animate: boolean;
  instant: boolean;
  onLink: (url: string) => void;
}) {
  return (
    <motion.div
      data-turn={turn.role}
      initial={animate ? { opacity: 0, y: 4 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={instant ? INSTANT : { duration: FADE_IN.duration, ease: FADE_IN.ease }}
      className={turn.role === "user" ? "flex justify-end" : "flex flex-col gap-1"}
    >
      {turn.role === "user" ? (
        <div
          data-slot="bubble"
          className="max-w-[300px] rounded-[12px_12px_4px_12px] bg-[#26272D] px-3 py-2 text-[13px]"
        >
          <ChatMarkdown text={turn.text} onLink={onLink} />
        </div>
      ) : (
        <>
          <span className="text-[11px] font-semibold text-text-3">Agent</span>
          <ChatMarkdown text={turn.text} onLink={onLink} />
        </>
      )}
    </motion.div>
  );
}

function Turns({
  view,
  atBottom,
  instant,
  onLink,
}: {
  view: Extract<ChatViewState, { status: "ready" }>;
  atBottom: boolean;
  instant: boolean;
  onLink: (url: string) => void;
}) {
  const shown = useRef<ChatTurn[]>(view.turns);
  const turns = atBottom ? view.turns : retainTurns(shown.current, view.turns);
  const keys = turnKeys(turns);
  const seen = useRef<Set<string> | null>(null);
  const previous = seen.current;
  useEffect(() => {
    seen.current = new Set(keys);
    shown.current = turns;
  });
  return (
    <div role="log" className="flex flex-col gap-3 px-3 pt-1 pb-3">
      {view.limited && (
        <p className="m-0 text-center text-[11px] text-text-3">
          Last 20 messages · the full history is in Orca
        </p>
      )}
      {turns.map((turn, index) => {
        const key = keys[index] ?? String(index);
        return (
          <Turn
            key={key}
            turn={turn}
            animate={previous !== null && !previous.has(key) && atBottom}
            instant={instant}
            onLink={onLink}
          />
        );
      })}
    </div>
  );
}

function Body({
  view,
  atBottom,
  instant,
  onLink,
}: {
  view: ChatViewState;
  atBottom: boolean;
  instant: boolean;
  onLink: (url: string) => void;
}) {
  switch (view.status) {
    case "loading":
      return <Note heading="Loading conversation…" />;
    case "orca-not-running":
      return <Note heading={view.message} />;
    case "error":
      return <Note heading="Can't read this conversation" detail={view.message} />;
    case "ready":
      if (view.turns.length === 0) return <Note heading="No messages yet" />;
      return <Turns view={view} atBottom={atBottom} instant={instant} onLink={onLink} />;
  }
}

export function ChatView({
  agent,
  view,
  layout,
  layoutId,
  onBack,
  onOpen,
  onLink,
}: {
  agent: AgentRow;
  view: ChatViewState;
  layout: Layout;
  layoutId: string;
  onBack: () => void;
  onOpen: (terminal: string) => Promise<OpenResult>;
  onLink: (url: string) => void;
}) {
  const reduceMotion = usePrefersReducedMotion();
  const ref = useRef<HTMLElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const { atBottom, onScroll } = useStickToBottom(viewport, scrollSignature(view));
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

  useEffect(() => {
    ref.current?.focus();
  }, []);

  const backRef = useRef(onBack);
  backRef.current = onBack;

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      backRef.current();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const place = [agent.repo, agent.worktree].filter(Boolean).join(" · ");
  const stateWord = agent.failed ? "Failed" : GROUP_LABEL[agent.state];

  return (
    <motion.section
      ref={ref}
      layoutId={layoutId}
      transition={reduceMotion ? INSTANT : OPEN_SPRING}
      tabIndex={-1}
      aria-label={`Chat with ${agent.title}`}
      className="relative mx-auto w-[400px] text-text-1 outline-hidden"
    >
      <header className="flex h-[52px] items-center gap-1 px-1">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Back to all agents"
          onClick={onBack}
          className="size-11 text-text-2"
        >
          <ChevronLeft aria-hidden="true" />
        </Button>
        <div className="min-w-0 flex-1">
          <h2 className="m-0 truncate text-[13px] font-semibold text-text-1">{agent.title}</h2>
          <p className="m-0 flex items-center gap-1.5 truncate text-[11px] text-text-3">
            <StateMark kind={markKind(agent.state, agent.failed)} className="size-3 shrink-0" />
            <span>{stateWord}</span>
            {place && <span className="truncate font-mono">· {place}</span>}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2 pr-2">
          {!terminal && (
            <span id="chat-no-terminal" className="text-[11px] text-text-3">
              No terminal yet
            </span>
          )}
          <Button
            variant="ghost"
            size="xs"
            focusableWhenDisabled
            disabled={opening.pending || !terminal}
            aria-busy={opening.pending || undefined}
            aria-describedby={terminal ? undefined : "chat-no-terminal"}
            onClick={() => void open()}
            className="bg-quiet text-[11.5px] text-text-1 hover:bg-quiet-hover aria-disabled:text-text-3"
          >
            <ArrowUpRight aria-hidden="true" />
            Open in Orca
          </Button>
        </div>
      </header>
      {opening.error && terminal && (
        <p role="alert" className="m-0 px-3 pb-1 text-[12px] text-amber">
          Couldn't open in Orca: {opening.error}
        </p>
      )}
      <ScrollArea
        viewportRef={viewport}
        onViewportScroll={onScroll}
        style={{ maxHeight: Math.max(0, bodyMaxHeight(layout) - HEADER_EXTRA) }}
      >
        <Body view={view} atBottom={atBottom} instant={reduceMotion} onLink={onLink} />
      </ScrollArea>
    </motion.section>
  );
}
