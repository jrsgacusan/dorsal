import { describe, expect, it, vi } from "vitest";
import { createRenameStore } from "./renames";
import { createMemoryStore } from "./settings";

describe("createRenameStore", () => {
  it("stores a name with the time it was set", () => {
    const renames = createRenameStore(createMemoryStore(), () => 5);
    renames.set("term_a", "Cart race", ["term_a"]);
    expect(renames.all()).toEqual({ term_a: { title: "Cart race", at: 5 } });
  });

  it("removes a name set to empty", () => {
    const renames = createRenameStore(createMemoryStore(), () => 5);
    renames.set("term_a", "Cart race", ["term_a"]);
    renames.set("term_a", "", ["term_a"]);
    expect(renames.all()).toEqual({});
  });

  it("prunes keys that are no longer kept", () => {
    const renames = createRenameStore(createMemoryStore(), () => 5);
    renames.set("term_a", "One", ["term_a"]);
    renames.set("term_b", "Two", ["term_b"]);
    expect(Object.keys(renames.all())).toEqual(["term_b"]);
  });

  it("keeps other kept names", () => {
    const renames = createRenameStore(createMemoryStore(), () => 5);
    renames.set("term_a", "One", ["term_a"]);
    renames.set("term_b", "Two", ["term_a", "term_b"]);
    expect(Object.keys(renames.all()).sort()).toEqual(["term_a", "term_b"]);
  });

  it("drops the named keys", () => {
    const renames = createRenameStore(createMemoryStore(), () => 5);
    renames.set("term_a", "One", ["term_a"]);
    renames.drop(["term_a"]);
    expect(renames.all()).toEqual({});
  });

  it("does not write when there is nothing to drop", () => {
    const store = createMemoryStore();
    const set = vi.spyOn(store, "set");
    createRenameStore(store, () => 5).drop([]);
    expect(set).not.toHaveBeenCalled();
  });
});
