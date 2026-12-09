import { useEffect, useRef, useState } from "react";
import type { CSSProperties, TransitionEvent } from "react";
import type { AgentsView } from "../../../shared/agents";
import type { VisibilityState } from "../../../shared/visibility";
import { CLOSE_EASING, CLOSE_MS, OPEN_EASING, OPEN_MS } from "../../../shared/motion";
import { AgentList } from "@/components/AgentList";
import { Announcer } from "@/components/Announcer";
import { Pill } from "@/components/Pill";

const MOTION_STYLE = {
  "--motion-open-ms": `${OPEN_MS}ms`,
  "--motion-close-ms": `${CLOSE_MS}ms`,
  "--motion-open-easing": OPEN_EASING,
  "--motion-close-easing": CLOSE_EASING,
} as CSSProperties;

export function Overlay({
  view,
  setSize,
  setExpanded,
  visibility,
  onSettled,
}: {
  view: AgentsView;
  setSize: (size: { width: number; height: number }) => void;
  setExpanded: (expanded: boolean) => void;
  visibility: VisibilityState;
  onSettled: (seq: number) => void;
}) {
  const [expanded, setExpandedState] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const lastSize = useRef<string>("");

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[entries.length - 1];
      if (!entry) return;
      const size = {
        width: Math.ceil(entry.contentRect.width),
        height: Math.ceil(entry.contentRect.height),
      };
      const signature = `${size.width}x${size.height}`;
      if (signature === lastSize.current) return;
      lastSize.current = signature;
      setSize(size);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [setSize]);

  const expandedRef = useRef(expanded);
  expandedRef.current = expanded;

  const { visible, seq } = visibility;
  useEffect(() => {
    if (!visible || !expandedRef.current) return;
    setExpandedState(false);
    setExpanded(false);
  }, [visible, seq, setExpanded]);

  function change(next: boolean) {
    setExpandedState(next);
    setExpanded(next);
  }

  function handleTransitionEnd(event: TransitionEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
    if (event.propertyName !== "opacity" || visibility.visible) return;
    if (expanded) change(false);
    onSettled(visibility.seq);
  }

  return (
    <div
      ref={root}
      className="dorsal-shape w-fit"
      data-slot="shape"
      data-visible={visibility.visible ? "true" : "false"}
      style={MOTION_STYLE}
      onTransitionEnd={handleTransitionEnd}
    >
      <div className="px-2.5">
        {expanded ? (
          <AgentList view={view} onCollapse={() => change(false)} />
        ) : (
          <Pill view={view} expanded={false} onToggle={() => change(true)} />
        )}
      </div>
      <Announcer view={view} />
    </div>
  );
}
