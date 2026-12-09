import { useEffect, useRef, useState } from "react";
import type { AgentsView } from "../../../shared/agents";
import { AgentList } from "@/components/AgentList";
import { Announcer } from "@/components/Announcer";
import { Pill } from "@/components/Pill";

export function Overlay({
  view,
  setSize,
  setExpanded,
}: {
  view: AgentsView;
  setSize: (size: { width: number; height: number }) => void;
  setExpanded: (expanded: boolean) => void;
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

  function change(next: boolean) {
    setExpandedState(next);
    setExpanded(next);
  }

  return (
    <div ref={root} className="w-fit">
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
