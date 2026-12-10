import { describe, expect, it } from "vitest";
import {
  ACCENTS,
  ACCENT_IDS,
  CUSTOM_ID,
  DEFAULT_APPEARANCE,
  HEX_PATTERN,
  MIN_CONTRAST,
  PALETTE_KEYS,
  PRESETS,
  PRESET_IDS,
  accentFromSystem,
  glassBackdrops,
  resolveGlass,
  contrastRatio,
  isHex,
  mix,
  resolveAccent,
  resolvePalette,
  resolveVariant,
  themeList,
  themeTokens,
  type Appearance,
  type Palette,
  type SystemAppearance,
  type Variant,
} from "./theme";

const SYSTEM: SystemAppearance = { dark: true, accent: null, reduceTransparency: false };

const channels = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));

const appearance = (patch: Partial<Appearance>): Appearance => ({
  ...DEFAULT_APPEARANCE,
  ...patch,
});

const CASES = PRESETS.flatMap((preset) =>
  (["dark", "light"] as const).map((variant) => [preset.id, variant, preset[variant]] as const),
);

describe("presets", () => {
  it.each(CASES)("every preset passes 4.5:1 for text in light and dark: %s %s", (_id, _v, p) => {
    const tokens = themeTokens(p);
    const text3 = tokens["--color-text-3"] ?? "";
    for (const against of [p.bg, p.panel]) {
      expect(contrastRatio(p.text, against)).toBeGreaterThanOrEqual(MIN_CONTRAST);
      expect(contrastRatio(p.text2, against)).toBeGreaterThanOrEqual(MIN_CONTRAST);
      expect(contrastRatio(text3, against)).toBeGreaterThanOrEqual(MIN_CONTRAST);
      expect(contrastRatio(p.needs, against)).toBeGreaterThanOrEqual(MIN_CONTRAST);
      expect(contrastRatio(p.failed, against)).toBeGreaterThanOrEqual(MIN_CONTRAST);
    }
    expect(
      contrastRatio(
        tokens["--color-amber-counter-bg"] ?? "",
        tokens["--color-amber-counter"] ?? "",
      ),
    ).toBeGreaterThanOrEqual(MIN_CONTRAST);
  });

  it("every preset has all palette keys as hex", () => {
    for (const preset of PRESETS) {
      for (const variant of ["dark", "light"] as const) {
        for (const key of PALETTE_KEYS) {
          expect(isHex(preset[variant][key]), `${preset.id} ${variant} ${key}`).toBe(true);
        }
      }
    }
  });

  it("PRESET_IDS and ACCENT_IDS list every id", () => {
    expect(PRESET_IDS).toEqual(PRESETS.map((p) => p.id));
    expect(ACCENT_IDS).toEqual(ACCENTS.map((a) => a.id));
  });

  it("preset ids are midnight, graphite, ocean, solarized, contrast, glass", () => {
    expect(PRESETS.map((p) => p.id)).toEqual([
      "midnight",
      "graphite",
      "ocean",
      "solarized",
      "contrast",
      "glass",
    ]);
    expect(PRESETS.map((p) => p.name)).toEqual([
      "Midnight",
      "Graphite",
      "Ocean",
      "Solarized",
      "High contrast",
      "Glass",
    ]);
    expect(PRESETS[0]?.note).toBe("Default");
  });

  it("midnight dark is today's look", () => {
    const expected: Record<string, string> = {
      "--color-tab": "#0a0a0b",
      "--color-panel-solid": "#16171b",
      "--color-row-hover": "#1f2025",
      "--color-field": "#1c1d21",
      "--color-field-line": "#33353c",
      "--color-quiet": "#24262c",
      "--color-quiet-hover": "#2e3037",
      "--color-you": "#26272d",
      "--color-text-1": "#f2f2f5",
      "--color-text-2": "#b4b6be",
      "--color-text-3": "#9396a0",
      "--color-focus": "#8fb4ff",
      "--color-done": "#71747d",
      "--color-primary": "#e9eaee",
      "--color-primary-foreground": "#16171b",
      "--color-code": "#2a2b31",
    };
    const tokens = themeTokens((PRESETS[0] as (typeof PRESETS)[number]).dark);
    for (const [key, hex] of Object.entries(expected)) {
      const got = channels(tokens[key] ?? "#000000");
      const want = channels(hex);
      for (const i of [0, 1, 2]) {
        expect(Math.abs((got[i] ?? 0) - (want[i] ?? 0)), key).toBeLessThanOrEqual(4);
      }
    }
  });
});

