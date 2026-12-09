import { describe, expect, it, vi } from "vitest";
import { createScreenProbe } from "./screens";

describe("createScreenProbe", () => {
  it("passes the addon's screens through", () => {
    const screens = [{ id: 1, safeAreaTop: 37, notch: { left: 663, right: 849 } }];
    const probe = createScreenProbe(() => ({ screens: () => screens }));
    expect(probe.screens()).toEqual(screens);
  });

  it("returns no geometry and logs once when the addon cannot load", () => {
    const log = vi.fn();
    const probe = createScreenProbe(() => {
      throw new Error("no addon");
    }, log);
    expect(probe.screens()).toEqual([]);
    expect(probe.screens()).toEqual([]);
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
      }),
      log,
    );
    expect(probe.screens()).toEqual([]);
    expect(log).toHaveBeenCalledWith("screen geometry unavailable: boom");
  });
});
