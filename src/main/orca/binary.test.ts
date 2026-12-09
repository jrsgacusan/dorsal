import { describe, expect, it } from "vitest";
import { findOrcaBinary } from "./binary";

describe("findOrcaBinary", () => {
  it("uses ORCA_CLI_PATH when it exists", () => {
    const found = findOrcaBinary(
      { ORCA_CLI_PATH: "/custom/orca" },
      (path) => path === "/custom/orca",
    );
    expect(found).toBe("/custom/orca");
  });

  it("falls back to the app bundle path", () => {
    const found = findOrcaBinary(
      { ORCA_CLI_PATH: "/custom/orca" },
      (path) => path === "/Applications/Orca.app/Contents/Resources/bin/orca",
    );
    expect(found).toBe("/Applications/Orca.app/Contents/Resources/bin/orca");
  });

  it("returns undefined when no candidate exists", () => {
    expect(findOrcaBinary({}, () => false)).toBeUndefined();
  });
});
