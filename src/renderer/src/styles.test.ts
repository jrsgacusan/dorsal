import { describe, expect, it } from "vitest";
import { PRESETS, themeTokens } from "../../shared/theme";

type NodeFs = { readFileSync: (path: string, encoding: "utf8") => string };

const nodeFs = "node:fs";
const { readFileSync } = (await import(nodeFs)) as NodeFs;
const css = readFileSync("src/renderer/src/styles.css", "utf8");

function declared(): Map<string, string> {
  const found = new Map<string, string>();
  for (const match of css.matchAll(/(--color-[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    found.set(match[1] as string, (match[2] as string).trim().toLowerCase());
  }
  return found;
}

describe("styles.css", () => {
  it("styles.css defaults match midnight dark", () => {
    const tokens = themeTokens((PRESETS[0] as (typeof PRESETS)[number]).dark);
    const found = declared();
    for (const name of ["--color-tab", "--color-panel-solid", "--color-text-1", "--color-accent"]) {
      expect(found.has(name)).toBe(true);
    }
    const drift = Object.entries(tokens)
      .filter(([name, value]) => found.has(name) && found.get(name) !== value.toLowerCase())
      .map(([name, value]) => `${name}: css ${found.get(name)}, theme ${value.toLowerCase()}`);
    expect(drift).toEqual([]);
  });
});