describe("glass", () => {
  const glassPreset = PRESETS.find((p) => p.id === "glass") as (typeof PRESETS)[number];
  const system = (dark: boolean, reduceTransparency = false): SystemAppearance => ({
    dark,
    accent: null,
    reduceTransparency,
  });

  it("glass is the only preset with a tint", () => {
    expect(PRESETS.filter((p) => p.glass).map((p) => p.id)).toEqual(["glass"]);
    expect(glassPreset.glass?.dark).toEqual({ opacity: 0.82, edge: 0.22 });
    expect(glassPreset.glass?.light).toEqual({ opacity: 0.84, edge: 0.7 });
  });

  it.each(["dark", "light"] as const)(
    "glass text clears 4.5:1 over white and black: %s",
    (variant) => {
      const p = glassPreset[variant];
      const g = resolveGlass(
        appearance({ preset: "glass", mode: variant }),
        system(variant === "dark"),
      );
      expect(g).not.toBeNull();
      if (!g) return;
      const tokens = themeTokens(p, g);
      const colours = [
        p.text,
        p.text2,
        tokens["--color-text-3"] ?? "",
        p.working,
        p.needs,
        p.turn,
        p.done,
        p.failed,
        p.accent,
      ];
      for (const backdrop of glassBackdrops(p, g)) {
        for (const colour of colours) {
          expect(
            contrastRatio(colour, backdrop),
            `${colour} on ${backdrop}`,
          ).toBeGreaterThanOrEqual(MIN_CONTRAST);
        }
      }
    },
  );

  it("resolveGlass is null for other presets, custom and reduce transparency", () => {
    expect(resolveGlass(appearance({ preset: "midnight" }), system(true))).toBeNull();
    expect(resolveGlass(appearance({ preset: "glass" }), system(true, true))).toBeNull();
    const custom = { name: "Mine", colors: midnightDark() };
    expect(resolveGlass(appearance({ preset: CUSTOM_ID, custom }), system(true))).toBeNull();
    expect(resolveGlass(appearance({ preset: "gone" }), system(true))).toBeNull();
  });

  it("glass tokens are translucent with a light edge", () => {
    const tokens = themeTokens(glassPreset.dark, { opacity: 0.82, edge: 0.22 });
    expect(tokens["--color-tab"]).toBe("color-mix(in srgb, #0b0d12 82%, transparent)");
    expect(tokens["--color-edge"]).toBe("color-mix(in srgb, #ffffff 22%, transparent)");
    const overlay = (n: number) => `color-mix(in srgb, #f5f6f9 ${n}%, transparent)`;
    expect(tokens["--color-field"]).toBe(overlay(5));
    expect(tokens["--color-row-hover"]).toBe(overlay(7));
    expect(tokens["--color-quiet"]).toBe(overlay(8));
    expect(tokens["--color-you"]).toBe(overlay(9));
    expect(tokens["--color-code"]).toBe(overlay(10));
    expect(tokens["--color-quiet-hover"]).toBe(overlay(12));
  });

  it("glassBackdrops covers the tint and every overlay over white and black", () => {
    expect(glassBackdrops(glassPreset.dark, { opacity: 0.82, edge: 0.22 })).toHaveLength(14);
  });

  it("resolveGlass takes the variant from the mode, not the system", () => {
    expect(resolveGlass(appearance({ preset: "glass", mode: "light" }), system(true))).toEqual({
      opacity: 0.84,
      edge: 0.7,
    });
    expect(resolveGlass(appearance({ preset: "glass", mode: "dark" }), system(false))).toEqual({
      opacity: 0.82,
      edge: 0.22,
    });
    expect(resolveGlass(appearance({ preset: "glass", mode: "system" }), system(false))).toEqual({
      opacity: 0.84,
      edge: 0.7,
    });
  });

  it("solid themes have a transparent edge", () => {
    const tokens = themeTokens(midnightDark());
    expect(tokens["--color-edge"]).toBe("transparent");
    expect(tokens["--color-tab"]).toBe("#0a0a0b");
  });
});

