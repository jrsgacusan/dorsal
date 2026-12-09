import { describe, expect, it } from "vitest";
import { createSeenStore } from "./seen";
import { createMemoryStore } from "./settings";

describe("createSeenStore", () => {
  it("sets since on first open and keeps it on the next open", () => {
    const store = createMemoryStore();
    createSeenStore(store, () => 1000);
    createSeenStore(store, () => 5000);
    expect(store.get("seen").since).toBe(1000);
  });

  it("counts a turn at or before since as seen", () => {
    const seen = createSeenStore(createMemoryStore(), () => 1000);
    expect(seen.isSeen("k", 900)).toBe(true);
    expect(seen.isSeen("k", 1000)).toBe(true);
    expect(seen.isSeen("k", 1500)).toBe(false);
  });

  it("marks a turn seen for that updatedAt only", () => {
    const seen = createSeenStore(createMemoryStore(), () => 1000);
    seen.mark("k", 2000, ["k"]);
    expect(seen.isSeen("k", 2000)).toBe(true);
    expect(seen.isSeen("k", 3000)).toBe(false);
  });

  it("marks a turn with no updatedAt", () => {
    const seen = createSeenStore(createMemoryStore(), () => 1000);
    expect(seen.isSeen("k", null)).toBe(false);
    seen.mark("k", null, ["k"]);
    expect(seen.isSeen("k", null)).toBe(true);
  });

  it("keeps a seen turn after Dorsal restarts", () => {
    const store = createMemoryStore();
    createSeenStore(store, () => 1000).mark("k", 2000, ["k"]);
    const restarted = createSeenStore(store, () => 9000);
    expect(restarted.isSeen("k", 2000)).toBe(true);
    expect(restarted.isSeen("k", 9500)).toBe(false);
  });

  it("does not treat Object prototype names as seen", () => {
    const seen = createSeenStore(createMemoryStore(), () => 1000);
    expect(seen.isSeen("constructor", 5000)).toBe(false);
    expect(seen.isSeen("toString", null)).toBe(false);
  });

  it("drops seen turns for agents that are gone", () => {
    const store = createMemoryStore();
    const seen = createSeenStore(store, () => 1000);
    seen.mark("a", 2000, ["a"]);
    seen.mark("b", 2000, ["b"]);
    expect(Object.keys(store.get("seen").turns)).toEqual(["b"]);
  });
});
