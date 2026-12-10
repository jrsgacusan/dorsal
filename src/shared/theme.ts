export const PALETTE_KEYS = [
  "bg",
  "panel",
  "text",
  "text2",
  "working",
  "needs",
  "turn",
  "done",
  "failed",
  "accent",
] as const;

const DIFF_ADDED = "#5fbf77";

export type PaletteKey = (typeof PALETTE_KEYS)[number];
export type Palette = Record<PaletteKey, string>;
export type ThemeMode = "system" | "light" | "dark";
export type Variant = "light" | "dark";

export type Glass = { opacity: number; edge: number };

export type Preset = {
  id: string;
  name: string;
  note?: string;
  dark: Palette;
  light: Palette;
  glass?: Record<Variant, Glass>;
};

export type AccentChoice = {
  id: string;
  name: string;
  dark: string | null;
  light: string | null;
};

export type CustomTheme = { name: string; colors: Palette };

export const SKIM_FINISHES = ["Enamel", "Risograph", "Blueprint", "Phosphor", "Die-cut"] as const;
export type SkimFinish = (typeof SKIM_FINISHES)[number];
export type SkimPreferences = { enabled: boolean; finish: SkimFinish; still: boolean };
export const DEFAULT_SKIM: SkimPreferences = { enabled: true, finish: "Enamel", still: false };

export const SKIM_PAINT = {
  Enamel: { coat: "#d5eeea", seam: "#143448", cap: "#ff8e5f", belly: "#81bdd0", eye: "#102b3b" },
  Risograph: { coat: "#ffe5b7", seam: "#52334e", cap: "#ff7077", belly: "#e0a0ae", eye: "#3e2941" },
  Blueprint: { coat: "#224860", seam: "#a8e4f0", cap: "#ffb478", belly: "#376983", eye: "#d6faff" },
  Phosphor: { coat: "#0d3531", seam: "#86f4c1", cap: "#e5ff8b", belly: "#205f52", eye: "#e3ffa7" },
  "Die-cut": { coat: "#a7c8f3", seam: "#f8efdb", cap: "#ff895c", belly: "#7296bd", eye: "#193b50" },
} satisfies Record<SkimFinish, Record<"coat" | "seam" | "cap" | "belly" | "eye", string>>;

export type Appearance = {
  skim: SkimPreferences;
  mode: ThemeMode;
  preset: string;
  accent: string;
  custom: CustomTheme | null;
};

export type SystemAppearance = {
  dark: boolean;
  accent: string | null;
  reduceTransparency: boolean;
};
export type AppearanceState = { appearance: Appearance; system: SystemAppearance };

export const CUSTOM_ID = "custom";
export const GLASS_ID = "glass";
const GLASS_OVERLAYS = {
  field: 0.05,
  rowHover: 0.07,
  quiet: 0.08,
  you: 0.09,
  code: 0.1,
  quietHover: 0.12,
} as const;
export const MIN_CONTRAST = 4.5;
export const HEX_HINT = "Use a six-digit hex colour, like #16171B.";

export const DEFAULT_APPEARANCE: Appearance = {
  skim: DEFAULT_SKIM,
  mode: "dark",
  preset: "midnight",
  accent: "theme",
  custom: null,
};

export const PALETTE_LABELS: Record<PaletteKey, string> = {
  bg: "Background",
  panel: "Panel",
  text: "Text",
  text2: "Secondary text",
  working: "Working",
  needs: "Needs you",
  turn: "Your turn",
  done: "Done",
  failed: "Failed",
  accent: "Accent",
};

const palette = (values: string): Palette => {
  const parts = values.split(" ");
  return Object.fromEntries(PALETTE_KEYS.map((key, i) => [key, parts[i]])) as Palette;
};

