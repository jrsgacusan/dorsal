import Store from "electron-store";
import { ANCHORS } from "../shared/layout";
import type { Placement } from "../shared/layout";
import type { RenameRecord } from "./renames";
import type { SeenRecord } from "./seen";

export type { Placement };

export const DEFAULT_SHORTCUT = "Alt+Shift+Command+D";

export const DEFAULT_PLACEMENT: Placement = {
  anchor: "menu-bar",
  displayId: null,
  displayLabel: null,
};

export type Settings = {
  placement: Placement;
  shortcut: string;
  seen: SeenRecord;
  renames: RenameRecord;
  menuAnswers: boolean;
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
      },
      watch: true,
      clearInvalidConfig: true,
    });
  } catch (error) {
    console.error("settings could not be opened, using defaults for this session", error);
    return createMemoryStore();
  }
}
