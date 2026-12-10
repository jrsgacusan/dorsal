import Store from "electron-store";
import { z } from "zod";
import { ANCHORS } from "../shared/layout";
import type { Placement } from "../shared/layout";
import type { RenameRecord } from "./renames";
import {
  ACCENT_IDS,
  CUSTOM_ID,
  DEFAULT_APPEARANCE,
  DEFAULT_SKIM,
  SKIM_FINISHES,
  HEX_PATTERN,
  PALETTE_KEYS,
  PRESET_IDS,
} from "../shared/theme";
import type { Appearance, PaletteKey } from "../shared/theme";
import type { SeenRecord } from "./seen";

export type { Placement };

export const DEFAULT_SHORTCUT = "Alt+Shift+Command+D";

export const DEFAULT_PLACEMENT: Placement = {
  anchor: "menu-bar",
  displayId: null,
  displayLabel: null,
};

const hexColour = z.string().regex(new RegExp(HEX_PATTERN));

export const appearanceSchema = z
  .object({
    skim: z
      .object({ enabled: z.boolean(), finish: z.enum(SKIM_FINISHES), still: z.boolean() })
      .default(DEFAULT_SKIM),
    mode: z.enum(["system", "light", "dark"]),
    preset: z.enum([...PRESET_IDS, CUSTOM_ID]),
    accent: z.enum(ACCENT_IDS),
    custom: z
      .object({
        name: z.string().trim().min(1).max(40),
        colors: z.object(
          Object.fromEntries(PALETTE_KEYS.map((key) => [key, hexColour])) as Record<
            PaletteKey,
            typeof hexColour
          >,
        ),
      })
      .nullable(),
  })
  .refine((value) => value.preset !== CUSTOM_ID || value.custom !== null, {
    message: "custom preset needs a custom theme",
    path: ["custom"],
  });

export type Settings = {
  placement: Placement;
  shortcut: string;
  seen: SeenRecord;
  renames: RenameRecord;
  menuAnswers: boolean;
  appearance: Appearance;
};

export type StoreLike = {
  get<K extends keyof Settings>(key: K): Settings[K];
  set<K extends keyof Settings>(key: K, value: Settings[K]): void;
  onDidChange<K extends keyof Settings>(
    key: K,
    callback: (value?: Settings[K]) => void,
  ): () => void;
};

const DEFAULT_SEEN: SeenRecord = { since: null, turns: {} };

const DEFAULTS: Settings = {
  placement: DEFAULT_PLACEMENT,
  shortcut: DEFAULT_SHORTCUT,
  seen: DEFAULT_SEEN,
  renames: {},
  menuAnswers: false,
  appearance: DEFAULT_APPEARANCE,
};

export function createShortcutSettings(store: StoreLike) {
  return {
    get: () => store.get("shortcut"),
    set: (value: string) => store.set("shortcut", value),
    onChange: (listener: (value: string) => void) =>
      store.onDidChange("shortcut", (value) => listener(value ?? DEFAULT_SHORTCUT)),
  };
}

export function createMenuSettings(store: StoreLike) {
  return {
    get: () => store.get("menuAnswers"),
    set: (value: boolean) => store.set("menuAnswers", value),
    onChange: (listener: (value: boolean) => void) =>
      store.onDidChange("menuAnswers", (value) => listener(value ?? false)),
  };
}

export function createAppearanceSettings(store: StoreLike) {
  const read = (value: unknown): Appearance => {
    const parsed = appearanceSchema.safeParse(value);
    if (parsed.success) return parsed.data;
    if (value !== undefined) {
      console.warn("stored appearance is invalid, using defaults", parsed.error.issues);
    }
    return DEFAULT_APPEARANCE;
  };
  return {
    get: (): Appearance => read(store.get("appearance")),
    set: (next: Appearance): void => store.set("appearance", next),
    onChange: (listener: (value: Appearance) => void): (() => void) =>
      store.onDidChange("appearance", (value) => listener(read(value))),
  };
}

export function createPlacementSettings(store: StoreLike) {
  return {
    get(): Placement {
      return store.get("placement");
    },
    set(next: Placement): void {
      store.set("placement", next);
    },
    onChange(listener: (value: Placement) => void): () => void {
      return store.onDidChange("placement", (value) => listener(value ?? DEFAULT_PLACEMENT));
    },
  };
}

export function createMemoryStore(): StoreLike {
  const values: Settings = { ...DEFAULTS };
  const listeners = new Map<keyof Settings, Set<(value?: never) => void>>();
  return {
    get: (key) => values[key],
    set: (key, value) => {
      values[key] = value;
      for (const listener of listeners.get(key) ?? []) listener(value as never);
    },
    onDidChange: (key, callback) => {
      const set = listeners.get(key) ?? new Set();
      listeners.set(key, set);
      const listener = callback as (value?: never) => void;
      set.add(listener);
      return () => {
        set.delete(listener);
      };
    },
  };
}

export function openSettingsStore(): StoreLike {
  try {
    return new Store<Settings>({
      schema: {
        placement: {
          type: "object",
          properties: {
            anchor: { enum: [...ANCHORS] },
            displayId: { type: ["integer", "null"] },
            displayLabel: { type: ["string", "null"] },
          },
          required: ["anchor", "displayId", "displayLabel"],
          default: DEFAULT_PLACEMENT,
        },
        shortcut: { type: "string", default: DEFAULT_SHORTCUT },
        seen: {
          type: "object",
          properties: {
            since: { type: ["number", "null"] },
            turns: { type: "object", additionalProperties: { type: ["number", "null"] } },
          },
          required: ["since", "turns"],
          default: DEFAULT_SEEN,
        },
        renames: {
          type: "object",
          additionalProperties: {
            type: "object",
            properties: { title: { type: "string" }, at: { type: "number" } },
            required: ["title", "at"],
          },
          default: {},
        },
        menuAnswers: { type: "boolean", default: false },
        appearance: { type: "object", default: DEFAULT_APPEARANCE },
      },
      watch: true,
      clearInvalidConfig: true,
    });
  } catch (error) {
    console.error("settings could not be opened, using defaults for this session", error);
    return createMemoryStore();
  }
}
