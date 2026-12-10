import { ArrowUpRight, ChevronUp, Copy, MessageCircle, Pencil, Settings2, X } from "lucide-react";
import { LayoutGroup, motion } from "motion/react";
import {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent } from "react";
import {
  GROUP_ORDER,
  type AgentRow,
  type AgentState,
  type AgentsView,
  type CloseResult,
  type OpenResult,
  type RenameResult,
} from "../../../shared/agents";
import { expandedNotchInset, type Layout } from "../../../shared/layout";
import {
  COLLAPSE_ROW_FADE,
  FADE_IN,
  INSTANT,
  OPEN_SPRING,
  collapseRowDelay,
  rowDelay,
} from "../../../shared/motion";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { useRename, type RenameControl } from "@/hooks/useRename";
import { markKind, StateMark, type MarkKind } from "@/components/StateMark";
import { RenameField } from "@/components/RenameField";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { MessagePreview } from "@/components/MessagePreview";
import { relativeTime } from "@/lib/relativeTime";
import { plainText } from "@/lib/plainText";
import { Mascot } from "./Mascot";
import { countStates, orcaOpenTarget, summarize } from "@/lib/summary";

const ROW_ACTIONS =
  "pointer-events-none absolute right-0 flex items-center gap-1.5 opacity-0 transition-opacity duration-150 ease-out group-hover:pointer-events-auto group-hover:static group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:static group-focus-within:opacity-100 motion-reduce:transition-none";

const ACTION_BUTTON =
  "bg-quiet text-[11.5px] text-text-1 hover:bg-quiet-hover aria-disabled:text-text-3";

const DOUBLE_CLICK_MS = 250;
const CONFIRM_MS = 5000;
const CLOSE_SETTLE_MS = 10000;
const STUCK_MESSAGE = "Orca still lists this agent. Check Orca";

const HEADER_HEIGHT = 44;
const CAPSULE_INSET = 16;
const SCROLL_PADDING = 12;
const SHADOW_ROOM = 24;

export const GROUP_LABEL: Record<MarkKind, string> = {
  "needs-you": "Needs you",
  "your-turn": "Your turn",
  "rate-limited": "Limit reached",
  failed: "Failed",
  working: "Working",
  done: "Done",
};

export function bodyMaxHeight(layout: Layout): number {
  const inset = layout.anchor === "corner" ? CAPSULE_INSET : expandedNotchInset(layout);
  return Math.max(0, layout.maxHeight - HEADER_HEIGHT - SCROLL_PADDING - SHADOW_ROOM - inset);
}

function reveal(item: HTMLElement) {
  const viewport = item.closest('[data-slot="scroll-viewport"]');
  if (!(viewport instanceof HTMLElement) || item.offsetParent === null) return;
  let top = item.offsetTop;
  let parent: Element | null = item.offsetParent;
  while (parent instanceof HTMLElement && parent !== viewport && viewport.contains(parent)) {
    top += parent.offsetTop;
    parent = parent.offsetParent;
  }
  if (parent !== viewport) top -= viewport.offsetTop;
  const bottom = top + item.offsetHeight;
  if (top < viewport.scrollTop) viewport.scrollTop = top;
  else if (bottom > viewport.scrollTop + viewport.clientHeight) {
    viewport.scrollTop = bottom - viewport.clientHeight;
  }
}

type CloseState = { step: "idle" | "confirm" | "closing" } | { step: "error"; message: string };

type RowProps = {
  agent: AgentRow;
  time: string;
  delay: number;
  enter: boolean;
  focused: boolean;
  leaveDelay: number | null;
  onOpen: (terminal: string) => Promise<OpenResult>;
  onClose: (key: string) => Promise<CloseResult>;
  onChat: (key: string) => void;
  onSeen: (agent: AgentRow) => void;
  rename: RenameControl | null;
  onStartRename?: (key: string, title: string) => void;
};

const noKeyboard = () => undefined;

