import { describe, expect, it, vi } from "vitest";
import { createScreenProbe } from "./screens";

describe("createScreenProbe", () => {
  it("passes the addon's screens and status items through", () => {
    const screens = [{ id: 1, safeAreaTop: 37, notch: { left: 663, right: 849 } }];
    const statusItems = [{ x: 1200, y: 0, width: 30, height: 37 }];
    const probe = createScreenProbe(() => ({
      screens: () => screens,
      statusItems: () => statusItems,
    }));
    expect(probe.screens()).toEqual(screens);
    expect(probe.statusItems()).toEqual(statusItems);
  });

  it("returns no geometry and logs once when the addon cannot load", () => {
    const log = vi.fn();
    const probe = createScreenProbe(() => {
      throw new Error("no addon");
    }, log);
    expect(probe.screens()).toEqual([]);
    expect(probe.screens()).toEqual([]);
    expect(probe.statusItems()).toEqual([]);
    expect(probe.statusItems()).toEqual([]);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith("screen geometry unavailable: no addon");
  });

  it("returns no geometry when a call throws", () => {
    const log = vi.fn();
    const probe = createScreenProbe(
      () => ({
        screens: () => {
          throw new Error("boom");
        },
        statusItems: () => [],
      }),
      log,
    );
    expect(probe.screens()).toEqual([]);
    expect(log).toHaveBeenCalledWith("screen geometry unavailable: boom");
  });
});
