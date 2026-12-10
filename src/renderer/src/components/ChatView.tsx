import { ArrowUpRight, ChevronLeft, Pencil } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type {
  AgentRow,
  ChatTurn,
  ChatView as ChatViewState,
  OpenResult,
  RenameResult,
} from "../../../shared/agents";
import type { Layout } from "../../../shared/layout";
import { FADE_IN, INSTANT } from "../../../shared/motion";
import { bodyMaxHeight, GROUP_LABEL } from "@/components/AgentList";
import { ChatMarkdown } from "@/components/ChatMarkdown";
import { RenameField } from "@/components/RenameField";
import { RichChat } from "@/components/RichChat";
import { MenuAnswers, showsMenu } from "@/components/MenuAnswers";
import { markKind, StateMark } from "@/components/StateMark";
import { Button } from "@/components/ui/button";
import { REPLY_BAR_MAX, ReplyBox, ReplyReceipt } from "@/components/ReplyBox";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { MenuControl } from "@/hooks/useMenu";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { useRename } from "@/hooks/useRename";
import { useReply } from "@/hooks/useReply";
import { useStickToBottom } from "@/hooks/useStickToBottom";
import type { Outgoing, ReplyStore } from "@/lib/replies";
import { orcaOpenTarget } from "@/lib/summary";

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

export function matchingTurns(turns: ChatTurn[], text: string): number {
  const wanted = text.trim();
  return turns.filter((turn) => turn.role === "user" && turn.text.trim() === wanted).length;
}

export function confirmedBy(view: ChatViewState, outgoing: Outgoing, baseline: number): boolean {
  if (outgoing.status !== "delivered" || view.status !== "ready") return false;
  if (view.at <= outgoing.sentAt) return false;
  return matchingTurns(view.turns, outgoing.text) > baseline;
}