type ScalarField = Exclude<keyof AgentRow, "openPane" | "rateLimit">;

const ROW_FIELDS: Record<ScalarField, true> = {
  key: true,
  state: true,
  failed: true,
  title: true,
  repo: true,
  worktree: true,
  lastMessage: true,
  updatedAt: true,
  terminal: true,
  sessionId: true,
  menu: true,
  agent: true,
};

const ROW_FIELD_NAMES = Object.keys(ROW_FIELDS) as ScalarField[];

function sameRow(previous: RowProps, next: RowProps): boolean {
  return (
    ROW_FIELD_NAMES.every((field) => previous.agent[field] === next.agent[field]) &&
    previous.agent.rateLimit?.message === next.agent.rateLimit?.message &&
    previous.agent.rateLimit?.source === next.agent.rateLimit?.source &&
    previous.agent.openPane?.paneKey === next.agent.openPane?.paneKey &&
    previous.agent.openPane?.worktreeId === next.agent.openPane?.worktreeId &&
    previous.time === next.time &&
    previous.onOpen === next.onOpen &&
    previous.onClose === next.onClose &&
    previous.onChat === next.onChat &&
    previous.onSeen === next.onSeen &&
    previous.rename === next.rename &&
    previous.onStartRename === next.onStartRename &&
    previous.focused === next.focused &&
    previous.leaveDelay === next.leaveDelay
  );
}

function CopyTitle({ title }: { title: string }) {
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(""), 2000);
    return () => clearTimeout(timer);
  }, [feedback]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(title);
      setFeedback("Title copied");
    } catch {
      setFeedback("Copy failed");
    }
  }

  return (
    <>
      <Button
        variant="ghost"
        size="xs"
        aria-label={`Copy title: ${title}`}
        onClick={() => void copy()}
        className={ACTION_BUTTON}
      >
        <Copy aria-hidden="true" />
        {feedback || "Copy title"}
      </Button>
      <span role="status" className="sr-only">
        {feedback}
      </span>
    </>
  );
}

