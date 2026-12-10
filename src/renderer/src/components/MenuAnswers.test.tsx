import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MenuPickResult, MenuView } from "../../../shared/agents";
import { MenuAnswers } from "./MenuAnswers";

afterEach(cleanup);

const VIEW: MenuView = {
  status: "ready",
  menu: {
    question: "Which colour?",
    options: [
      { key: "1", label: "Green", detail: "Choose green." },
      { key: "2", label: "Amber", detail: "Choose amber." },
    ],
    signature: "Which colour?\n1. Green\n2. Amber",
  },
};

function mount(pick: (option: string, signature: string) => Promise<MenuPickResult>) {
  const onOpen = vi.fn();
  const control = { view: VIEW, pick: vi.fn(pick) };
  render(<MenuAnswers control={control} onOpen={onOpen} opening={false} />);
  return { control, onOpen };
}

describe("MenuAnswers", () => {
  it("shows the question and one button per option", () => {
    mount(async () => ({ ok: true }));
    expect(screen.getByText("Which colour?")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Answer Green" })).not.toBeNull();
    expect(screen.getByRole("button", { name: "Answer Amber" })).not.toBeNull();
    expect(screen.getByText("Choose green.")).not.toBeNull();
  });

  it("picking sends the option and signature", async () => {
    const { control } = mount(async () => ({ ok: true }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Answer Amber" }));
    });
    expect(control.pick).toHaveBeenCalledWith("2", "Which colour?\n1. Green\n2. Amber");
  });

  it("option buttons are disabled while a pick runs", async () => {
    let finish: (result: MenuPickResult) => void = () => undefined;
    const { control } = mount(
      () =>
        new Promise<MenuPickResult>((resolve) => {
          finish = resolve;
        }),
    );
    const green = screen.getByRole("button", { name: "Answer Green" });
    const amber = screen.getByRole("button", { name: "Answer Amber" });
    await act(async () => {
      fireEvent.click(green);
      fireEvent.click(green);
      fireEvent.click(amber);
    });
    expect(control.pick).toHaveBeenCalledTimes(1);
    expect((green as HTMLButtonElement).disabled).toBe(true);
    expect((amber as HTMLButtonElement).disabled).toBe(true);
    expect(green.getAttribute("aria-busy")).toBe("true");
    await act(async () => {
      finish({ ok: true });
    });
    expect((green as HTMLButtonElement).disabled).toBe(false);
  });

  it("a changed menu shows the message inline", async () => {
    mount(async () => ({
      ok: false,
      reason: "changed",
      message: "This menu changed in Orca. Nothing was sent.",
    }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Answer Green" }));
    });
    expect(screen.getByRole("alert").textContent).toBe(
      "This menu changed in Orca. Nothing was sent.",
    );
  });

  it("a failed pick shows its message", async () => {
    mount(async () => ({ ok: false, reason: "failed", message: "Orca didn't take the key" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Answer Green" }));
    });
    expect(screen.getByRole("alert").textContent).toBe("Orca didn't take the key");
  });

  it("Open in Orca calls onOpen", () => {
    const { onOpen } = mount(async () => ({ ok: true }));
    fireEvent.click(screen.getByRole("button", { name: "Open in Orca" }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});
