import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { menuSignature, parseMenu } from "./menu";

const tail: string[] = JSON.parse(
  readFileSync(join(import.meta.dirname, "fixtures", "screen-ask-menu.json"), "utf8"),
).result.terminal.tail;

describe("parseMenu", () => {
  it("parses the AskUserQuestion screen", () => {
    expect(parseMenu(tail)).toEqual({
      question: "Which colour?",
      options: [
        { key: "1", label: "Green", detail: "Choose green." },
        { key: "2", label: "Amber", detail: "Choose amber." },
        { key: "3", label: "Red", detail: "Choose red." },
      ],
      cursor: "1",
      block: [
        "  Ask · Colour",
        "  Which colour?",
        "    1. Green",
        "       Choose green.",
        "    2. Amber",
        "       Choose amber.",
        "    3. Red",
        "       Choose red.",
        "    4. Type something else",
      ],
      signature:
        "  Ask · Colour\n  Which colour?\n    1. Green\n       Choose green.\n    2. Amber\n       Choose amber.\n    3. Red\n       Choose red.\n    4. Type something else",
    });
  });

  it("tracks the cursor row", () => {
    const moved = tail.map((row) => {
      if (row.includes("1. Green")) return "    1. Green";
      if (row.includes("2. Amber")) return "  ❯ 2. Amber";
      return row;
    });
    const menu = parseMenu(moved);
    expect(menu?.cursor).toBe("2");
    expect(menu?.signature).toBe(parseMenu(tail)?.signature);
  });

  it("the signature covers the context above the question", () => {
    const withRow = (context: string) => {
      const rows = [...tail];
      rows.splice(3, 0, context);
      return parseMenu(rows)?.signature;
    };
    expect(withRow("  Bash(ls)")).toBeDefined();
    expect(withRow("  Bash(ls)")).not.toBe(withRow("  Bash(rm -rf x)"));
  });

  it("the signature ignores the cursor", () => {
    const second = tail.map((row) => {
      if (row.includes("1. Green")) return "    1. Green";
      if (row.includes("2. Amber")) return "  ❯ 2. Amber";
      return row;
    });
    expect(parseMenu(second)?.signature).toBe(parseMenu(tail)?.signature);
  });

  it("returns null for more than nine options", () => {
    const rows = [
      "  Which number?",
      ...Array.from({ length: 10 }, (_, index) => `    ${index + 1}. Option ${index + 1}`),
      "  ↑/↓ to navigate · enter to select · esc to cancel",
    ];
    expect(parseMenu(rows)).toBeNull();
  });

  it("the last footer wins", () => {
    const older = [
      "  Old question?",
      "  ❯ 1. Old yes",
      "    2. Old no",
      "  ↑/↓ to navigate · enter to select · esc to cancel",
      "───────────────────────────────────",
    ];
    const menu = parseMenu([...older, ...tail.slice(2)]);
    expect(menu?.question).toBe("Which colour?");
    expect(menu?.options.map((option) => option.label)).toEqual(["Green", "Amber", "Red"]);
  });

  it("drops free-text options", () => {
    const labels = parseMenu(tail)?.options.map((option) => option.label) ?? [];
    expect(labels).not.toContain("Type something else");
    expect(labels).not.toContain("Chat about this");
  });

  it("returns null with no footer", () => {
    expect(parseMenu(tail.slice(0, -1))).toBeNull();
  });

  it("returns null for an idle prompt", () => {
    expect(parseMenu(["❯", "  ⏵⏵ bypass permissions on"])).toBeNull();
  });

  it("returns null for a numbering gap", () => {
    const gap = tail.map((row) => (row.includes("2. Amber") ? "    4. Amber" : row));
    expect(parseMenu(gap)).toBeNull();
  });

  it("returns null for checkbox options", () => {
    const boxes = tail.map((row) => (row.includes("1. Green") ? "  ❯ 1. [ ] Green" : row));
    expect(parseMenu(boxes)).toBeNull();
  });

  it("returns null for a multi-question tab row", () => {
    const rows = [...tail];
    rows.splice(3, 0, "  ←  ☐ Colour  ☐ Size  ✔ Submit  →");
    expect(parseMenu(rows)).toBeNull();
  });

  it("returns null when only free-text options are left", () => {
    const rows = [
      "  Which colour?",
      "  ❯ 1. Type something else",
      "    2. Chat about this",
      "  ↑/↓ to navigate · enter to select · esc to cancel",
    ];
    expect(parseMenu(rows)).toBeNull();
  });
});

describe("menuSignature", () => {
  it("joins the question and the numbered labels", () => {
    expect(
      menuSignature("Which?", [
        { key: "1", label: "A", detail: "x" },
        { key: "2", label: "B", detail: "" },
      ]),
    ).toBe("Which?\n1. A\n2. B");
  });
});
