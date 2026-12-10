import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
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

  it("exposes the viewport element and its scroll events", () => {
    const viewportRef = createRef<HTMLDivElement>();
    const onViewportScroll = vi.fn();
    render(
      <ScrollArea viewportRef={viewportRef} onViewportScroll={onViewportScroll}>
        <p>inside</p>
      </ScrollArea>,
    );
    const viewport = screen.getByText("inside").parentElement?.parentElement;
    expect(viewportRef.current).toBe(viewport);
    fireEvent.scroll(viewportRef.current as HTMLDivElement);
    expect(onViewportScroll).toHaveBeenCalledTimes(1);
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

  it("keeps its content as wide as the viewport for a long unbroken line", () => {
    const line = "x".repeat(2000);
    render(
      <ScrollArea>
        <p>{line}</p>
      </ScrollArea>,
    );
    const content = screen.getByText(line).parentElement;
    expect(content?.getAttribute("role")).toBe("presentation");
    expect(content?.style.minWidth).toBe("0");
  });
});
