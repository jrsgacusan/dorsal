import Store from "electron-store";
import { ANCHORS } from "../shared/layout";
import type { Placement } from "../shared/layout";

export type { Placement };

export type StoreLike = {
  get(key: "placement"): Placement;
  set(key: "placement", value: Placement): void;
  onDidChange(key: "placement", callback: (value?: Placement) => void): () => void;
};

export const DEFAULT_PLACEMENT: Placement = {
  anchor: "menu-bar",
  displayId: null,
  displayLabel: null,
};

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

export function openSettingsStore(): StoreLike {
  return new Store<{ placement: Placement }>({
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
    },
    clearInvalidConfig: true,
  });
}
