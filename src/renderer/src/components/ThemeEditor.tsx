import { Check, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import {
  HEX_HINT,
  MIN_CONTRAST,
  PALETTE_KEYS,
  PALETTE_LABELS,
  contrastRatio,
  isHex,
} from "../../../shared/theme";
import type { CustomTheme, Palette, PaletteKey } from "../../../shared/theme";
import { Button } from "@/components/ui/button";

const MAX_NAME = 40;

type Typed = Partial<Record<PaletteKey, string>>;

const SURFACES = [
  { label: "background", key: "bg" },
  { label: "panel", key: "panel" },
] as const;

const TEXTS = [
  { label: "Text", key: "text" },
  { label: "Secondary text", key: "text2" },
] as const;

const SAVE_ERROR = "Couldn't save the theme. Your colours are still here. Try again.";

const NAME_HINT = "Give your theme a name.";

const shown = (ratio: number): string => (Math.floor(ratio * 10) / 10).toFixed(1);

function Contrast({ palette }: { palette: Palette }) {
  const pairs = TEXTS.flatMap((text) =>
    SURFACES.map((surface) => ({
      text: text.label,
      surface: surface.label,
      ratio: contrastRatio(palette[text.key], palette[surface.key]),
    })),
  );
  const failing = pairs.filter((pair) => pair.ratio < MIN_CONTRAST);
  const lowest = failing.reduce<(typeof pairs)[number] | null>(
    (worst, pair) => (worst === null || pair.ratio < worst.ratio ? pair : worst),
    null,
  );
  if (!lowest) {
    const best = (label: string) =>
      Math.min(...pairs.filter((pair) => pair.text === label).map((pair) => pair.ratio));
    return (
      <p className="m-0 flex items-start gap-2 rounded-lg border border-field-line bg-field px-2.5 py-2 text-[12px] text-text-2">
        <Check aria-hidden="true" className="mt-px size-3.5 shrink-0" />
        <span>
          Text {shown(best("Text"))}:1, secondary text {shown(best("Secondary text"))}:1, on
          background and panel. Both pass {MIN_CONTRAST}:1.
        </span>
      </p>
    );
  }
  return (
    <p
      role="status"
      className="m-0 flex items-start gap-2 rounded-lg bg-needs/15 px-2.5 py-2 text-[12px] text-needs"
    >
      <TriangleAlert aria-hidden="true" className="mt-px size-3.5 shrink-0" />
      <span>
        {lowest.text} on {lowest.surface} is {shown(lowest.ratio)}:1. It needs at least{" "}
        {MIN_CONTRAST}:1 to stay readable. You can still save it.
      </span>
    </p>
  );
}

export function ThemeEditor({
  start,
  startName,
  onSave,
  error,
  onCancel,
  onDraft,
}: {
  start: Palette;
  startName: string;
  error: string | null;
  onSave: (theme: CustomTheme) => Promise<void>;
  onCancel: () => void;
  onDraft: (palette: Palette | null) => void;
}) {
  const [colors, setColors] = useState<Palette>(start);
  const [typed, setTyped] = useState<Typed>({});
  const [name, setName] = useState(startName);
  const [saving, setSaving] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const draftRef = useRef(onDraft);
  draftRef.current = onDraft;
  const saved = useRef(false);

  useEffect(() => {
    nameRef.current?.focus();
    return () => {
      if (!saved.current) draftRef.current(null);
    };
  }, []);

  const invalid = PALETTE_KEYS.filter(
    (key) => typed[key] !== undefined && !isHex(typed[key] ?? ""),
  );
  const trimmed = name.trim();
  const canSave = invalid.length === 0 && trimmed.length > 0 && !saving;

  async function save() {
    if (!canSave) return;
    setSaving(true);
    saved.current = true;
    try {
      await onSave({ name: trimmed, colors });
    } catch {
      saved.current = false;
    } finally {
      setSaving(false);
    }
  }

  function setColour(key: PaletteKey, value: string) {
    const next = { ...colors, [key]: value.toLowerCase() };
    setColors(next);
    onDraft(next);
  }

  function onHex(key: PaletteKey, value: string) {
    setTyped((current) => ({ ...current, [key]: value }));
    if (isHex(value)) setColour(key, value);
  }

  function onPicker(key: PaletteKey, value: string) {
    setTyped((current) =>
      Object.fromEntries(Object.entries(current).filter(([typedKey]) => typedKey !== key)),
    );
    setColour(key, value);
  }

  function reset() {
    setColors(start);
    setTyped({});
    onDraft(start);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    onCancel();
  }

  return (
    <div
      role="group"
      aria-label="Custom theme"
      onKeyDown={onKeyDown}
      className="flex flex-col gap-3"
    >
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="theme-name"
          className="text-[11px] font-semibold tracking-wide text-text-3 uppercase"
        >
          Name
        </label>
        <input
          ref={nameRef}
          id="theme-name"
          value={name}
          maxLength={MAX_NAME}
          onChange={(event) => setName(event.target.value)}
          aria-describedby={trimmed.length === 0 ? "theme-name-hint" : undefined}
          spellCheck={false}
          className="h-8 rounded-lg border border-field-line bg-field px-2.5 text-[13px] font-medium text-text-1 outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-focus"
        />
        {trimmed.length === 0 && (
          <p id="theme-name-hint" className="m-0 text-[12px] text-needs">
            {NAME_HINT}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-0.5">
        {PALETTE_KEYS.map((key) => {
          const bad = invalid.includes(key);
          return (
            <div
              key={key}
              className="grid min-h-[30px] grid-cols-[1fr_auto_86px] items-center gap-2 text-[12.5px] text-text-1"
            >
              <label htmlFor={`theme-hex-${key}`}>{PALETTE_LABELS[key]}</label>
              <span
                className="relative size-[22px] overflow-hidden rounded-md border border-field-line"
                style={{ background: colors[key] }}
              >
                <input
                  type="color"
                  value={colors[key]}
                  tabIndex={-1}
                  aria-label={`${PALETTE_LABELS[key]} colour picker`}
                  onChange={(event) => onPicker(key, event.target.value)}
                  className="absolute inset-0 size-full opacity-0"
                />
              </span>
              <input
                id={`theme-hex-${key}`}
                value={typed[key] ?? colors[key]}
                maxLength={7}
                spellCheck={false}
                aria-invalid={bad ? true : undefined}
                aria-describedby={bad ? "theme-hex-hint" : undefined}
                onChange={(event) => onHex(key, event.target.value)}
                className="h-6 w-[86px] rounded-lg border border-field-line bg-field px-2 font-mono text-[11.5px] text-text-1 uppercase outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-focus aria-invalid:border-needs"
              />
            </div>
          );
        })}
      </div>
      {invalid.length > 0 && (
        <p id="theme-hex-hint" className="m-0 text-[12px] text-needs">
          {HEX_HINT}
        </p>
      )}
      <Contrast palette={colors} />
      {error !== null && (
        <p role="alert" className="m-0 text-[12px] text-needs">
          {SAVE_ERROR}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={reset} className="text-text-2">
          Reset
        </Button>
        <Button
          size="sm"
          disabled={!canSave}
          onClick={save}
          className="bg-primary text-primary-foreground hover:bg-primary/85"
        >
          Save as theme
        </Button>
      </div>
    </div>
  );
}
