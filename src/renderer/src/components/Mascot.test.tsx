import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_SKIM, SKIM_FINISHES } from "../../../shared/theme";
import { SkimContext } from "@/hooks/useSkim";
import type { Mood } from "@/lib/summary";
import { Mascot } from "./Mascot";

afterEach(cleanup);

describe("Skim", () => {
  it.each(["busy", "needs-you", "idle", "done", "sleeping", "off", "error"] as const)(
    "renders the %s pose at pill size",
    (mood) => {
      const { container } = render(<Mascot mood={mood} surface="pill" />);
      expect(container.firstElementChild?.getAttribute("data-mood")).toBe(mood);
      expect(container.firstElementChild?.getAttribute("width")).toBe("28");
      expect(container.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
      expect(container.querySelector("[data-gesture]")).toBeNull();
    },
  );
  it.each(SKIM_FINISHES)("draws the %s finish", (finish) => {
    const { container } = render(<Mascot mood="idle" finish={finish} size={42} />);
    expect(container.firstElementChild?.getAttribute("data-finish")).toBe(finish);
  });
  it("keeps the drawing across identical polls and shows a single sleeping character at 52 px", () => {
    const renderSleep = () => <Mascot surface="empty" size={52} mood="sleeping" />;
    const { container, rerender } = render(renderSleep());
    const svg = container.firstChild;
    rerender(renderSleep());
    expect(container.firstChild).toBe(svg);
    expect(container.querySelectorAll("svg")).toHaveLength(1);
    expect(container.firstElementChild?.getAttribute("width")).toBe("52");
  });
  it("uses the still setting to stop both swim layers", () => {
    const content = (still: boolean) => (
      <SkimContext.Provider
        value={{
          mood: "busy",
          preferences: { ...DEFAULT_SKIM, still },
          cue: null,
          greet: () => undefined,
        }}
      >
        <Mascot mood="busy" surface="pill" />
      </SkimContext.Provider>
    );
    const { container, rerender } = render(content(false));
    expect(container.querySelector(".loop-bob")).not.toBeNull();
    expect(container.querySelector(".loop-ripple")).not.toBeNull();
    rerender(content(true));
    expect(container.querySelector(".loop-bob,.loop-ripple")).toBeNull();
  });
  it("removes the artwork when disabled", () => {
    const mood: Mood = "error";
    const { container } = render(
      <SkimContext.Provider
        value={{
          mood,
          preferences: { ...DEFAULT_SKIM, enabled: false },
          cue: null,
          greet: () => undefined,
        }}
      >
        <Mascot mood={mood} />
      </SkimContext.Provider>,
    );
    expect(container.firstChild).toBeNull();
  });
});
