import { Switch } from "@base-ui/react/switch";
import { Mascot } from "./Mascot";
import { StateMark } from "./StateMark";
import { SkimContext } from "@/hooks/useSkim";
import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { Check, ChevronRight, Monitor, Moon, Sun } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useContext, useState } from "react";
import {
  ACCENTS,
  SKIM_FINISHES,
  CUSTOM_ID,
  resolveAccent,
  resolvePalette,
  resolveVariant,
  themeList,
} from "../../../shared/theme";
import type {
  Appearance,
  CustomTheme,
  Palette,
  Preset,
  SystemAppearance,
  ThemeMode,
  Variant,
} from "../../../shared/theme";
import { ThemeEditor } from "@/components/ThemeEditor";

const DEFAULT_NAME = "My theme";

const MODES: { value: ThemeMode; label: string; icon: LucideIcon }[] = [
  { value: "system", label: "System", icon: Monitor },
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
];

const FOCUS =
  "outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-focus";

function Label({ id, children }: { id: string; children: string }) {
  return (
    <p id={id} className="m-0 text-[12px] text-text-2">
      {children}
    </p>
  );
}

function ThemeCard({ theme, variant }: { theme: Preset; variant: Variant }) {
  const colors = theme[variant];
  return (
    <Radio.Root
      value={theme.id}
      aria-label={`${theme.name} theme`}
      className={`relative overflow-hidden rounded-[10px] border border-field-line bg-field p-0 text-left text-text-1 data-checked:border-accent data-checked:shadow-[0_0_0_1px_var(--color-accent)] ${FOCUS}`}
    >
      <span
        aria-hidden="true"
        className="flex h-[54px] flex-col gap-1 p-2"
        style={{ background: colors.bg }}
      >
        <span className="h-[5px] w-[70%] rounded-[3px]" style={{ background: colors.text }} />
        <span className="h-[5px] w-[48%] rounded-[3px]" style={{ background: colors.text2 }} />
        <span className="mt-auto flex gap-1">
          {[colors.needs, colors.turn, colors.working, colors.done].map((dot, index) => (
            <i key={index} className="size-2 rounded-full" style={{ background: dot }} />
          ))}
        </span>
      </span>
      <span
        aria-hidden="true"
        className="flex items-center justify-between gap-1 border-t border-field-line px-2 pt-[5px] pb-1.5 text-[11.5px] font-medium"
      >
        <span>
          {theme.name}
          {theme.note && (
            <small className="ml-1 text-[10.5px] font-normal text-text-3">{theme.note}</small>
          )}
        </span>
        <Radio.Indicator
          keepMounted={false}
          className="grid size-3.5 shrink-0 place-items-center rounded-full bg-accent text-tab"
        >
          <Check aria-hidden="true" className="size-[9px]" strokeWidth={3} />
        </Radio.Indicator>
      </span>
    </Radio.Root>
  );
}

