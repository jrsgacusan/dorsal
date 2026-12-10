import { AnimatePresence, LayoutGroup, motion, useAnimate, type Transition } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, TransitionEvent } from "react";
import type {
  AgentRow,
  AgentsView,
  ChatView as ChatViewState,
  CloseResult,
  OpenResult,
  RenameResult,
} from "../../../shared/agents";
import {
  expandedNotchInset,
  type DisplayOption,
  type Layout,
  type Placement,
} from "../../../shared/layout";
import type { Appearance, Palette, SystemAppearance } from "../../../shared/theme";
import type { VisibilityState } from "../../../shared/visibility";
import {
  CLOSE_EASING,
  CLOSE_MS,
  CHAT_WAIT_MS,
  COLLAPSE_CONTENT_FADE,
  COLLAPSE_CONTENT_MS,
  CLOSE_SPRING,
  FADE_IN,
  FADE_OUT,
  FILLET_FADE_IN,
  INSTANT,
  LOOP_VARS,
  OPEN_EASING,
  OPEN_MS,
  OPEN_SPRING,
  PILL_FADE_IN,
  OPENING_MS,
  RELOCATE_DEADLINE_MS,
  RELOCATE_FADE,
} from "../../../shared/motion";
import { AgentList } from "@/components/AgentList";
import { Announcer } from "@/components/Announcer";
import { ChatView } from "@/components/ChatView";
import { Pill } from "@/components/Pill";
import { Nudge } from "@/components/Nudge";
import { PlacementSettings } from "@/components/PlacementSettings";
import type { MenuControl } from "@/hooks/useMenu";
import type { ReplyStore } from "@/lib/replies";
import { useClickThrough } from "@/hooks/useClickThrough";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { SkimContext, useSkim } from "@/hooks/useSkim";
import { PULSE, shouldPulse } from "@/lib/nudge";
import { countStates, summarize } from "@/lib/summary";

const SETTINGS_CHROME = 68;
const CONTROL =
  'button, a, input, textarea, select, li, [role="button"], [tabindex]:not([tabindex="-1"])';

type Mode = "pill" | "nudge" | "list" | "settings" | "chat";
type SwitchTarget = "chat" | "list";

function takesKeyboard(mode: Mode): boolean {
  return mode === "list" || mode === "settings" || mode === "chat";
}

function currentChatRow(agents: AgentRow[], selected: AgentRow): AgentRow | undefined {
  const places = agents.filter((agent) => agent.sessionId === selected.sessionId);
  return (
    places.find((agent) => agent.key === selected.key) ??
    (places.length === 1 ? places[0] : undefined)
  );
}

const CAPSULE_SHADOW =
  "0 2px 6px rgba(0,0,0,0.4), 0 0 0 1px color-mix(in srgb, var(--color-text-1) 8%, transparent)";
const EDGE = "inset 0 0 0 1px var(--color-edge)";
const FILLET_LEFT = "radial-gradient(circle at 0 100%, transparent 10px, var(--color-tab) 10.5px)";
const FILLET_RIGHT =
  "radial-gradient(circle at 100% 100%, transparent 10px, var(--color-tab) 10.5px)";

function insetFor(layout: Layout, mode: Mode): string {
  if (layout.shape === "capsule") return "p-2";
  if (layout.shape === "notch" && mode === "pill") return "";
  return "px-2.5";
}

function shapeStyle(layout: Layout, mode: Mode): CSSProperties {
  const capsule = layout.shape === "capsule";
  let top = 0;
  let bottom = mode === "pill" ? (layout.shape === "notch" ? 14 : 16) : 18;
  if (capsule) {
    top = mode === "pill" ? 17 : 16;
    bottom = top;
  }
  return {
    borderTopLeftRadius: top,
    borderTopRightRadius: top,
    borderBottomRightRadius: bottom,
    borderBottomLeftRadius: bottom,
    boxShadow: capsule ? `${CAPSULE_SHADOW}, ${EDGE}` : EDGE,
    transformOrigin: originFor(layout),
  };
}

function originFor(layout: Layout): string {
  return layout.anchor === "corner" ? "top right" : "top center";
}

