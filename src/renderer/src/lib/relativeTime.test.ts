import { describe, expect, it } from "vitest";
import { relativeTime } from "./relativeTime";

const NOW = 1_800_000_000_000;

describe("relativeTime", () => {
  it("is empty without a timestamp", () => {
    expect(relativeTime(null, NOW)).toBe("");
  });

  it("shows seconds", () => {
    expect(relativeTime(NOW - 12_000, NOW)).toBe("12s");
  });

  it("shows 0s under one second and for a future timestamp", () => {
    expect(relativeTime(NOW - 400, NOW)).toBe("0s");
    expect(relativeTime(NOW + 5_000, NOW)).toBe("0s");
  });

  it("shows minutes", () => {
    expect(relativeTime(NOW - 4 * 60_000, NOW)).toBe("4m");
  });

  it("shows hours", () => {
    expect(relativeTime(NOW - 90 * 60_000, NOW)).toBe("1h");
  });

  it("shows days", () => {
    expect(relativeTime(NOW - 50 * 3_600_000, NOW)).toBe("2d");
  });
});
