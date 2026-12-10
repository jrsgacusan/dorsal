import { describe, expect, it } from "vitest";
import { plainText } from "./plainText";

describe("plainText", () => {
  it("drops bold marks", () => {
    expect(plainText("**#21 keeps going:** done")).toBe("#21 keeps going: done");
  });

  it("keeps inline code without backticks", () => {
    expect(plainText("run `pnpm check` now")).toBe("run pnpm check now");
  });

  it("keeps link text and drops the address", () => {
    expect(plainText("see [the PR](https://x.y/1)")).toBe("see the PR");
  });

  it("separates a heading from the text after it", () => {
    expect(plainText("## Heading\n\ntext")).toBe("Heading text");
  });

  it("puts a space between table cells and rows", () => {
    expect(plainText("| Agent | State |\n| --- | --- |\n| a | done |")).toBe("Agent State a done");
  });

  it("handles nested marks", () => {
    expect(plainText("**bold `code`**")).toBe("bold code");
  });

  it("keeps a bare address as text", () => {
    expect(plainText("open https://x.y/1 now")).toBe("open https://x.y/1 now");
  });

  it("uses the alt text of an image", () => {
    expect(plainText("![diagram](https://x.y/a.png) here")).toBe("diagram here");
  });

  it("keeps inline HTML text", () => {
    expect(plainText("Use Array<string> here")).toBe("Use Array<string> here");
  });

  it("drops pipes from a table fragment without a delimiter row", () => {
    expect(plainText("| Agent | State |")).toBe("Agent State");
  });

  it("drops a pipe after a bold mark", () => {
    expect(plainText("**#21 keeps going:** | Agent")).toBe("#21 keeps going: Agent");
  });

  it("keeps pipes inside inline code", () => {
    expect(plainText("`a | b`")).toBe("a | b");
  });

  it("gives an empty string for an empty message", () => {
    expect(plainText("")).toBe("");
  });
});
