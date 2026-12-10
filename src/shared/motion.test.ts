import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  SKIM_MOTION,
  LOOP_BOB_S,
  LOOP_RIPPLE_S,
  LOOP_SHIMMER_S,
  LOOP_SPIN_S,
  LOOP_VARS,
  STATE_POP,
  STATE_POPOUT,
  CLOSE_MS,
  COLLAPSE_CONTENT_MS,
  COLLAPSE_LAND_MS,
  COLLAPSE_ROW_FADE,
  collapseRowDelay,
  CLOSE_SPRING,
  FADE_IN,
  FADE_OUT,
  FILLET_FADE_IN,
  INSTANT,
  OPENING_MS,
  OPEN_MS,
  OPEN_SPRING,
  PILL_FADE_IN,
  ROW_STAGGER_S,
  rowDelay,
} from "./motion";

describe("motion settings", () => {
  it("closes in 60 to 70% of the open time", () => {
    const springRatio = CLOSE_SPRING.visualDuration / OPEN_SPRING.visualDuration;
    const msRatio = CLOSE_MS / OPEN_MS;
    expect(springRatio).toBeGreaterThanOrEqual(0.6);
    expect(springRatio).toBeLessThanOrEqual(0.7);
    expect(msRatio).toBeGreaterThanOrEqual(0.6);
    expect(msRatio).toBeLessThanOrEqual(0.7);
  });

  it("closes in 225 ms", () => {
    expect(CLOSE_MS).toBe(225);
  });

  it("opens with a slight bounce and closes with none", () => {
    expect(OPEN_SPRING.bounce).toBeGreaterThan(0);
    expect(OPEN_SPRING.bounce).toBeLessThan(0.3);
    expect(CLOSE_SPRING.bounce).toBe(0);
  });

  it("staggers rows 30 to 50 ms apart", () => {
    expect(ROW_STAGGER_S * 1000).toBeGreaterThanOrEqual(30);
    expect(ROW_STAGGER_S * 1000).toBeLessThanOrEqual(50);
    expect(rowDelay(3) - rowDelay(2)).toBeCloseTo(ROW_STAGGER_S, 10);
  });

  it("fades content out faster than the shape closes", () => {
    expect(FADE_OUT.duration).toBeLessThan(CLOSE_SPRING.visualDuration);
  });

  it("has an instant transition", () => {
    expect(INSTANT).toEqual({ duration: 0 });
  });

  it("fades content in after most of the open", () => {
    expect(FADE_IN.delay).toBeGreaterThanOrEqual(0.25);
    expect(OPENING_MS).toBe(OPEN_MS + FADE_IN.delay * 1000);
  });

  it("fades the pill in by the end of the collapse", () => {
    expect(PILL_FADE_IN.delay + PILL_FADE_IN.duration).toBeCloseTo(CLOSE_MS / 1000, 10);
    expect(PILL_FADE_IN.delay).toBeGreaterThanOrEqual(FADE_OUT.duration);
    expect(PILL_FADE_IN.delay).toBeGreaterThan(0);
  });

  it("fades the fillets in from the start of the open", () => {
    expect(FILLET_FADE_IN).not.toHaveProperty("delay");
    expect(FILLET_FADE_IN.duration).toBe(FADE_IN.duration);
  });

  it("has no delay on the close spring", () => {
    expect(CLOSE_SPRING).not.toHaveProperty("delay");
  });
});

describe("loop settings", () => {
  it("matches the mockup timings", () => {
    expect([LOOP_SPIN_S, LOOP_BOB_S, LOOP_RIPPLE_S, LOOP_SHIMMER_S]).toEqual([1, 2.4, 1.6, 2.4]);
    expect(LOOP_VARS["--loop-spin"]).toBe("1s");
    expect(LOOP_VARS["--loop-bob"]).toBe("2.4s");
    expect(LOOP_VARS["--loop-ripple"]).toBe("1.6s");
    expect(LOOP_VARS["--loop-shimmer"]).toBe("2.4s");
  });

  it("pops in with a slight bounce and out faster", () => {
    expect(STATE_POP.bounce).toBeGreaterThan(0);
    expect(STATE_POP.bounce).toBeLessThan(0.3);
    expect(STATE_POPOUT.duration).toBeLessThan(STATE_POP.visualDuration);
  });

  it("sets every loop variable loops.css reads", () => {
    const css = readFileSync(join(import.meta.dirname, "../renderer/src/loops.css"), "utf8");
    const names = new Set([...css.matchAll(/var\((--loop-[a-z-]+)/g)].map((match) => match[1]));
    expect(names.size).toBeGreaterThan(0);
    for (const name of names) expect(Object.keys(LOOP_VARS)).toContain(name);
  });
});

describe("finite motion settings", () => {
  it("gives a new question one bounded double breach", () => {
    expect(SKIM_MOTION.breach.duration).toBe(1.08);
    expect(
      SKIM_MOTION.breach.transform.filter((frame) => frame.includes("translateY(-")),
    ).toHaveLength(2);
    expect(SKIM_MOTION.breach.transform.at(-1)).toBe("none");
  });
  it("lands the collapse at 60 to 70% of the open", () => {
    const ratio = COLLAPSE_LAND_MS / OPENING_MS;
    expect(ratio).toBeGreaterThanOrEqual(0.6);
    expect(ratio).toBeLessThanOrEqual(0.7);
  });

  it("fades every row out by the content time", () => {
    for (const count of [1, 5, 30]) {
      expect(
        collapseRowDelay(count - 1, count) * 1000 + COLLAPSE_ROW_FADE.duration * 1000,
      ).toBeLessThanOrEqual(COLLAPSE_CONTENT_MS);
      expect(collapseRowDelay(0, count)).toBe(0);
    }
  });

  it("lands the pill label with the shape", () => {
    expect((PILL_FADE_IN.delay + PILL_FADE_IN.duration) * 1000).toBeCloseTo(CLOSE_MS, 6);
  });
});
