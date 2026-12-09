import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ScrollArea } from "./scroll-area";

describe("ScrollArea", () => {
  afterEach(cleanup);

  it("renders its children inside a Base UI viewport", () => {
    const { container } = render(
      <ScrollArea>
        <p>inside</p>
      </ScrollArea>,
    );
    const root = container.querySelector('[data-slot="scroll-area"]');
    expect(root).not.toBeNull();
    expect(root?.contains(screen.getByText("inside"))).toBe(true);
  });

  it("puts the caller's max height on the viewport", () => {
    render(
      <ScrollArea style={{ maxHeight: 120 }}>
        <p>inside</p>
      </ScrollArea>,
    );
    const viewport = screen.getByText("inside").parentElement?.parentElement;
    expect(viewport?.style.maxHeight).toBe("120px");
  });

  it("hides the scrollbar until hovering or scrolling", () => {
    const { container } = render(
      <ScrollArea>
        <p>inside</p>
      </ScrollArea>,
    );
    const scrollbar = container.querySelector('[data-orientation="vertical"]');
    expect(scrollbar).not.toBeNull();
    const className = scrollbar?.getAttribute("class") ?? "";
    expect(className).toContain("opacity-0");
    expect(className).toContain("data-hovering:opacity-100");
    expect(className).toContain("data-scrolling:opacity-100");
  });
});