export const PRESETS: readonly Preset[] = [
  {
    id: "midnight",
    name: "Midnight",
    note: "Default",
    dark: palette(
      "#0a0a0b #16171b #f2f2f5 #b4b6be #6b97f2 #f5b544 #b4b6be #71747d #ee7c73 #8fb4ff",
    ),
    light: palette(
      "#f7f7f9 #ffffff #141519 #4a4c55 #2f62d6 #9a6200 #5c5f68 #8a8d96 #c33f36 #2f62d6",
    ),
  },
  {
    id: "graphite",
    name: "Graphite",
    dark: palette(
      "#1b1c1f #26272b #ececef #a9abb2 #8aa4d6 #e0b25e #a9abb2 #75777e #e08a82 #c9ccd3",
    ),
    light: palette(
      "#e9e9ec #f4f4f6 #1d1e22 #50525a #3f5fa8 #8f5f00 #5a5c64 #8c8e95 #b4433b #4a4c55",
    ),
  },
  {
    id: "ocean",
    name: "Ocean",
    dark: palette(
      "#071318 #0f2129 #e6f3f6 #9bb7bf #4fb3d9 #f2b85a #9bb7bf #5f7a82 #f0857a #5fd0c4",
    ),
    light: palette(
      "#eef7f9 #ffffff #0c2730 #3f5f68 #137ea6 #935f00 #4d6a72 #7f979e #bf3e33 #0f8a7e",
    ),
  },
  {
    id: "solarized",
    name: "Solarized",
    dark: palette(
      "#002b36 #073642 #eee8d5 #93a1a1 #268bd2 #bc951a #93a1a1 #657b83 #e87a78 #2aa198",
    ),
    light: palette(
      "#fdf6e3 #eee8d5 #073642 #4a5d63 #268bd2 #7f6000 #657b83 #93a1a1 #bb2b28 #2aa198",
    ),
  },
  {
    id: "contrast",
    name: "High contrast",
    dark: palette(
      "#000000 #111111 #ffffff #e0e0e0 #7fb0ff #ffc94d #e0e0e0 #a0a0a0 #ff8a80 #ffffff",
    ),
    light: palette(
      "#ffffff #f2f2f2 #000000 #262626 #0040c0 #8a5200 #333333 #595959 #b00020 #000000",
    ),
  },
  {
    id: GLASS_ID,
    name: "Glass",
    dark: palette(
      "#0b0d12 #151821 #f5f6f9 #d4d7de #b0c9ff #fad07c #d4d7de #c8cbd2 #ffb8b1 #bcd1ff",
    ),
    light: palette(
      "#f4f6fa #ffffff #0b0d12 #2b2e35 #143a92 #573600 #33363d #3a3d45 #7e1f1a #143a92",
    ),
    glass: { dark: { opacity: 0.82, edge: 0.22 }, light: { opacity: 0.84, edge: 0.7 } },
  },
];

export const ACCENTS: readonly AccentChoice[] = [
  { id: "theme", name: "Theme accent", dark: null, light: null },
  { id: "system", name: "System accent", dark: "#0a84ff", light: "#007aff" },
  { id: "teal", name: "Teal", dark: "#5fd0c4", light: "#0f8a7e" },
  { id: "green", name: "Green", dark: "#7ccf8a", light: "#2c8a3e" },
  { id: "amber", name: "Amber", dark: "#f7bf57", light: "#9a6200" },
  { id: "pink", name: "Pink", dark: "#f28bb8", light: "#b8336e" },
  { id: "violet", name: "Violet", dark: "#b49cff", light: "#6a4fd1" },
];

export const HEX_PATTERN = "^#[0-9a-fA-F]{6}$";

const HEX = new RegExp(HEX_PATTERN);

export const isHex = (value: string): boolean => HEX.test(value);

export const PRESET_IDS: readonly string[] = PRESETS.map((preset) => preset.id);

export const ACCENT_IDS: readonly string[] = ACCENTS.map((accent) => accent.id);

const toChannels = (hex: string): [number, number, number] => [
  Number.parseInt(hex.slice(1, 3), 16),
  Number.parseInt(hex.slice(3, 5), 16),
  Number.parseInt(hex.slice(5, 7), 16),
];

export const mix = (from: string, to: string, amount: number): string => {
  const a = toChannels(from);
  const b = toChannels(to);
  return `#${a
    .map((channel, i) => {
      const value = Math.round(channel + ((b[i] ?? 0) - channel) * amount);
      return value.toString(16).padStart(2, "0");
    })
    .join("")}`;
};