const Row = memo(function Row({
  agent,
  time,
  delay,
  enter,
  focused,
  leaveDelay,
  onOpen,
  onClose,
  onChat,
  onSeen,
  rename,
  onStartRename,
}: RowProps) {
  const id = useId();
  const reduceMotion = usePrefersReducedMotion();
  const preview = useMemo(() => plainText(agent.lastMessage), [agent.lastMessage]);
  const [opening, setOpening] = useState<{ pending: boolean; error: string | null }>({
    pending: false,
    error: null,
  });
  const editing = rename?.editing ?? false;
  const chatTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inFlight = useRef(false);
  const itemRef = useRef<HTMLLIElement>(null);
  const [closing, setClosing] = useState<CloseState>({ step: "idle" });
  const closeInFlight = useRef(false);
  const mounted = useRef(true);
  const restoreFocus = useRef(false);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const retryRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const step = closing.step;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (settleTimer.current !== null) clearTimeout(settleTimer.current);
    };
  }, []);

  useEffect(() => {
    if (step !== "confirm") return;
    cancelRef.current?.focus();
    const timer = setTimeout(cancelConfirm, CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [step]);

  useEffect(() => {
    if (step !== "idle" || !restoreFocus.current) return;
    restoreFocus.current = false;
    closeButtonRef.current?.focus();
  }, [step]);

  useEffect(() => {
    if (step !== "error") return;
    const active = document.activeElement;
    if (active === document.body || itemRef.current?.contains(active)) retryRef.current?.focus();
  }, [step]);

  useEffect(() => {
    if (!focused) return;
    const item = itemRef.current;
    if (item === null) return;
    item.focus({ preventScroll: true });
    reveal(item);
  }, [focused]);

  useEffect(() => () => clearTimeout(chatTimer.current), []);

  const terminal = agent.terminal;
  const openTarget = orcaOpenTarget(agent);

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

  function cancelConfirm() {
    if (closeInFlight.current) return;
    restoreFocus.current = itemRef.current?.contains(document.activeElement) ?? false;
    setClosing({ step: "idle" });
  }

  async function close() {
    if (!terminal || closeInFlight.current) return;
    closeInFlight.current = true;
    setClosing({ step: "closing" });
    let message: string | null = null;
    try {
      const result = await onClose(agent.key);
      if (!result.ok) message = result.message;
    } catch (thrown) {
      message = thrown instanceof Error ? thrown.message : "Unknown error";
    }
    if (!mounted.current) return;
    if (message === null) {
      settleTimer.current = setTimeout(() => {
        settleTimer.current = null;
        closeInFlight.current = false;
        setClosing({ step: "error", message: STUCK_MESSAGE });
      }, CLOSE_SETTLE_MS);
      return;
    }
    closeInFlight.current = false;
    setClosing({ step: "error", message });
  }

  function onConfirmKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    event.preventDefault();
    if (step === "confirm") cancelConfirm();
  }

  function visitRow() {
    onSeen(agent);
    if (agent.sessionId) onChat(agent.key);
  }

  function onClick(event: MouseEvent<HTMLLIElement>) {
    if (editing) return;
    if (
      event.target instanceof Element &&
      event.target.closest("button, input, [data-close-confirm]")
    ) {
      return;
    }
    if (window.getSelection()?.toString()) return;
    const onTitle =
      terminal !== null &&
      onStartRename !== undefined &&
      event.target instanceof Element &&
      event.target.closest('[data-slot="row-title"]') !== null;
    if (!onTitle) {
      visitRow();
      return;
    }
    clearTimeout(chatTimer.current);
    chatTimer.current = setTimeout(visitRow, DOUBLE_CLICK_MS);
  }

  function startRename() {
    clearTimeout(chatTimer.current);
    if (!terminal || !onStartRename) return;
    onStartRename(agent.key, agent.title);
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLLIElement>) {
    if (event.key === "Escape" && step === "confirm") {
      event.stopPropagation();
      event.preventDefault();
      cancelConfirm();
      return;
    }
    if (event.target !== event.currentTarget) return;
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    visitRow();
  }

  const entrance = reduceMotion ? { opacity: 0 } : { opacity: 0, y: 4 };
  const place = [agent.repo, agent.worktree].filter(Boolean).join(" · ");
  const done = agent.state === "done";
  const limited = agent.state === "rate-limited";
  const message = limited ? agent.rateLimit?.message : preview;
  const chatAction = limited ? "View chat" : "Chat";
  const kind = markKind(agent.state, agent.failed);
  const bright = agent.state !== "done";
  const confirming = Boolean(terminal) && (step === "confirm" || step === "closing");
  const previewProps = {
    text: message ?? "",
    needsYou: agent.state === "needs-you",
    clamp: limited ? "wrap-anywhere" : "line-clamp-2",
  };
  const labelIds = [`${id}-title`, `${id}-state`];
  if (place) labelIds.push(`${id}-place`);
  if (time) labelIds.push(`${id}-time`);
  return (
    <motion.li
      ref={itemRef}
      layoutId={agent.key}
      layout="position"
      transition={reduceMotion ? INSTANT : OPEN_SPRING}
      initial={enter ? entrance : false}
      animate={
        leaveDelay === null
          ? { opacity: 1, y: 0, transition: { ...FADE_IN, delay } }
          : { opacity: 0, transition: { ...COLLAPSE_ROW_FADE, delay: leaveDelay } }
      }
      tabIndex={0}
      onClick={onClick}
      onKeyDown={onKeyDown}
      aria-labelledby={labelIds.join(" ")}
      aria-describedby={message ? `${id}-message` : undefined}
      className={`group relative flex gap-2.5 rounded-[10px] px-3 py-2 outline-hidden hover:bg-row-hover focus-within:bg-row-hover focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-focus${step === "closing" ? " opacity-60" : ""}`}
    >
      <StateMark kind={kind} className="mt-px shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <div className="flex min-w-0 flex-1 items-baseline gap-2">
            {terminal && rename && editing ? (
              <RenameField rename={rename} current={agent.title} className="min-w-0 flex-1" />
            ) : (
              <span
                id={`${id}-title`}
                data-slot="row-title"
                onDoubleClick={startRename}
                className={`truncate text-[13px] ${bright ? "font-semibold text-text-1" : "font-medium text-text-2"}`}
              >
                {agent.title}
              </span>
            )}
            <span id={`${id}-state`} className="sr-only">
              {GROUP_LABEL[kind].toLowerCase()}
            </span>
            {place && (
              <span
                id={`${id}-place`}
                className="max-w-1/2 truncate font-mono text-[11px] text-text-3"
              >
                {place}
              </span>
            )}
          </div>
          <div className="relative ml-auto grid h-6 shrink-0 items-center justify-items-end">
            <span
              id={`${id}-time`}
              className={`col-start-1 row-start-1 text-[11px] text-text-3 tabular-nums${editing ? "" : " group-hover:invisible group-focus-within:invisible"}${confirming ? " invisible" : ""}`}
            >
              {time}
            </span>
            {!editing &&
              (confirming ? (
                <div
                  data-close-confirm=""
                  onKeyDown={onConfirmKeyDown}
                  className="col-start-1 row-start-1 flex items-center gap-2"
                >
                  <span className="text-[11.5px] text-text-1">
                    Close agent? <span className="text-text-3">This stops it.</span>
                  </span>
                  <Button
                    ref={cancelRef}
                    variant="ghost"
                    size="xs"
                    focusableWhenDisabled
                    disabled={step === "closing"}
                    onClick={cancelConfirm}
                    className="bg-quiet text-[11.5px] text-text-1 hover:bg-quiet-hover"
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="destructive"
                    size="xs"
                    focusableWhenDisabled
                    disabled={step === "closing"}
                    aria-busy={step === "closing" || undefined}
                    onClick={() => void close()}
                    className="text-[11.5px]"
                  >
                    {step === "closing" ? "Closing…" : "Close"}
                  </Button>
                </div>
              ) : (
                <div className={`col-start-1 row-start-1 ${ROW_ACTIONS}`}>
                  {terminal && onStartRename && (
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Rename session: ${agent.title}`}
                      onClick={startRename}
                      className="bg-quiet text-text-1 hover:bg-quiet-hover aria-disabled:text-text-3"
                    >
                      <Pencil aria-hidden="true" />
                    </Button>
                  )}
                  {openTarget && (
                    <Button
                      variant="ghost"
                      size="xs"
                      focusableWhenDisabled
                      disabled={opening.pending}
                      aria-busy={opening.pending || undefined}
                      aria-label={`Open in Orca: ${agent.title}`}
                      onClick={() => void open()}
                      className={ACTION_BUTTON}
                    >
                      <ArrowUpRight aria-hidden="true" />
                      Open in Orca
                    </Button>
                  )}
                  {terminal ? (
                    <Button
                      ref={closeButtonRef}
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Close agent: ${agent.title}`}
                      onClick={() => setClosing({ step: "confirm" })}
                      className="bg-quiet text-text-1 hover:bg-quiet-hover aria-disabled:text-text-3"
                    >
                      <X aria-hidden="true" />
                    </Button>
                  ) : agent.sessionId ? (
                    <Button
                      variant="ghost"
                      size="xs"
                      aria-label={`${chatAction}: ${agent.title}`}
                      onClick={visitRow}
                      className={ACTION_BUTTON}
                    >
                      <MessageCircle aria-hidden="true" />
                      {chatAction}
                    </Button>
                  ) : (
                    <CopyTitle key={agent.title} title={agent.title} />
                  )}
                </div>
              ))}
          </div>
        </div>
        {message && (
          <div className="relative overflow-hidden text-[12.5px] leading-[17px]">
            <MessagePreview
              {...previewProps}
              id={`${id}-message`}
              className={`select-text ${done ? "text-text-3" : "text-text-2"}`}
            />
            <div
              aria-hidden="true"
              data-slot="shine"
              className={`loop-shine select-none${agent.state === "working" ? "" : " hidden group-hover:block group-focus-within:block"}`}
            >
              <div className="loop-shine-text">
                <MessagePreview {...previewProps} className="text-text-1" />
              </div>
            </div>
          </div>
        )}
        {limited && agent.rateLimit?.source === "shared-account" && preview && (
          <p className="m-0 truncate text-[12px] leading-[17px] text-text-3 select-text">
            {preview}
          </p>
        )}
        {opening.error && openTarget && (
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
        {terminal && closing.step === "error" && (
          <p role="alert" className="m-0 flex items-center gap-2 text-[12px] text-amber">
            <span className="line-clamp-2">Couldn't close: {closing.message}</span>
            <Button
              ref={retryRef}
              variant="ghost"
              size="xs"
              onClick={() => void close()}
              className="text-text-1"
            >
              Retry
            </Button>
          </p>
        )}
      </div>
      {!editing && terminal && step === "confirm" && !reduceMotion && (
        <motion.div
          aria-hidden="true"
          initial={{ scaleX: 1 }}
          animate={{ scaleX: 0 }}
          transition={{ duration: CONFIRM_MS / 1000, ease: "linear" }}
          className="absolute right-3 bottom-0 left-3 h-px origin-left bg-amber"
        />
      )}
    </motion.li>
  );
}, sameRow);

