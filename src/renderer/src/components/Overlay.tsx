import { useEffect, useRef, useState } from "react";
import type { AgentsView } from "../../../shared/agents";
import type { DisplayOption, Layout, Placement } from "../../../shared/layout";
import { AgentList, type OpenResult } from "@/components/AgentList";
import { Announcer } from "@/components/Announcer";
import { Pill } from "@/components/Pill";
import { PlacementSettings } from "@/components/PlacementSettings";

function insetFor(layout: Layout, mode: "pill" | "list" | "settings"): string {
  if (layout.shape === "capsule") return "p-2";
  if (layout.shape === "notch" && mode === "pill") return "";
  return "px-2.5";
}

export function Overlay({
  view,
  layout,
  displays,
  placement,
  settingsRequest,
  onSettingsOpened,
  onPlacementChange,
  onOpen,
  setSize,
  setExpanded,
}: {
  view: AgentsView;
  layout: Layout;
  displays: DisplayOption[];
  placement: Placement | undefined;
  settingsRequest: number;
  onSettingsOpened: () => void;
  onPlacementChange: (next: { anchor: Layout["anchor"]; displayId: number | null }) => void;
  onOpen: (terminal: string) => Promise<OpenResult>;
  setSize: (size: { width: number; height: number }) => void;
  setExpanded: (expanded: boolean) => void;
}) {
  const [mode, setMode] = useState<"pill" | "list" | "settings">("pill");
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

  const setExpandedRef = useRef(setExpanded);
  setExpandedRef.current = setExpanded;
  const settingsOpenedRef = useRef(onSettingsOpened);
  settingsOpenedRef.current = onSettingsOpened;
  const handled = useRef(0);

  useEffect(() => {
    if (settingsRequest === handled.current) return;
    handled.current = settingsRequest;
    setMode("settings");
    setExpandedRef.current(true);
    settingsOpenedRef.current();
  }, [settingsRequest]);

  function change(next: "pill" | "list" | "settings") {
    setMode(next);
    setExpanded(next !== "pill");
  }

  function openSettings() {
    change("settings");
    onSettingsOpened();
  }

  return (
    <div ref={root} className="w-fit">
      <div data-slot="inset" className={insetFor(layout, mode)}>
        {mode === "settings" && (
          <PlacementSettings
            displays={displays}
            placement={placement}
            corner={layout.anchor === "corner"}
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
          <Pill view={view} layout={layout} expanded={false} onToggle={() => change("list")} />
        )}
      </div>
      <Announcer view={view} />
    </div>
  );
}
