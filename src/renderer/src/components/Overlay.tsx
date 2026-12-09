import { AnimatePresence, motion, useAnimate } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, TransitionEvent } from "react";
import type { AgentsView, OpenResult } from "../../../shared/agents";
import type { DisplayOption, Layout, Placement } from "../../../shared/layout";
import type { VisibilityState } from "../../../shared/visibility";
import {
  CLOSE_EASING,
  CLOSE_MS,
  CLOSE_SPRING,
  FADE_IN,
  FADE_OUT,
  OPEN_EASING,
  OPEN_MS,
  OPEN_SPRING,
  RELOCATE_FADE,
} from "../../../shared/motion";
import { AgentList } from "@/components/AgentList";
import { Announcer } from "@/components/Announcer";
import { Pill } from "@/components/Pill";
import { PlacementSettings } from "@/components/PlacementSettings";

type Mode = "pill" | "list" | "settings";

const CAPSULE_SHADOW = "0 2px 6px rgba(0,0,0,0.4), 0 0 0 1px rgba(255,255,255,0.08)";
const FILLET_LEFT = "radial-gradient(circle at 0 100%, transparent 10px, #0a0a0b 10.5px)";
const FILLET_RIGHT = "radial-gradient(circle at 100% 100%, transparent 10px, #0a0a0b 10.5px)";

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
    boxShadow: capsule ? CAPSULE_SHADOW : undefined,
    transformOrigin: layout.anchor === "corner" ? "top right" : "top center",
  };
}

const MOTION_STYLE = {
  "--motion-open-ms": `${OPEN_MS}ms`,
  "--motion-close-ms": `${CLOSE_MS}ms`,
  "--motion-open-easing": OPEN_EASING,
  "--motion-close-easing": CLOSE_EASING,
} as CSSProperties;

const OPENING_MS = OPEN_MS + FADE_IN.delay * 1000;

export function Overlay({
  view,
  layout,
  displays,
  placement,
  settingsRequest,
  onSettingsOpened,
  onPlacementChange,
  onOpen,
  setExpanded,
  visibility,
  onSettled,
  relocate,
  onRelocated,
}: {
  view: AgentsView;
  layout: Layout;
  displays: DisplayOption[];
  placement: Placement | undefined;
  settingsRequest: number;
  onSettingsOpened: () => void;
  onPlacementChange: (next: { anchor: Layout["anchor"]; displayId: number | null }) => void;
  onOpen: (terminal: string) => Promise<OpenResult>;
  setExpanded: (expanded: boolean) => void;
  visibility: VisibilityState;
  onSettled: (seq: number) => void;
  relocate: number;
  onRelocated: (seq: number) => void;
}) {
  const [mode, setMode] = useState<Mode>("pill");
  const [scope, animateScope] = useAnimate<HTMLDivElement>();

  const setExpandedRef = useRef(setExpanded);
  setExpandedRef.current = setExpanded;
  const settingsOpenedRef = useRef(onSettingsOpened);
  settingsOpenedRef.current = onSettingsOpened;
  const onRelocatedRef = useRef(onRelocated);
  onRelocatedRef.current = onRelocated;
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const handled = useRef(0);

  const opening = useRef(false);
  const openingTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  function finishOpening() {
    opening.current = false;
    clearTimeout(openingTimer.current);
  }

  function startOpening() {
    finishOpening();
    opening.current = true;
    openingTimer.current = setTimeout(finishOpening, OPENING_MS);
  }

  useEffect(() => () => clearTimeout(openingTimer.current), []);

  function show(next: Mode) {
    if (next === "pill") finishOpening();
    else startOpening();
    setMode(next);
  }

  useEffect(() => {
    if (settingsRequest === handled.current) return;
    handled.current = settingsRequest;
    show("settings");
    setExpandedRef.current(true);
    settingsOpenedRef.current();
  }, [settingsRequest]);

  function change(next: Mode) {
    show(next);
    setExpanded(next !== "pill");
  }

  function openSettings() {
    change("settings");
    onSettingsOpened();
  }

  const modeRef = useRef(mode);
  modeRef.current = mode;

  const { visible, seq } = visibility;
  useEffect(() => {
    if (!visible || modeRef.current === "pill") return;
    show("pill");
    setExpandedRef.current(false);
  }, [visible, seq]);

  const relocated = useRef(0);
  const awaiting = useRef<Layout | null>(null);

  useEffect(() => {
    if (relocate === 0 || relocate === relocated.current) return;
    relocated.current = relocate;
    awaiting.current = layoutRef.current;
    let cancelled = false;
    void animateScope(scope.current, { opacity: 0 }, RELOCATE_FADE).then(() => {
      if (!cancelled) onRelocatedRef.current(relocate);
    });
    return () => {
      cancelled = true;
    };
  }, [relocate, animateScope, scope]);

  useEffect(() => {
    if (awaiting.current === null || awaiting.current === layout) return;
    awaiting.current = null;
    void animateScope(scope.current, { opacity: 1 }, RELOCATE_FADE);
  }, [layout, animateScope, scope]);

  function handleTransitionEnd(event: TransitionEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
    if (event.propertyName !== "opacity" || visibility.visible) return;
    if (mode !== "pill") change("pill");
    onSettled(visibility.seq);
  }

  const corner = layout.anchor === "corner";
  const fillets = layout.shape !== "capsule" && !(layout.shape === "notch" && mode === "pill");

  return (
    <div
      data-slot="frame"
      className="dorsal-shape w-full"
      data-visible={visibility.visible ? "true" : "false"}
      style={MOTION_STYLE}
      onTransitionEnd={handleTransitionEnd}
    >
      <div ref={scope} data-slot="relocate">
        <div data-slot="inset" className={insetFor(layout, mode)}>
          <motion.div
            key={`${layout.anchor}-${layout.shape}`}
            data-slot="shape"
            data-interactive
            layout
            className={`relative w-fit bg-tab ${corner ? "ml-auto" : "mx-auto"}`}
            style={shapeStyle(layout, mode)}
            transition={
              mode === "pill" ? { ...CLOSE_SPRING, delay: FADE_OUT.duration } : OPEN_SPRING
            }
            onLayoutAnimationComplete={finishOpening}
            onClickCapture={(event) => {
              if (!opening.current) return;
              event.stopPropagation();
              change("pill");
            }}
          >
            {fillets && (
              <>
                <motion.span
                  layout
                  aria-hidden="true"
                  className="absolute top-0 -left-2.5 size-2.5"
                  style={{ backgroundImage: FILLET_LEFT }}
                />
                <motion.span
                  layout
                  aria-hidden="true"
                  className="absolute top-0 -right-2.5 size-2.5"
                  style={{ backgroundImage: FILLET_RIGHT }}
                />
              </>
            )}
            <div className="relative overflow-hidden rounded-[inherit]">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.div
                  key={mode}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1, transition: FADE_IN }}
                  exit={{ opacity: 0, transition: FADE_OUT }}
                >
                  {mode === "settings" && (
                    <PlacementSettings
                      displays={displays}
                      placement={placement}
                      onChange={onPlacementChange}
                      onClose={() => change("pill")}
                    />
                  )}
                  {mode === "list" && (
                    <AgentList
                      view={view}
                      layout={layout}
                      onCollapse={() => change("pill")}
                      onOpenSettings={openSettings}
                      onOpen={onOpen}
                    />
                  )}
                  {mode === "pill" && (
                    <Pill
                      view={view}
                      layout={layout}
                      expanded={false}
                      onToggle={() => change("list")}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            </div>
          </motion.div>
        </div>
      </div>
      <Announcer view={view} />
    </div>
  );
}