function Group({
  state,
  agents,
  now,
  firstIndex,
  total,
  leaving,
  stagger,
  focusKey,
  onOpen,
  onClose,
  onChat,
  onSeen,
  renaming,
  rename,
  onStartRename,
}: {
  state: AgentState;
  agents: AgentRow[];
  now: number;
  firstIndex: number;
  total: number;
  leaving: boolean;
  stagger: boolean;
  focusKey: string | null;
  onOpen: (terminal: string) => Promise<OpenResult>;
  onClose: (key: string) => Promise<CloseResult>;
  onChat: (key: string) => void;
  onSeen: (agent: AgentRow) => void;
  renaming: string | null;
  rename: RenameControl;
  onStartRename?: (key: string, title: string) => void;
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
        {agents.map((agent, index) => (
          <Row
            key={agent.key}
            agent={agent}
            time={relativeTime(agent.updatedAt, now)}
            delay={stagger ? rowDelay(firstIndex + index) : 0}
            enter={stagger}
            focused={agent.key === focusKey}
            leaveDelay={leaving ? collapseRowDelay(total - 1 - (firstIndex + index), total) : null}
            onOpen={onOpen}
            onClose={onClose}
            onChat={onChat}
            onSeen={onSeen}
            rename={agent.key === renaming ? rename : null}
            onStartRename={onStartRename}
          />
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
  leaving,
  stagger,
  focusKey,
  onOpen,
  onClose,
  onChat,
  onSeen,
  renaming,
  rename,
  onStartRename,
}: {
  view: AgentsView;
  leaving: boolean;
  stagger: boolean;
  focusKey: string | null;
  onOpen: (terminal: string) => Promise<OpenResult>;
  onClose: (key: string) => Promise<CloseResult>;
  onChat: (key: string) => void;
  onSeen: (agent: AgentRow) => void;
  renaming: string | null;
  rename: RenameControl;
  onStartRename?: (key: string, title: string) => void;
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
      if (view.agents.length === 0)
        return (
          <div className="flex items-center gap-3 px-4 py-4 text-[13px] text-text-2">
            <Mascot mood="sleeping" size={52} surface="empty" />
            No agents running in Orca
          </div>
        );
      return (
        <LayoutGroup>
          {GROUP_ORDER.map((state, position) => (
            <Group
              key={state}
              state={state}
              agents={view.agents.filter((agent) => agent.state === state)}
              now={view.at}
              firstIndex={GROUP_ORDER.slice(0, position).reduce(
                (count, earlier) =>
                  count + view.agents.filter((agent) => agent.state === earlier).length,
                0,
              )}
              total={view.agents.length}
              leaving={leaving}
              stagger={stagger}
              focusKey={focusKey}
              onOpen={onOpen}
              onClose={onClose}
              onChat={onChat}
              onSeen={onSeen}
              renaming={renaming}
              rename={rename}
              onStartRename={onStartRename}
            />
          ))}
        </LayoutGroup>
      );
  }
}

export function AgentList({
  view,
  onCollapse,
  onOpenSettings,
  onOpen,
  onClose,
  onChat,
  initialScrollTop = 0,
  onScrollTopChange,
  entrance = true,
  leaving = false,
  onSeen,
  focusKey = null,
  layout,
  onRename,
  keyboard,
}: {
  view: AgentsView;
  onCollapse: () => void;
  onOpenSettings: () => void;
  onOpen: (terminal: string) => Promise<OpenResult>;
  onClose: (key: string) => Promise<CloseResult>;
  onChat: (key: string) => void;
  initialScrollTop?: number;
  onScrollTopChange?: (top: number) => void;
  entrance?: boolean;
  leaving?: boolean;
  onSeen: (agent: AgentRow) => void;
  focusKey?: string | null;
  layout: Layout;
  onRename?: (key: string, title: string) => Promise<RenameResult>;
  keyboard?: (take: boolean) => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const restoreTop = useRef(initialScrollTop);
  const [renaming, setRenaming] = useState<string | null>(null);
  const renamingKey = useRef<string | null>(null);
  const onRenameRef = useRef(onRename);
  onRenameRef.current = onRename;
  const rename = useRename(
    (title) =>
      onRenameRef.current && renamingKey.current !== null
        ? onRenameRef.current(renamingKey.current, title)
        : Promise.resolve({
            ok: false as const,
            message: "Renaming isn't available here",
          }),
    keyboard ?? noKeyboard,
  );
  const renameRef = useRef(rename);
  renameRef.current = rename;
  const startRename = useCallback((key: string, title: string) => {
    renamingKey.current = key;
    setRenaming(key);
    renameRef.current.start(title);
  }, []);

  useEffect(() => {
    if (renaming === null) return;
    if (!rename.editing) {
      setRenaming(null);
      return;
    }
    const present =
      view.status === "ready" &&
      view.agents.some((agent) => agent.key === renaming && agent.terminal);
    if (!present) rename.cancel();
  });

  useLayoutEffect(() => {
    if (restoreTop.current > 0 && viewport.current) viewport.current.scrollTop = restoreTop.current;
  }, []);
  const { needs } = countStates(view);

  const firstRender = useRef(true);

  useEffect(() => {
    if (view.status === "ready") firstRender.current = false;
  }, [view.status]);

  useEffect(() => {
    if (focusKey === null) ref.current?.focus({ preventScroll: true });
  }, [focusKey]);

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
      className="relative mx-auto w-[400px] text-text-1 outline-hidden"
    >
      <header className="flex h-11 items-center gap-2 px-3 text-[12.5px] font-medium text-text-2">
        {(view.status !== "ready" || view.agents.length > 0) && (
          <Mascot mood={summarize(view).mood} surface="header" />
        )}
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
          aria-label="Settings"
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
      <ScrollArea
        className="p-1.5"
        viewportRef={viewport}
        onViewportScroll={(event) => onScrollTopChange?.(event.currentTarget.scrollTop)}
        style={{ maxHeight: bodyMaxHeight(layout) }}
      >
        <Body
          view={view}
          leaving={leaving}
          stagger={entrance && firstRender.current}
          focusKey={focusKey}
          onOpen={onOpen}
          onClose={onClose}
          onChat={onChat}
          onSeen={onSeen}
          renaming={renaming}
          rename={rename}
          onStartRename={onRename ? startRename : undefined}
        />
      </ScrollArea>
    </section>
  );
}
