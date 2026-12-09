import { describe, expect, it, vi } from "vitest";
import { createModeTracker } from "./mode";

describe("createModeTracker", () => {
  it("reports expanded, collapsed and hidden once each", () => {
    const onMode = vi.fn();
    const modes = createModeTracker(onMode);
    modes.setVisible(true);
    modes.setExpanded(true);
    modes.setExpanded(true);
    modes.setExpanded(false);
    modes.setVisible(false);
    modes.setVisible(false);
    expect(onMode.mock.calls).toEqual([["expanded"], ["collapsed"], ["hidden"]]);
  });

  it("stays hidden while hidden even if expanded changes", () => {
    const onMode = vi.fn();
    const modes = createModeTracker(onMode);
    modes.setVisible(false);
    modes.setExpanded(true);
    modes.setExpanded(false);
    expect(onMode.mock.calls).toEqual([["hidden"]]);
    modes.setVisible(true);
    expect(onMode.mock.calls).toEqual([["hidden"], ["collapsed"]]);
  });

  it("returns to expanded after a hide is reversed", () => {
    const onMode = vi.fn();
    const modes = createModeTracker(onMode);
    modes.setExpanded(true);
    modes.setVisible(false);
    modes.setVisible(true);
    expect(onMode.mock.calls).toEqual([["expanded"], ["hidden"], ["expanded"]]);
  });
});
