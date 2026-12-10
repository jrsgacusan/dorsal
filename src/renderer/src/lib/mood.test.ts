import { describe, expect, it } from "vitest";
import { moodOf } from "./mood";

describe("moodOf", () => {
  it.each([
    ["amber", "needs-you"],
    ["blue", "busy"],
    ["grey", "done"],
    ["dim", "off"],
  ] as const)("maps %s to %s", (tone, mood) => {
    expect(moodOf(tone)).toBe(mood);
  });
});