const MOTION_STYLE = {
  "--motion-open-ms": `${OPEN_MS}ms`,
  "--motion-close-ms": `${CLOSE_MS}ms`,
  "--motion-open-easing": OPEN_EASING,
  "--motion-close-easing": CLOSE_EASING,
  ...LOOP_VARS,
} as CSSProperties;

export function Overlay({
  view,
  layout,
  displays,
  placement,
  settingsRequest,
  onSettingsOpened,
  onPlacementChange,
  onOpen,
  onClose,
  conversation,
  onChatOpen,
  onLink,
  setExpanded,
  visibility,
  onSettled,
  relocate,
  onRelocated,
  setInteractive,
  nudge,
  onDismissNudge,
  onSeen,
  replies,
  setKeyboard,
  menu,
  menuAnswers,
  onMenuAnswersChange,
  onRename,
  appearance,
  system,
  onAppearanceChange,
  onDraft,
}: {
  view: AgentsView;
  layout: Layout;
  displays: DisplayOption[];
  placement: Placement | undefined;
  settingsRequest: number;
  onSettingsOpened: () => void;
  onPlacementChange: (next: { anchor: Layout["anchor"]; displayId: number | null }) => void;
  onOpen: (terminal: string) => Promise<OpenResult>;
  onClose: (key: string) => Promise<CloseResult>;
  conversation: ChatViewState;
  onChatOpen: (sessionId: string | null) => void;
  onLink: (url: string) => void;
  setExpanded: (expanded: boolean) => void;
  visibility: VisibilityState;
  onSettled: (seq: number) => void;
  relocate: number;
  onRelocated: (seq: number) => void;
  setInteractive: (interactive: boolean) => void;
  nudge: { agent: AgentRow; id: string } | null;
  onDismissNudge: () => void;
  onSeen: (agent: AgentRow) => void;
  replies: ReplyStore;
  setKeyboard: (take: boolean) => void;
  menu: MenuControl;
  menuAnswers: boolean | undefined;
  onMenuAnswersChange: (on: boolean) => void;
  onRename: (key: string, title: string) => Promise<RenameResult>;
  appearance: Appearance;
  system: SystemAppearance;
  onAppearanceChange: (next: Appearance) => Promise<unknown>;
  onDraft: (palette: Palette | null) => void;
}) {
  const [mode, setMode] = useState<Mode>("pill");
  const reduceMotion = usePrefersReducedMotion();
  const reduceMotionRef = useRef(reduceMotion);
  reduceMotionRef.current = reduceMotion;
  const [scope, animateScope] = useAnimate<HTMLDivElement>();
  const [pulseScope, animatePulse] = useAnimate<HTMLDivElement>();
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const pulsed = useRef(new Set<string>());
  const { recheck, follow } = useClickThrough(setInteractive);
  const recheckRef = useRef(recheck);
  recheckRef.current = recheck;
  const followRef = useRef(follow);
  followRef.current = follow;

  const setExpandedRef = useRef(setExpanded);
  setExpandedRef.current = setExpanded;
  const settingsOpenedRef = useRef(onSettingsOpened);
  settingsOpenedRef.current = onSettingsOpened;
  const onRelocatedRef = useRef(onRelocated);
  onRelocatedRef.current = onRelocated;
  const handled = useRef(0);

  const listScrollTop = useRef(0);
  const returningFromChat = useRef(false);
  const opening = useRef(false);
  const openingTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  function finishOpening() {
    opening.current = false;
    clearTimeout(openingTimer.current);
  }

  function completeLayout() {
    finishOpening();
    recheckRef.current();
  }

  function startOpening() {
    finishOpening();
    opening.current = true;
    openingTimer.current = setTimeout(finishOpening, OPENING_MS);
  }

  useEffect(() => () => clearTimeout(openingTimer.current), []);

  const keyboardHeld = useRef(false);
  const setKeyboardRef = useRef(setKeyboard);
  setKeyboardRef.current = setKeyboard;
  const holdKeyboard = useCallback((take: boolean) => {
    keyboardHeld.current = take;
    setKeyboardRef.current(take);
  }, []);

  const [leaving, setLeaving] = useState(false);
  const leavingRef = useRef(false);
  const contentTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const landTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const releasePending = useRef(false);
  const landing = useRef(false);

  const [switching, setSwitching] = useState<{ to: SwitchTarget; ready: boolean } | null>(null);
  const switchTimers = useRef<ReturnType<typeof setTimeout>[]>([]);

  function clearSwitch() {
    for (const timer of switchTimers.current) clearTimeout(timer);
    switchTimers.current = [];
    setSwitching(null);
  }

  function cancelCollapse(release: boolean) {
    clearSwitch();
    clearTimeout(contentTimer.current);
    clearTimeout(landTimer.current);
    if (landing.current) {
      landing.current = false;
      if (release && keyboardHeld.current) holdKeyboard(false);
    }
    if (releasePending.current) {
      releasePending.current = false;
      if (release) setExpandedRef.current(false);
    }
    if (!leavingRef.current) return;
    leavingRef.current = false;
    setLeaving(false);
  }

  useEffect(
    () => () => {
      clearTimeout(contentTimer.current);
      clearTimeout(landTimer.current);
      for (const timer of switchTimers.current) clearTimeout(timer);
      if (releasePending.current) setExpandedRef.current(false);
    },
    [],
  );

  function show(next: Mode) {
    if (next === "pill") {
      finishOpening();
      listScrollTop.current = 0;
      returningFromChat.current = false;
    } else {
      cancelCollapse(!takesKeyboard(next));
      startOpening();
    }
    setMode(next);
  }

  useEffect(() => {
    if (settingsRequest === handled.current) return;
    handled.current = settingsRequest;
    show("settings");
    setExpandedRef.current(true);
    settingsOpenedRef.current();
  }, [settingsRequest]);

  const modeRef = useRef(mode);
  modeRef.current = mode;

  useEffect(() => {
    if (mode !== "pill" || !keyboardHeld.current || landing.current) return;
    holdKeyboard(false);
  }, [mode, holdKeyboard]);

  function change(next: Mode) {
    const wasTaking = takesKeyboard(modeRef.current);
    show(next);
    if (takesKeyboard(next) !== wasTaking) setExpanded(takesKeyboard(next));
  }

  function openSettings() {
    change("settings");
    onSettingsOpened();
  }

  const [chatKey, setChatKey] = useState<string | null>(null);
  const lastChatAgent = useRef<AgentRow | null>(null);
  const selectedChat = chatKey === null ? null : lastChatAgent.current;
  const liveChatAgent =
    selectedChat && view.status === "ready" ? currentChatRow(view.agents, selectedChat) : undefined;
  if (liveChatAgent) lastChatAgent.current = liveChatAgent;
  const chatAgent =
    liveChatAgent ??
    (selectedChat && { ...selectedChat, terminal: null, openPane: undefined, menu: false });
  const chatSession =
    mode === "chat" || switching?.to === "chat" ? (chatAgent?.sessionId ?? null) : null;

  const onChatOpenRef = useRef(onChatOpen);
  onChatOpenRef.current = onChatOpen;
  const reportedSession = useRef<string | null>(null);
  useEffect(() => {
    if (reportedSession.current === chatSession) return;
    reportedSession.current = chatSession;
    onChatOpenRef.current(chatSession);
  }, [chatSession]);

  function openChat(key: string) {
    if (modeRef.current !== "list" || leavingRef.current || view.status !== "ready") return;
    const target = view.agents.find((agent) => agent.key === key);
    if (!target?.sessionId) return;
    lastChatAgent.current = target;
    setChatKey(key);
    startSwitch("chat");
  }

  function backToList() {
    if (modeRef.current !== "chat" || leavingRef.current) return;
    returningFromChat.current = true;
    startSwitch("list");
  }

  function startSwitch(to: SwitchTarget) {
    leavingRef.current = true;
    setLeaving(true);
    setSwitching({ to, ready: false });
    switchTimers.current = [
      setTimeout(
        () => setSwitching((current) => (current ? { ...current, ready: true } : current)),
        reduceMotionRef.current ? 0 : COLLAPSE_CONTENT_MS,
      ),
      setTimeout(() => finishSwitch(to), COLLAPSE_CONTENT_MS + CHAT_WAIT_MS),
    ];
  }

  function finishSwitch(to: SwitchTarget) {
    clearSwitch();
    leavingRef.current = false;
    setLeaving(false);
    setMode(to);
  }

  const conversationLoading = conversation.status === "loading";
  useEffect(() => {
    if (!switching?.ready) return;
    if (switching.to === "chat" && conversationLoading) return;
    finishSwitch(switching.to);
  }, [switching, conversationLoading]);

  function collapse() {
    if (switching) {
      clearSwitch();
      leavingRef.current = false;
    }
    if (modeRef.current === "pill" || leavingRef.current) return;
    const wasTaking = takesKeyboard(modeRef.current);
    leavingRef.current = true;
    setLeaving(true);
    contentTimer.current = setTimeout(() => {
      leavingRef.current = false;
      setLeaving(false);
      show("pill");
      releasePending.current = wasTaking;
      landing.current = true;
      landTimer.current = setTimeout(
        () => {
          releasePending.current = false;
          landing.current = false;
          if (keyboardHeld.current) holdKeyboard(false);
          if (wasTaking) setExpandedRef.current(false);
        },
        reduceMotionRef.current ? 0 : CLOSE_MS,
      );
    }, COLLAPSE_CONTENT_MS);
  }

  function collapseList() {
    if (modeRef.current !== "list") return;
    collapse();
  }

  const { visible, seq } = visibility;
  useEffect(() => {
    cancelCollapse(true);
    recheckRef.current();
    if (!visible || modeRef.current === "pill") return;
    const wasTaking = takesKeyboard(modeRef.current);
    show("pill");
    if (wasTaking) setExpandedRef.current(false);
  }, [visible, seq]);

  const lastNudge = useRef(nudge);
  if (nudge) lastNudge.current = nudge;
  const shownNudge = nudge ?? (leaving ? lastNudge.current : null);
  const nudgeId = nudge?.id ?? null;
  const nudgeIdRef = useRef(nudgeId);
  nudgeIdRef.current = nudgeId;
  const { mood } = summarize(view);
  const surface =
    mode === "list"
      ? view.status === "ready" && view.agents.length === 0
        ? "empty"
        : "header"
      : mode === "pill" || mode === "nudge"
        ? mode
        : null;
  const skim = useSkim(
    {
      surface: leaving ? null : surface,
      mood,
      loading: view.status === "loading",
      visible,
      placement: layout.anchor + "-" + layout.shape,
      nudgeId,
    },
    appearance.skim,
    reduceMotion,
  );

  const nudgeShownFor = useRef<string | null>(null);

  useEffect(() => {
    if (nudgeId === null) {
      nudgeShownFor.current = null;
      if (modeRef.current === "nudge" && !leavingRef.current) show("pill");
      return;
    }
    if (!visible) {
      nudgeShownFor.current = null;
      return;
    }
    if (modeRef.current !== "pill" || nudgeShownFor.current === nudgeId) return;
    if (!shouldPulse(nudgeId, pulsed.current, reduceMotion) || pulseScope.current === null) {
      nudgeShownFor.current = nudgeId;
      show("nudge");
      return;
    }
    pulsed.current.add(nudgeId);
    let cancelled = false;
    const controls = animatePulse(
      pulseScope.current,
      { scale: [...PULSE.scale] },
      PULSE.transition,
    );
    const finish = () => {
      if (cancelled) return;
      if (modeRef.current === "pill" && nudgeIdRef.current === nudgeId) {
        nudgeShownFor.current = nudgeId;
        show("nudge");
      }
    };
    Promise.resolve(controls).then(finish, (error: unknown) => {
      console.error("nudge pulse failed", error);
      finish();
    });
    return () => {
      cancelled = true;
      controls.cancel();
    };
  }, [nudgeId, visible, reduceMotion, mode]);

  useEffect(() => {
    recheckRef.current();
    followRef.current(OPENING_MS);
  }, [mode]);

  const relocated = useRef(0);
  const awaiting = useRef<Layout | null>(null);
  const committedLayout = useRef(layout);
  const latestLayout = useRef(layout);
  latestLayout.current = layout;

  const fadedOut = useRef(false);

  const fadeIn = useCallback(() => {
    awaiting.current = null;
    fadedOut.current = false;
    if (scope.current === null) return;
    Promise.resolve(animateScope(scope.current, { opacity: 1 }, RELOCATE_FADE)).catch(
      (error: unknown) => {
        console.error("relocate fade-in failed", error);
      },
    );
  }, [animateScope, scope]);

  useEffect(() => {
    if (relocate === 0 || relocate === relocated.current) return;
    relocated.current = relocate;
    awaiting.current = committedLayout.current;
    fadedOut.current = false;
    let cancelled = false;
    const ack = () => {
      if (cancelled) return;
      fadedOut.current = true;
      onRelocatedRef.current(relocate);
      if (awaiting.current !== null && awaiting.current !== latestLayout.current) fadeIn();
    };
    const deadline = setTimeout(() => {
      if (!cancelled) fadeIn();
    }, RELOCATE_DEADLINE_MS);
    if (scope.current === null) {
      ack();
    } else {
      Promise.resolve(animateScope(scope.current, { opacity: 0 }, RELOCATE_FADE)).then(
        ack,
        (error: unknown) => {
          console.error("relocate fade-out failed", error);
          ack();
        },
      );
    }
    return () => {
      cancelled = true;
      clearTimeout(deadline);
    };
  }, [relocate, animateScope, scope, fadeIn]);

  useEffect(() => {
    if (fadedOut.current && awaiting.current !== null && awaiting.current !== layout) fadeIn();
  }, [layout, fadeIn]);

  useEffect(() => {
    committedLayout.current = layout;
  }, [layout]);

  function handleTransitionEnd(event: TransitionEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
    if (event.propertyName !== "opacity" || visibility.visible) return;
    if (mode !== "pill") change("pill");
    onSettled(visibility.seq);
  }

  let shapeTransition: Transition = OPEN_SPRING;
  if (reduceMotion) shapeTransition = INSTANT;
  else if (mode === "pill") shapeTransition = CLOSE_SPRING;

  const corner = layout.anchor === "corner";
  const needs = countStates(view).needs;
  const now = view.status === "ready" ? view.at : Date.now();

  function showInList(agent: AgentRow) {
    onSeen(agent);
    onDismissNudge();
    setFocusKey(agent.key);
    change("list");
  }

  function dismissNudge() {
    onDismissNudge();
    collapse();
  }

  function togglePill() {
    if (nudge) onDismissNudge();
    setFocusKey(null);
    change("list");
  }
  const fillets = layout.shape !== "capsule" && !(layout.shape === "notch" && mode === "pill");
  const contentInset = mode === "pill" ? 0 : expandedNotchInset(layout);

  const frame = (
    <div
      data-slot="frame"
      className="dorsal-shape w-full"
      data-visible={visibility.visible ? "true" : "false"}
      data-loops={visibility.visible && !reduceMotion ? "" : undefined}
      style={MOTION_STYLE}
      onTransitionEnd={handleTransitionEnd}
    >
      <div ref={scope} data-slot="relocate">
        <div data-slot="inset" className={insetFor(layout, mode)}>
          <div
            ref={pulseScope}
            data-slot="pulse"
            className={`w-fit ${corner ? "ml-auto" : "mx-auto"}`}
            style={{ transformOrigin: originFor(layout) }}
          >
            <motion.div
              key={`${layout.anchor}-${layout.shape}`}
              data-slot="shape"
              data-interactive
              layout
              className="relative w-fit bg-tab"
              style={shapeStyle(layout, mode)}
              transition={shapeTransition}
              onLayoutAnimationStart={() => followRef.current(OPENING_MS)}
              onLayoutAnimationComplete={completeLayout}
              onClickCapture={(event) => {
                if (!opening.current || modeRef.current === "nudge") return;
                if (event.target instanceof Element && event.target.closest(CONTROL) !== null) {
                  return;
                }
                event.stopPropagation();
                collapse();
              }}
            >
              {layout.shape !== "capsule" && (
                <>
                  <motion.span
                    key="fillet-left"
                    data-slot="fillet"
                    layout
                    initial={false}
                    animate={{
                      opacity: fillets ? 1 : 0,
                      transition: fillets ? FILLET_FADE_IN : FADE_OUT,
                    }}
                    transition={shapeTransition}
                    aria-hidden="true"
                    className="absolute top-0 -left-2.5 size-2.5"
                    style={{ backgroundImage: FILLET_LEFT }}
                  />
                  <motion.span
                    key="fillet-right"
                    data-slot="fillet"
                    layout
                    initial={false}
                    animate={{
                      opacity: fillets ? 1 : 0,
                      transition: fillets ? FILLET_FADE_IN : FADE_OUT,
                    }}
                    transition={shapeTransition}
                    aria-hidden="true"
                    className="absolute top-0 -right-2.5 size-2.5"
                    style={{ backgroundImage: FILLET_RIGHT }}
                  />
                </>
              )}
              <div className="relative overflow-clip rounded-[inherit]">
                <LayoutGroup>
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.div
                      key={mode === "chat" ? "list" : mode}
                      data-slot="content"
                      style={{ paddingTop: contentInset }}
                      inert={leaving}
                      layout
                      transition={shapeTransition}
                      initial={{ opacity: 0 }}
                      animate={
                        leaving
                          ? { opacity: 0, transition: COLLAPSE_CONTENT_FADE }
                          : { opacity: 1, transition: mode === "pill" ? PILL_FADE_IN : FADE_IN }
                      }
                      exit={{ opacity: 0, transition: FADE_OUT }}
                    >
                      {mode === "settings" && (
                        <PlacementSettings
                          displays={displays}
                          placement={placement}
                          onChange={onPlacementChange}
                          menuAnswers={menuAnswers}
                          onMenuAnswersChange={onMenuAnswersChange}
                          appearance={appearance}
                          system={system}
                          onAppearanceChange={onAppearanceChange}
                          onDraft={onDraft}
                          maxHeight={Math.max(0, layout.maxHeight - SETTINGS_CHROME - contentInset)}
                          onClose={collapse}
                        />
                      )}
                      {mode === "list" && (
                        <AgentList
                          view={view}
                          layout={layout}
                          onCollapse={collapseList}
                          onOpenSettings={openSettings}
                          onOpen={onOpen}
                          onClose={onClose}
                          onChat={openChat}
                          onSeen={onSeen}
                          onRename={onRename}
                          keyboard={holdKeyboard}
                          focusKey={focusKey}
                          leaving={leaving}
                          entrance={!returningFromChat.current}
                          initialScrollTop={listScrollTop.current}
                          onScrollTopChange={(top) => {
                            listScrollTop.current = top;
                          }}
                        />
                      )}
                      {mode === "chat" && chatAgent && (
                        <ChatView
                          agent={chatAgent}
                          view={conversation}
                          layout={layout}
                          onBack={backToList}
                          onOpen={onOpen}
                          onLink={onLink}
                          replies={replies}
                          keyboard={holdKeyboard}
                          menu={menu}
                          onRename={onRename}
                        />
                      )}
                      {mode === "nudge" && shownNudge && (
                        <Nudge
                          agent={shownNudge.agent}
                          count={needs}
                          now={now}
                          onShow={() => showInList(shownNudge.agent)}
                          onDismiss={dismissNudge}
                          replies={replies}
                          keyboard={holdKeyboard}
                          onOpen={onOpen}
                        />
                      )}
                      {mode === "pill" && (
                        <Pill view={view} layout={layout} expanded={false} onToggle={togglePill} />
                      )}
                    </motion.div>
                  </AnimatePresence>
                </LayoutGroup>
              </div>
            </motion.div>
          </div>
        </div>
      </div>
      <Announcer view={view} />
    </div>
  );
  return <SkimContext.Provider value={skim}>{frame}</SkimContext.Provider>;
}
