import { Select } from "@base-ui/react/select";
import { Switch } from "@base-ui/react/switch";
import { Check, ChevronDown, X } from "lucide-react";
import { useEffect, useRef } from "react";
import type { Anchor, DisplayOption, Placement } from "../../../shared/layout";
import type { Appearance, Palette, SystemAppearance } from "../../../shared/theme";
import { AppearanceSettings } from "@/components/AppearanceSettings";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";

type Change = { anchor: Anchor; displayId: number | null };

type Item = { value: string; label: string };

const MAIN = "main";

const POSITIONS: Item[] = [
  { value: "menu-bar", label: "Menu bar" },
  { value: "corner", label: "Top-right corner" },
];

function displayItems(displays: DisplayOption[]): Item[] {
  return [
    { value: MAIN, label: "Main display" },
    ...displays.map((display) => ({
      value: String(display.id),
      label: display.connected ? display.label : `${display.label} (not connected)`,
    })),
  ];
}

function Picker({
  label,
  items,
  value,
  disabled,
  onValueChange,
  onOpenChange,
}: {
  label: string;
  items: Item[];
  value: string | null;
  disabled: boolean;
  onValueChange: (value: string) => void;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Select.Root
      items={items}
      value={value}
      disabled={disabled}
      onValueChange={(next) => {
        if (next !== null) onValueChange(next);
      }}
      onOpenChange={onOpenChange}
    >
      <div className="flex flex-col gap-1.5">
        <Select.Label className="text-[11px] font-semibold tracking-wide text-text-3 uppercase">
          {label}
        </Select.Label>
        <Select.Trigger className="flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-field-line bg-field px-3 text-[13px] text-text-1 outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-focus">
          <Select.Value />
          <Select.Icon>
            <ChevronDown aria-hidden="true" className="size-4 text-text-3" />
          </Select.Icon>
        </Select.Trigger>
      </div>
      <Select.Portal>
        <Select.Positioner
          alignItemWithTrigger={false}
          side="bottom"
          sideOffset={4}
          collisionAvoidance={{ side: "flip", align: "shift" }}
          className="z-50"
        >
          <Select.Popup
            data-interactive
            className="min-w-(--anchor-width) rounded-lg border border-field-line bg-panel-solid p-1 text-[13px] text-text-1 shadow-[0_8px_24px_rgba(0,0,0,0.45)] outline-hidden"
          >
            <Select.List>
              {items.map((item) => (
                <Select.Item
                  key={item.value}
                  value={item.value}
                  className="flex cursor-default items-center gap-2 rounded-md px-2 py-1.5 outline-hidden data-highlighted:bg-row-hover"
                >
                  <Select.ItemIndicator className="size-4 shrink-0">
                    <Check aria-hidden="true" className="size-4" />
                  </Select.ItemIndicator>
                  <Select.ItemText className="col-start-2">{item.label}</Select.ItemText>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}

export function PlacementSettings({
  displays,
  placement,
  onChange,
  menuAnswers,
  onMenuAnswersChange,
  appearance,
  system,
  onAppearanceChange,
  onDraft,
  maxHeight,
  onClose,
}: {
  displays: DisplayOption[];
  placement: Placement | undefined;
  onChange: (next: Change) => void;
  menuAnswers: boolean | undefined;
  onMenuAnswersChange: (on: boolean) => void;
  appearance: Appearance;
  system: SystemAppearance;
  onAppearanceChange: (next: Appearance) => Promise<unknown>;
  onDraft: (palette: Palette | null) => void;
  maxHeight: number;
  onClose: () => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const openPickers = useRef(0);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || openPickers.current > 0) return;
      closeRef.current();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  function track(open: boolean) {
    openPickers.current = Math.max(0, openPickers.current + (open ? 1 : -1));
  }

  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-label="Settings"
      className="mx-auto min-h-[300px] w-[400px] text-text-1 outline-hidden"
    >
      <header className="flex h-11 items-center px-3 text-[12.5px] font-medium text-text-2">
        <h2 className="m-0 text-[12.5px] font-medium">Settings</h2>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Close settings"
          onClick={onClose}
          className="ml-auto text-text-2"
        >
          <X aria-hidden="true" />
        </Button>
      </header>
      <ScrollArea style={{ maxHeight }}>
        <div className="flex flex-col gap-4 p-4">
          <h3 className="m-0 -mb-2 text-[11px] font-semibold tracking-wide text-text-3 uppercase">
            Placement
          </h3>
          <Picker
            label="Display"
            items={displayItems(displays)}
            value={
              placement ? (placement.displayId === null ? MAIN : String(placement.displayId)) : null
            }
            disabled={!placement}
            onValueChange={(next) => {
              if (!placement) return;
              onChange({
                anchor: placement.anchor,
                displayId: next === MAIN ? null : Number(next),
              });
            }}
            onOpenChange={track}
          />
          <Picker
            label="Position"
            items={POSITIONS}
            value={placement ? placement.anchor : null}
            disabled={!placement}
            onValueChange={(next) => {
              if (!placement) return;
              onChange({
                anchor: next === "corner" ? "corner" : "menu-bar",
                displayId: placement.displayId,
              });
            }}
            onOpenChange={track}
          />
          <div className="flex flex-col gap-1.5">
            <h3 className="m-0 text-[11px] font-semibold tracking-wide text-text-3 uppercase">
              Menus
            </h3>
            <div className="flex items-center justify-between gap-3 text-[13px] text-text-1">
              <span id="menu-answers-label">Answer Claude menus from Dorsal</span>
              <Switch.Root
                aria-labelledby="menu-answers-label"
                checked={menuAnswers === true}
                disabled={menuAnswers === undefined}
                onCheckedChange={(checked) => onMenuAnswersChange(checked)}
                className="relative h-5 w-9 shrink-0 rounded-full bg-field-line outline-hidden transition-colors focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-50 data-checked:bg-accent"
              >
                <Switch.Thumb className="block size-4 translate-x-0.5 rounded-full bg-text-1 transition-transform data-checked:translate-x-[18px] data-checked:bg-tab" />
              </Switch.Root>
            </div>
          </div>
          <AppearanceSettings
            appearance={appearance}
            system={system}
            onChange={onAppearanceChange}
            onDraft={onDraft}
          />
        </div>
      </ScrollArea>
    </section>
  );
}
