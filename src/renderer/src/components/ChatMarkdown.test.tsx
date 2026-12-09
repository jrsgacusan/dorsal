import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatMarkdown } from "./ChatMarkdown";

afterEach(cleanup);

describe("ChatMarkdown", () => {
  it("renders inline code, a code block and a list", () => {
    const text = "Use `x`\n\n```\nconst a = 1\n```\n\n- one\n- two";
    const { container } = render(<ChatMarkdown text={text} onLink={vi.fn()} />);
    expect(container.querySelector("p code")?.textContent).toBe("x");
    expect(container.querySelector("pre")?.textContent).toContain("const a = 1");
    expect(container.querySelectorAll("li")).toHaveLength(2);
    expect(container.textContent).not.toContain("`");
    expect(container.textContent).not.toContain("- ");
  });

  it("sets the mockup text size on every block and greys the bullets", () => {
    const { container } = render(<ChatMarkdown text={"- one\n- two"} onLink={vi.fn()} />);
    const wrapper = container.querySelector("li")?.closest("div");
    expect(wrapper?.className).toContain("text-[13px]");
    expect(wrapper?.className).toContain("leading-[19px]");
    expect(container.querySelector("ul")?.className).toContain("marker:text-[#9396A0]");
  });

  it("clicking a link calls onLink and does not navigate", () => {
    const onLink = vi.fn();
    render(<ChatMarkdown text="[site](https://example.com/)" onLink={onLink} />);
    const proceeded = fireEvent.click(screen.getByRole("link", { name: "site" }));
    expect(proceeded).toBe(false);
    expect(onLink).toHaveBeenCalledWith("https://example.com/");
  });

  it("drops javascript links", () => {
    const onLink = vi.fn();
    const { container } = render(<ChatMarkdown text="[x](javascript:alert(1))" onLink={onLink} />);
    const anchors = Array.from(container.querySelectorAll("a"));
    for (const anchor of anchors) {
      expect(anchor.getAttribute("href") ?? "").toBe("");
      fireEvent.click(anchor);
    }
    expect(onLink).not.toHaveBeenCalled();
    expect(container.querySelector("a[href^='javascript']")).toBeNull();
  });
});