describe("colour maths", () => {
  it("contrastRatio", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#336699", "#336699")).toBeCloseTo(1, 5);
    expect(contrastRatio("#123456", "#fedcba")).toBeCloseTo(contrastRatio("#fedcba", "#123456"), 8);
  });

  it("mix", () => {
    expect(mix("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(mix("#A0B1C2", "#ffffff", 0)).toBe("#a0b1c2");
  });

  it("HEX_PATTERN matches isHex", () => {
    const pattern = new RegExp(HEX_PATTERN);
    for (const value of ["#A0b1C2", "#abc", "a0b1c2", "#12", "#gggggg", "#a0b1c2ff", ""]) {
      expect(pattern.test(value)).toBe(isHex(value));
    }
  });

  it("isHex", () => {
    expect(isHex("#A0b1C2")).toBe(true);
    for (const bad of ["#abc", "a0b1c2", "#12", "#gggggg"]) {
      expect(isHex(bad)).toBe(false);
    }
  });
});

describe("resolving", () => {
  it("resolveVariant", () => {
    const v = (dark: boolean): SystemAppearance => ({
      dark,
      accent: null,
      reduceTransparency: false,
    });
    expect(resolveVariant("system", v(true))).toBe("dark");
    expect(resolveVariant("system", v(false))).toBe("light");
    expect(resolveVariant("light", v(true))).toBe("light");
    expect(resolveVariant("dark", v(false))).toBe("dark");
  });

  it("resolvePalette", () => {
    const midnight = PRESETS[0] as (typeof PRESETS)[number];
    expect(resolvePalette(appearance({}), SYSTEM).accent).toBe(midnight.dark.accent);
    expect(resolvePalette(appearance({ accent: "teal" }), SYSTEM).accent).toBe("#5fd0c4");
    expect(resolvePalette(appearance({ accent: "teal", mode: "light" }), SYSTEM).accent).toBe(
      "#0f8a7e",
    );
    expect(
      resolvePalette(appearance({ accent: "system" }), {
        dark: true,
        accent: "#112233",
        reduceTransparency: false,
      }).accent,
    ).toBe("#112233");
    expect(resolvePalette(appearance({ accent: "system" }), SYSTEM).accent).toBe("#0a84ff");
    expect(resolvePalette(appearance({ accent: "system", mode: "light" }), SYSTEM).accent).toBe(
      "#007aff",
    );
  });

  it("resolveAccent", () => {
    const system: SystemAppearance = { dark: true, accent: null, reduceTransparency: false };
    expect(resolveAccent("theme", "#123456", "dark", system)).toBe("#123456");
    expect(resolveAccent("nope", "#123456", "dark", system)).toBe("#123456");
    expect(
      resolveAccent("system", "#123456", "dark", {
        dark: true,
        accent: "#112233",
        reduceTransparency: false,
      }),
    ).toBe("#112233");
    expect(resolveAccent("system", "#123456", "dark", system)).toBe("#0a84ff");
    expect(resolveAccent("system", "#123456", "light", system)).toBe("#007aff");
    expect(resolveAccent("teal", "#123456", "light", system)).toBe("#0f8a7e");
  });

  it("resolvePalette uses the custom theme", () => {
    const colors: Palette = { ...midnightDark(), bg: "#101010", accent: "#abcdef" };
    const custom = { name: "Mine", colors };
    expect(resolvePalette(appearance({ preset: CUSTOM_ID, custom }), SYSTEM)).toEqual(colors);
    expect(
      resolvePalette(appearance({ preset: CUSTOM_ID, custom, accent: "teal" }), SYSTEM).accent,
    ).toBe("#5fd0c4");
  });

  it("unknown preset falls back to midnight", () => {
    expect(resolvePalette(appearance({ preset: "gone" }), SYSTEM)).toEqual(midnightDark());
  });

  it("custom preset id with no custom theme falls back to midnight", () => {
    expect(resolvePalette(appearance({ preset: CUSTOM_ID, custom: null }), SYSTEM)).toEqual(
      midnightDark(),
    );
  });

  it("unknown accent id falls back to the theme accent", () => {
    expect(resolvePalette(appearance({ accent: "nope" }), SYSTEM).accent).toBe(
      midnightDark().accent,
    );
  });

  it("every accent has both variants unless it is the theme accent", () => {
    for (const accent of ACCENTS) {
      const variants: Variant[] = ["dark", "light"];
      for (const v of variants) {
        expect(accent.id === "theme" ? accent[v] === null : isHex(accent[v] ?? "")).toBe(true);
      }
    }
  });
});

describe("accentFromSystem", () => {
  it("parses an rgba hex string", () => {
    expect(accentFromSystem("0a84ffff")).toBe("#0a84ff");
  });

  it("rejects malformed values", () => {
    for (const bad of ["", "zz84ffff", "0a84"]) {
      expect(accentFromSystem(bad)).toBeNull();
    }
  });
});

describe("themeList", () => {
  it("appends the custom theme last", () => {
    expect(themeList(appearance({})).map((t) => t.id)).toEqual(PRESETS.map((p) => p.id));
    const colors = midnightDark();
    const list = themeList(appearance({ custom: { name: "Mine", colors } }));
    const last = list[list.length - 1];
    expect(last).toEqual({
      id: CUSTOM_ID,
      name: "Mine",
      note: "Custom",
      dark: colors,
      light: colors,
    });
    expect(list).toHaveLength(PRESETS.length + 1);
  });
});

function midnightDark(): Palette {
  return { ...(PRESETS[0] as (typeof PRESETS)[number]).dark };
}