const luminance = (hex: string): number => {
  const [r, g, b] = toChannels(hex).map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export const contrastRatio = (a: string, b: string): number => {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};

export const themeList = (appearance: Appearance): Preset[] => {
  const { custom } = appearance;
  if (!custom) return [...PRESETS];
  return [
    ...PRESETS,
    { id: CUSTOM_ID, name: custom.name, note: "Custom", dark: custom.colors, light: custom.colors },
  ];
};

export const resolveVariant = (mode: ThemeMode, system: SystemAppearance): Variant => {
  if (mode === "system") return system.dark ? "dark" : "light";
  return mode;
};

const MIDNIGHT = PRESETS[0] as Preset;

export const resolveAccent = (
  choice: string,
  base: string,
  variant: Variant,
  system: SystemAppearance,
): string => {
  const accent = ACCENTS.find((entry) => entry.id === choice);
  if (!accent || accent.id === "theme") return base;
  const chosen = accent.id === "system" ? (system.accent ?? accent[variant]) : accent[variant];
  return chosen ?? base;
};

export const resolvePalette = (appearance: Appearance, system: SystemAppearance): Palette => {
  const variant = resolveVariant(appearance.mode, system);
  const preset = themeList(appearance).find((theme) => theme.id === appearance.preset) ?? MIDNIGHT;
  const base = preset[variant];
  return { ...base, accent: resolveAccent(appearance.accent, base.accent, variant, system) };
};

export const resolveGlass = (appearance: Appearance, system: SystemAppearance): Glass | null => {
  if (system.reduceTransparency) return null;
  const preset = PRESETS.find((theme) => theme.id === appearance.preset);
  return preset?.glass?.[resolveVariant(appearance.mode, system)] ?? null;
};

export const glassBackdrops = (p: Palette, glass: Glass): string[] =>
  ["#ffffff", "#000000"].flatMap((base) => {
    const tint = mix(base, p.bg, glass.opacity);
    return [tint, ...Object.values(GLASS_OVERLAYS).map((alpha) => mix(tint, p.text, alpha))];
  });

const readableText3 = (p: Palette, against: string[]): string => {
  let t = 0.21;
  let candidate = mix(p.text2, p.panel, t);
  while (t > 0 && against.some((colour) => contrastRatio(candidate, colour) < MIN_CONTRAST)) {
    t = Math.max(0, Math.round((t - 0.01) * 100) / 100);
    candidate = mix(p.text2, p.panel, t);
  }
  return candidate;
};

const percent = (amount: number): number => Math.round(amount * 100);

const translucent = (colour: string, amount: number): string =>
  `color-mix(in srgb, ${colour} ${percent(amount)}%, transparent)`;

export const themeTokens = (p: Palette, glass: Glass | null = null): Record<string, string> => {
  const mixedCounter = mix(p.needs, p.bg, 0.85);
  const counterBg =
    contrastRatio(mixedCounter, p.needs) >= MIN_CONTRAST
      ? mixedCounter
      : contrastRatio(p.bg, p.needs) >= contrastRatio(p.text, p.needs)
        ? p.bg
        : p.text;
  const rowHover = glass
    ? translucent(p.text, GLASS_OVERLAYS.rowHover)
    : mix(p.panel, p.text, 0.041);
  const fieldLine = mix(p.panel, p.text, 0.132);
  const quiet = glass ? translucent(p.text, GLASS_OVERLAYS.quiet) : mix(p.panel, p.text, 0.064);
  const against = glass ? [p.bg, p.panel, ...glassBackdrops(p, glass)] : [p.bg, p.panel];
  return {
    "--color-tab": glass ? translucent(p.bg, glass.opacity) : p.bg,
    "--color-edge": glass ? translucent("#ffffff", glass.edge) : "transparent",
    "--color-panel-solid": p.panel,
    "--color-row-hover": rowHover,
    "--color-field": glass
      ? translucent(p.text, GLASS_OVERLAYS.field)
      : mix(p.panel, p.text, 0.027),
    "--color-field-line": fieldLine,
    "--color-quiet": quiet,
    "--color-quiet-hover": glass
      ? translucent(p.text, GLASS_OVERLAYS.quietHover)
      : mix(p.panel, p.text, 0.109),
    "--color-you": glass ? translucent(p.text, GLASS_OVERLAYS.you) : mix(p.panel, p.text, 0.073),
    "--color-code": glass ? translucent(p.text, GLASS_OVERLAYS.code) : mix(p.panel, p.text, 0.09),
    "--color-text-1": p.text,
    "--color-text-2": p.text2,
    "--color-text-3": readableText3(p, against),
    "--color-amber": p.needs,
    "--color-amber-counter": p.needs,
    "--color-amber-counter-bg": counterBg,
    "--color-focus": p.accent,
    "--color-working": p.working,
    "--color-needs": p.needs,
    "--color-turn": p.turn,
    "--color-done": p.done,
    "--color-failed": p.failed,
    "--color-added": mix(DIFF_ADDED, p.text, 0.12),
    "--color-accent": p.accent,
    "--color-background": p.panel,
    "--color-foreground": p.text,
    "--color-primary": mix(p.text, p.panel, 0.04),
    "--color-primary-foreground": p.panel,
    "--color-secondary": quiet,
    "--color-secondary-foreground": p.text,
    "--color-muted": rowHover,
    "--color-border": fieldLine,
    "--color-input": fieldLine,
    "--color-ring": p.accent,
    "--color-destructive": p.needs,
  };
};

export const accentFromSystem = (rgba: string): string | null => {
  const match = /^([0-9a-fA-F]{6})[0-9a-fA-F]{2}$/.exec(rgba);
  return match ? `#${(match[1] as string).toLowerCase()}` : null;
};