export function AppearanceSettings({
  appearance,
  system,
  onChange,
  onDraft,
}: {
  appearance: Appearance;
  system: SystemAppearance;
  onChange: (next: Appearance) => Promise<unknown>;
  onDraft: (palette: Palette | null) => void;
}) {
  const { mood } = useContext(SkimContext);
  const [editing, setEditing] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const variant = resolveVariant(appearance.mode, system);
  const themes = themeList(appearance);

  function change(next: Appearance) {
    onChange(next).catch(() => undefined);
  }

  async function save(theme: CustomTheme) {
    setSaveError(null);
    try {
      await onChange({ ...appearance, preset: CUSTOM_ID, accent: "theme", custom: theme });
    } catch (error) {
      console.error("theme save failed", error);
      setSaveError(error instanceof Error ? error.message : "save failed");
      throw error;
    }
    setEditing(false);
  }

  if (editing) {
    const custom = appearance.preset === CUSTOM_ID ? appearance.custom : null;
    return (
      <div className="flex flex-col gap-2">
        <h3 className="m-0 text-[11px] font-semibold tracking-wide text-text-3 uppercase">
          Custom theme
        </h3>
        <ThemeEditor
          start={resolvePalette(appearance, system)}
          startName={custom?.name ?? DEFAULT_NAME}
          error={saveError}
          onCancel={() => {
            setSaveError(null);
            setEditing(false);
          }}
          onDraft={onDraft}
          onSave={save}
        />
      </div>
    );
  }

  const themeAccent = resolvePalette({ ...appearance, accent: "theme" }, system).accent;

  return (
    <div className="flex flex-col gap-2">
      <h3 className="m-0 text-[11px] font-semibold tracking-wide text-text-3 uppercase">
        Appearance
      </h3>
      <Label id="appearance-mode">Mode</Label>
      <RadioGroup
        aria-labelledby="appearance-mode"
        value={appearance.mode}
        onValueChange={(value) => change({ ...appearance, mode: value as ThemeMode })}
        className="flex gap-0.5 rounded-lg border border-field-line bg-field p-0.5"
      >
        {MODES.map(({ value, label, icon: Icon }) => (
          <Radio.Root
            key={value}
            value={value}
            className={`inline-flex h-6 flex-1 items-center justify-center gap-1.5 rounded-md text-[12px] font-medium text-text-2 data-checked:bg-quiet-hover data-checked:text-text-1 ${FOCUS}`}
          >
            <Icon aria-hidden="true" className="size-3" />
            {label}
          </Radio.Root>
        ))}
      </RadioGroup>
      <Label id="appearance-theme">Theme</Label>
      <RadioGroup
        aria-labelledby="appearance-theme"
        value={appearance.preset}
        onValueChange={(value) => change({ ...appearance, preset: value })}
        className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-2"
      >
        {themes.map((theme) => (
          <ThemeCard key={theme.id} theme={theme} variant={variant} />
        ))}
      </RadioGroup>
      <Label id="appearance-accent">Accent</Label>
      <RadioGroup
        aria-labelledby="appearance-accent"
        value={appearance.accent}
        onValueChange={(value) => change({ ...appearance, accent: value })}
        className="flex flex-wrap items-center gap-2"
      >
        {ACCENTS.map((accent) => {
          const dot = resolveAccent(accent.id, themeAccent, variant, system);
          if (accent.id === "system") {
            return (
              <Radio.Root
                key={accent.id}
                value={accent.id}
                className={`inline-flex h-6 items-center gap-1.5 rounded-full border border-field-line bg-field py-0 pr-2 pl-1 text-[11.5px] text-text-2 data-checked:border-accent data-checked:text-text-1 ${FOCUS}`}
              >
                <i className="size-3.5 rounded-full" style={{ background: dot }} />
                System accent
              </Radio.Root>
            );
          }
          return (
            <Radio.Root
              key={accent.id}
              value={accent.id}
              aria-label={accent.name}
              className={`size-[22px] rounded-full border-0 p-0 data-checked:shadow-[0_0_0_2px_var(--color-tab),0_0_0_4px_var(--color-text-2)] ${FOCUS}`}
              style={{ background: dot }}
            />
          );
        })}
      </RadioGroup>
      <button
        type="button"
        onClick={() => setEditing(true)}
        className={`mt-1.5 flex h-[34px] w-full items-center justify-between rounded-lg border border-field-line bg-field px-2.5 text-[13px] text-text-1 ${FOCUS}`}
      >
        <span>Customize…</span>
        <ChevronRight aria-hidden="true" className="size-3.5 text-text-3" />
      </button>
      <div className="mt-2 flex flex-col gap-2 border-t border-field-line pt-3">
        <h3 className="m-0 text-[11px] font-semibold tracking-wide text-text-3 uppercase">
          Mascot
        </h3>
        <div className="flex items-center gap-3 rounded-[10px] border border-field-line bg-field px-3 py-2">
          {appearance.skim.enabled ? (
            <Mascot mood={mood} size={42} finish={appearance.skim.finish} />
          ) : (
            <StateMark kind="done" />
          )}
          <span className="text-[13px] font-semibold text-text-1">Skim</span>
        </div>
        {(
          [
            ["enabled", "Show Skim"],
            ["still", "Keep Skim still"],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="flex items-center justify-between text-[13px] text-text-1">
            {label}
            <Switch.Root
              aria-label={label}
              checked={appearance.skim[key]}
              onCheckedChange={(checked) =>
                change({ ...appearance, skim: { ...appearance.skim, [key]: checked } })
              }
              className={`relative h-5 w-9 rounded-full bg-field-line data-checked:bg-accent ${FOCUS}`}
            >
              <Switch.Thumb className="block size-4 translate-x-0.5 rounded-full bg-text-1 data-checked:translate-x-[18px] data-checked:bg-tab" />
            </Switch.Root>
          </label>
        ))}
        <Label id="skim-finish">Finish</Label>
        <RadioGroup
          aria-labelledby="skim-finish"
          value={appearance.skim.finish}
          disabled={!appearance.skim.enabled}
          onValueChange={(value) => {
            const finish = SKIM_FINISHES.find((name) => name === value);
            if (finish) change({ ...appearance, skim: { ...appearance.skim, finish } });
          }}
          className="flex flex-wrap gap-1"
        >
          {SKIM_FINISHES.map((name) => (
            <Radio.Root
              key={name}
              value={name}
              className={`rounded-md border border-field-line bg-field px-2 py-1 text-[11.5px] text-text-2 data-checked:border-accent data-checked:text-text-1 data-disabled:opacity-50 ${FOCUS}`}
            >
              {name}
            </Radio.Root>
          ))}
        </RadioGroup>
        <p className="m-0 text-[11px] text-text-3">
          Skim follows macOS Reduce Motion in every finish.
        </p>
      </div>
    </div>
  );
}
