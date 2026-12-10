import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ChatEntry, ChatStep } from "../../../shared/agents";
import { RichChat } from "./RichChat";

afterEach(cleanup);

function tool(title: string, pending = false): ChatStep {
  return {
    kind: "tool",
    name: "Bash",
    title,
    detail: null,
    output: null,
    error: false,
    pending,
    file: null,
    diff: null,
  };
}

function work(steps: ChatStep[], ms: number | null = null): ChatEntry {
  return { kind: "work", steps, ms };
}

const ask: ChatEntry = { kind: "user", text: "Ship it", at: 1 };

function header(container: HTMLElement): string {
  return container.querySelector("[data-slot=work] > summary")?.textContent ?? "";
}

describe("RichChat", () => {
  it("keeps the running group closed with a steady header while steps come and go", () => {
    const { container, rerender } = render(
      <RichChat entries={[ask, work([tool("one", true)])]} onLink={() => {}} />,
    );
    const group = container.querySelector<HTMLDetailsElement>("[data-slot=work]");
    expect(group?.open).toBe(false);
    expect(header(container)).toBe("Working");
    for (const steps of [
      [tool("one"), tool("two", true)],
      [tool("one"), tool("two"), tool("three")],
    ]) {
      rerender(<RichChat entries={[ask, work(steps)]} onLink={() => {}} />);
      expect(container.querySelector<HTMLDetailsElement>("[data-slot=work]")).toBe(group);
      expect(group?.open).toBe(false);
      expect(header(container)).toBe("Working");
    }
  });

  it("leaves a group the reader opened open as the turn ends", () => {
    const { container, rerender } = render(
      <RichChat entries={[ask, work([tool("one", true)])]} onLink={() => {}} />,
    );
    const group = container.querySelector<HTMLDetailsElement>("[data-slot=work]");
    if (group) group.open = true;
    rerender(
      <RichChat
        entries={[
          ask,
          work([tool("one"), tool("two")], 3000),
          { kind: "agent", text: "Done", at: 4 },
        ]}
        onLink={() => {}}
      />,
    );
    expect(group?.open).toBe(true);
    expect(header(container)).toBe("Worked for 3s· 2 steps");
  });
});
