import { describe, expect, it } from "vitest";
import { applyNonActivating, makeKeyWindow, resignKeyWindow } from "./panel";

const handle = Buffer.alloc(8);

describe("applyNonActivating", () => {
  it("reports ok when the addon accepts the window", () => {
    expect(applyNonActivating(handle, () => ({ makeNonActivating: () => true }))).toEqual({
      ok: true,
    });
  });

  it("reports the reason when the addon returns false", () => {
    expect(applyNonActivating(handle, () => ({ makeNonActivating: () => false }))).toEqual({
      ok: false,
      reason: "makeNonActivating returned false",
    });
  });

  it("reports the reason when the addon fails to load", () => {
    const load = () => {
      throw new Error("not built");
    };
    expect(applyNonActivating(handle, load)).toEqual({ ok: false, reason: "not built" });
  });

  it("reports the reason when the addon throws while applying", () => {
    const load = () => ({
      makeNonActivating: () => {
        throw new Error("bad handle");
      },
    });
    expect(applyNonActivating(handle, load)).toEqual({ ok: false, reason: "bad handle" });
  });
});

describe("makeKeyWindow", () => {
  it("reports ok when the window became key", () => {
    expect(makeKeyWindow(handle, () => ({ makeKey: () => true }))).toEqual({ ok: true });
  });

  it("reports the reason when the window did not become key", () => {
    expect(makeKeyWindow(handle, () => ({ makeKey: () => false }))).toEqual({
      ok: false,
      reason: "makeKey returned false",
    });
  });

  it("reports the reason when the addon fails to load", () => {
    const load = () => {
      throw new Error("not built");
    };
    expect(makeKeyWindow(handle, load)).toEqual({ ok: false, reason: "not built" });
  });
});

describe("resignKeyWindow", () => {
  it("returns ok when the addon resigns", () => {
    expect(resignKeyWindow(handle, () => ({ resignKey: () => true }))).toEqual({ ok: true });
  });

  it("reports false", () => {
    expect(resignKeyWindow(handle, () => ({ resignKey: () => false }))).toEqual({
      ok: false,
      reason: "resignKey returned false",
    });
  });

  it("reports a throw", () => {
    const load = () => {
      throw new Error("not built");
    };
    expect(resignKeyWindow(handle, load)).toEqual({ ok: false, reason: "not built" });
  });
});
