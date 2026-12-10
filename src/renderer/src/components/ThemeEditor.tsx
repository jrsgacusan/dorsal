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

function Contrast({ palette }: { palette: Palette }) {
  const checks = [
    { label: "Text", ratio: contrastRatio(palette.text, palette.bg) },
    { label: "Secondary text", ratio: contrastRatio(palette.text2, palette.bg) },
  ];
  const low = checks.filter((check) => check.ratio < MIN_CONTRAST);
  if (low.length === 0) {
    const [text, secondary] = checks;
    return (
      <p className="m-0 flex items-start gap-2 rounded-lg border border-field-line bg-field px-2.5 py-2 text-[12px] text-text-2">
        <Check aria-hidden="true" className="mt-px size-3.5 shrink-0" />
        <span>
          Text on background {text?.ratio.toFixed(1)}:1, secondary text{" "}
          {secondary?.ratio.toFixed(1)}
          :1. Both pass {MIN_CONTRAST}:1.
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
        {low
          .map((check) => `${check.label} on background is ${check.ratio.toFixed(1)}:1`)
          .join("; ")}
        . It needs at least {MIN_CONTRAST}:1 to stay readable. You can still save it.
      </span>
    </p>
  );
}

export function ThemeEditor({
  start,
  startName,
  onSave,
  onCancel,
  onDraft,
}: {
  start: Palette;
  startName: string;
  onSave: (theme: CustomTheme) => void;
  onCancel: () => void;
  onDraft: (palette: Palette | null) => void;
}) {
  const [colors, setColors] = useState<Palette>(start);
  const [typed, setTyped] = useState<Typed>({});
  const [name, setName] = useState(startName);
  const nameRef = useRef<HTMLInputElement>(null);
  const draftRef = useRef(onDraft);
  draftRef.current = onDraft;

  useEffect(() => {
    nameRef.current?.focus();
    return () => draftRef.current(null);
  }, []);

  const invalid = PALETTE_KEYS.filter(
    (key) => typed[key] !== undefined && !isHex(typed[key] ?? ""),
  );
  const trimmed = name.trim();
  const canSave = invalid.length === 0 && trimmed.length > 0;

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
          spellCheck={false}
          className="h-8 rounded-lg border border-field-line bg-field px-2.5 text-[13px] font-medium text-text-1 outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-focus"
        />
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
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={reset} className="text-text-2">
          Reset
        </Button>
        <Button
          size="sm"
          disabled={!canSave}
          onClick={() => onSave({ name: trimmed, colors })}
          className="bg-primary text-primary-foreground hover:bg-primary/85"
        >
          Save as theme
        </Button>
      </div>
    </div>
  );
}
