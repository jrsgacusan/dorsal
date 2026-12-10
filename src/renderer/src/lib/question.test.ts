import { describe, expect, it } from "vitest";
import { splitQuestion } from "./question";

describe("splitQuestion", () => {
  it("keeps a short question whole", () => {
    expect(splitQuestion("Which migration should I keep?")).toEqual({
      context: "",
      question: "Which migration should I keep?",
    });
  });

  it("splits the trailing question from the text before it", () => {
    expect(
      splitQuestion("I ran the tests. Two failed in auth! Should I fix them or skip them?"),
    ).toEqual({
      context: "I ran the tests. Two failed in auth!",
      question: "Should I fix them or skip them?",
    });
  });

  it("keeps a question that spans a colon together", () => {
    expect(splitQuestion("Done. Which one: A or B?")).toEqual({
      context: "Done.",
      question: "Which one: A or B?",
    });
  });

  it("takes only the last question when there are several", () => {
    expect(splitQuestion("Ready? I pushed it. Merge now?")).toEqual({
      context: "Ready? I pushed it.",
      question: "Merge now?",
    });
  });

  it("ignores trailing whitespace", () => {
    expect(splitQuestion("Built it. Ship it?  ")).toEqual({
      context: "Built it.",
      question: "Ship it?",
    });
  });

  it("returns null when the text does not end with a question", () => {
    expect(splitQuestion("All done. Tests pass.")).toBeNull();
  });

  it("returns null for empty text", () => {
    expect(splitQuestion("")).toBeNull();
  });
});