function scrollSignature(view: ChatViewState, outgoing: Outgoing | null): string {
  const sent = outgoing ? `:${outgoing.id}:${outgoing.status}` : "";
  if (view.status !== "ready") return `${view.status}${sent}`;
  if (view.rich) {
    const last = view.rich.entries.at(-1);
    const size = last ? JSON.stringify(last).length : 0;
    return `rich:${view.rich.entries.length}:${size}${sent}`;
  }
  const lastKey = turnKeys(view.turns).at(-1) ?? "";
  const lastText = view.turns.at(-1)?.text.length ?? 0;
  return `${view.turns.length}:${lastKey}:${lastText}${sent}`;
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
          className="max-w-[300px] rounded-[12px_12px_4px_12px] bg-you px-3 py-2 text-[13px]"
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

type Sent = {
  outgoing: Outgoing;
  confirmed: boolean;
  onRetry?: () => void;
  onAnswer?: () => void;
};

function Receipt({ sent }: { sent: Sent }) {
  return (
    <div data-slot="receipt" className="flex justify-end pt-1.5">
      {sent.outgoing.status === "failed" && !sent.onRetry ? (
        <span role="status" className="text-[11px] text-text-3">
          Not sent
        </span>
      ) : (
        <ReplyReceipt
          outgoing={sent.outgoing}
          onRetry={() => sent.onRetry?.()}
          onAnswer={sent.onAnswer}
        />
      )}
    </div>
  );
}

function receiptIndex(turns: ChatTurn[], sent: Sent | null): number {
  if (!sent?.confirmed) return -1;
  const wanted = sent.outgoing.text.trim();
  return turns.findLastIndex((turn) => turn.role === "user" && turn.text.trim() === wanted);
}

function OutgoingBubble({
  sent,
  instant,
  onLink,
}: {
  sent: Sent;
  instant: boolean;
  onLink: (url: string) => void;
}) {
  return (
    <div data-slot="outgoing">
      <Turn
        turn={{ role: "user", text: sent.outgoing.text }}
        animate={!instant}
        instant={instant}
        onLink={onLink}
      />
      <Receipt sent={sent} />
    </div>
  );
}

function Turns({
  view,
  atBottom,
  instant,
  onLink,
  sent,
}: {
  view: Extract<ChatViewState, { status: "ready" }>;
  atBottom: boolean;
  instant: boolean;
  onLink: (url: string) => void;
  sent: Sent | null;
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
  const receiptAt = receiptIndex(turns, sent);
  if (view.rich && view.rich.entries.length > 0) {
    return (
      <div role="log" data-source={view.rich.source} className="flex flex-col gap-3 px-3 pt-1 pb-3">
        <RichChat entries={view.rich.entries} onLink={onLink} />
        {sent && !sent.confirmed && (
          <OutgoingBubble sent={sent} instant={instant} onLink={onLink} />
        )}
      </div>
    );
  }
  return (
    <div role="log" className="flex flex-col gap-3 px-3 pt-1 pb-3">
      {view.limited && (
        <p className="m-0 text-center text-[11px] text-text-3">
          Last 20 messages · the full history is in Orca
        </p>
      )}
      {turns.map((turn, index) => {
        const key = keys[index] ?? String(index);
        const item = (
          <Turn
            key={key}
            turn={turn}
            animate={previous !== null && !previous.has(key) && atBottom}
            instant={instant}
            onLink={onLink}
          />
        );
        if (index !== receiptAt || !sent) return item;
        return (
          <div key={key}>
            {item}
            <Receipt sent={sent} />
          </div>
        );
      })}
      {sent && !sent.confirmed && <OutgoingBubble sent={sent} instant={instant} onLink={onLink} />}
    </div>
  );
}

function Body({
  view,
  atBottom,
  instant,
  onLink,
  sent,
}: {
  view: ChatViewState;
  atBottom: boolean;
  instant: boolean;
  onLink: (url: string) => void;
  sent: Sent | null;
}) {
  if (view.status === "ready") {
    if (!view.turns.length && !view.rich?.entries.length && !sent)
      return <Note heading="No messages yet" />;
    return <Turns view={view} atBottom={atBottom} instant={instant} onLink={onLink} sent={sent} />;
  }
  const note =
    view.status === "loading" ? (
      <Note heading="Loading conversation…" />
    ) : view.status === "orca-not-running" ? (
      <Note heading={view.message} />
    ) : (
      <Note heading="Can't read this conversation" detail={view.message} />
    );
  return (
    <>
      {note}
      {sent && (
        <div className="px-3 pb-3">
          <OutgoingBubble sent={sent} instant={instant} onLink={onLink} />
        </div>
      )}
    </>
  );
}

export function ChatView({
  agent,
  view,
  layout,
  onBack,
  onOpen,
  onLink,
  replies,
  keyboard,
  menu,
  onRename,
}: {
  agent: AgentRow;
  view: ChatViewState;
  layout: Layout;
  onBack: () => void;
  onOpen: (terminal: string) => Promise<OpenResult>;
  onLink: (url: string) => void;
  replies: ReplyStore;
  keyboard: (take: boolean) => void;
  menu?: MenuControl;
  onRename: (key: string, title: string) => Promise<RenameResult>;
}) {
  const reduceMotion = usePrefersReducedMotion();
  const ref = useRef<HTMLElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const { outgoing } = useReply(replies, agent.key);
  const terminal = agent.terminal;
  const limited = agent.state === "rate-limited";
  const canReply = Boolean(terminal) && !limited;
  const openTarget = orcaOpenTarget(agent);
  const replyHasKeyboard = useRef(false);
  const rename = useRename((title) => onRename(agent.key, title), keyboard);
  const baselines = useRef(new Map<number, number>());
  const lastTurns = useRef<ChatTurn[]>([]);
  if (outgoing && !baselines.current.has(outgoing.id)) {
    baselines.current.set(outgoing.id, matchingTurns(lastTurns.current, outgoing.text));
  }
  const sent: Sent | null = outgoing
    ? {
        outgoing,
        confirmed: confirmedBy(view, outgoing, baselines.current.get(outgoing.id) ?? 0),
        onRetry: canReply && !agent.menu ? () => void replies.retry(agent.key) : undefined,
        onAnswer: !limited && openTarget ? () => void open() : undefined,
      }
    : null;
  if (view.status === "ready") lastTurns.current = view.turns;
  const { atBottom, onScroll } = useStickToBottom(viewport, scrollSignature(view, outgoing));
  const [opening, setOpening] = useState<{ pending: boolean; error: string | null }>({
    pending: false,
    error: null,
  });
  const inFlight = useRef(false);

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

  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!terminal && rename.editing) rename.cancel();
    if ((!canReply || agent.menu) && replyHasKeyboard.current) {
      replyHasKeyboard.current = false;
      if (!rename.editing) keyboard(false);
    }
  }, [terminal, rename, canReply, agent.menu, keyboard]);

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
  const kind = markKind(agent.state, agent.failed);

  return (
    <section
      ref={ref}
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
          {terminal && rename.editing ? (
            <RenameField rename={rename} current={agent.title} />
          ) : (
            <h2
              onDoubleClick={terminal ? () => rename.start(agent.title) : undefined}
              className="m-0 truncate text-[13px] font-semibold text-text-1"
            >
              {agent.title}
            </h2>
          )}
          <p className="m-0 flex items-center gap-1.5 truncate text-[11px] text-text-3">
            <StateMark kind={kind} className="size-3 shrink-0" />
            <span>{GROUP_LABEL[kind]}</span>
            {place && <span className="truncate font-mono">· {place}</span>}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2 pr-2">
          {!terminal && (
            <span id="chat-no-terminal" className="text-[11px] text-text-3">
              {openTarget ? "Read-only" : "No terminal yet"}
            </span>
          )}
          <Button
            variant="ghost"
            size="icon-xs"
            focusableWhenDisabled
            disabled={!terminal}
            aria-label={`Rename session: ${agent.title}`}
            aria-describedby={terminal ? undefined : "chat-no-terminal"}
            onClick={() => rename.start(agent.title)}
            className="bg-quiet text-text-1 hover:bg-quiet-hover aria-disabled:text-text-3"
          >
            <Pencil aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="xs"
            focusableWhenDisabled
            disabled={opening.pending || !openTarget}
            aria-busy={opening.pending || undefined}
            aria-describedby={openTarget ? undefined : "chat-no-terminal"}
            onClick={() => void open()}
            className="bg-quiet text-[11.5px] text-text-1 hover:bg-quiet-hover aria-disabled:text-text-3"
          >
            <ArrowUpRight aria-hidden="true" />
            Open in Orca
          </Button>
        </div>
      </header>
      {opening.error && openTarget && (
        <p role="alert" className="m-0 px-3 pb-1 text-[12px] text-amber">
          Couldn't open in Orca: {opening.error}
        </p>
      )}
      <ScrollArea
        viewportRef={viewport}
        onViewportScroll={onScroll}
        style={{ maxHeight: Math.max(0, bodyMaxHeight(layout) - HEADER_EXTRA - REPLY_BAR_MAX) }}
      >
        <Body view={view} atBottom={atBottom} instant={reduceMotion} onLink={onLink} sent={sent} />
      </ScrollArea>
      {(limited || terminal || agent.menu) && (
        <div className="border-t border-text-1/8 px-3 pt-2.5 pb-3">
          {limited ? (
            <div role="status" className="text-[12px] text-text-2">
              <p className="m-0">Replies are paused until the rate limit resets.</p>
              {agent.rateLimit?.message && (
                <p className="m-0 mt-1 wrap-anywhere select-text">{agent.rateLimit.message}</p>
              )}
            </div>
          ) : terminal && agent.menu && menu && showsMenu(menu.view) ? (
            <MenuAnswers control={menu} onOpen={() => void open()} opening={opening.pending} />
          ) : agent.menu ? (
            <div className="flex items-center gap-2">
              <p className="m-0 min-w-0 flex-1 text-[11px] text-text-3">
                {menu?.view.status === "error"
                  ? `Couldn't read this menu: ${menu.view.message}`
                  : "Menus are answered in Orca"}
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
          ) : (
            <ReplyBox
              agentKey={agent.key}
              title={agent.title}
              store={replies}
              keyboard={(take) => {
                replyHasKeyboard.current = take;
                keyboard(take);
              }}
              hint={`Enter sends to ${agent.title} · Esc gives the keyboard back`}
            />
          )}
        </div>
      )}
    </section>
  );
}
