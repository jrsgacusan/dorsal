import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(process.cwd(), "src/renderer/src/styles.css"), "utf8");

function rulesFor(selector: string): string[] {
  const bodies: string[] = [];
  for (const [, selectors = "", body = ""] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const names = selectors.split(",").map((part) => part.trim());
    if (names.includes(selector)) bodies.push(body);
  }
  return bodies;
}

describe("styles.css", () => {
  it.each(["html", "body", "#root"])(
    "%s fills the window, so a shrinking shape is not clipped to the pill's height",
    (selector) => {
      const bodies = rulesFor(selector).join("\n");
      expect(bodies).toMatch(/(^|[;\s])height:\s*100%/);
    },
  );
});
