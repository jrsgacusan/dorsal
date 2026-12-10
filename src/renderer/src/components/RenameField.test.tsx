import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RenameResult } from "../../../shared/agents";
import { useRename } from "@/hooks/useRename";
import { RenameField } from "./RenameField";

afterEach(cleanup);

function Harness({
  onRename,
  keyboard,
}: {
  onRename: (title: string) => Promise<RenameResult>;
  keyboard: (take: boolean) => void;
}) {
  const rename = useRename(onRename, keyboard);
  return (
    <div>
      <button type="button" onClick={() => rename.start("Fix the tax")}>
        begin
      </button>
      {rename.editing && <RenameField rename={rename} current="Fix the tax" />}
    </div>
  );
}

function open(onRename: (title: string) => Promise<RenameResult>, keyboard = vi.fn()) {
  render(<Harness onRename={onRename} keyboard={keyboard} />);
  fireEvent.click(screen.getByRole("button", { name: "begin" }));
  return { keyboard, input: screen.getByLabelText("Session title") as HTMLInputElement };
}

const accepted = async (): Promise<RenameResult> => ({ ok: true });

describe("RenameField", () => {
  it("is focused with its text selected on mount", () => {
    const { input } = open(accepted);
    expect(document.activeElement).toBe(input);
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe("Fix the tax".length);
  });

  it("shows the hint", () => {
    open(accepted);
    expect(screen.getByText("Leave it empty to go back to Orca's automatic title.")).not.toBeNull();
  });

  it("Enter sends one rename and closes", async () => {
    const onRename = vi.fn(accepted);
    const { input } = open(onRename);
    fireEvent.change(input, { target: { value: "New" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(screen.queryByLabelText("Session title")).toBeNull());
    expect(onRename).toHaveBeenCalledTimes(1);
    expect(onRename).toHaveBeenCalledWith("New");
  });

  it("Enter followed by blur sends one rename", async () => {
    const onRename = vi.fn(accepted);
    const { input } = open(onRename);
    fireEvent.change(input, { target: { value: "New" } });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.blur(input);
    await waitFor(() => expect(screen.queryByLabelText("Session title")).toBeNull());
    expect(onRename).toHaveBeenCalledTimes(1);
  });

  it("Escape cancels without a call and does not reach document listeners", () => {
    const onRename = vi.fn(accepted);
    const seen = vi.fn();
    document.addEventListener("keydown", seen);
    const { input } = open(onRename);
    fireEvent.keyDown(input, { key: "Escape" });
    document.removeEventListener("keydown", seen);
    expect(seen).not.toHaveBeenCalled();
    expect(onRename).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Session title")).toBeNull();
  });

  it("blur after Escape sends nothing", () => {
    const onRename = vi.fn(accepted);
    const { input } = open(onRename);
    fireEvent.change(input, { target: { value: "New" } });
    fireEvent.keyDown(input, { key: "Escape" });
    fireEvent.blur(input);
    expect(onRename).not.toHaveBeenCalled();
  });

  it("an empty name sends an empty title", async () => {
    const onRename = vi.fn(accepted);
    const { input } = open(onRename);
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(onRename).toHaveBeenCalledWith(""));
  });

  it("an unchanged name closes without a call", () => {
    const onRename = vi.fn(accepted);
    const { input } = open(onRename);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onRename).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Session title")).toBeNull();
  });

  it("a failed rename keeps the field and the typed text", async () => {
    const onRename = vi.fn(async (): Promise<RenameResult> => ({
      ok: false,
      message: "Orca CLI failed",
    }));
    const { input } = open(onRename);
    fireEvent.change(input, { target: { value: "New" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect((await screen.findByRole("alert")).textContent).toBe("Couldn't rename: Orca CLI failed");
    expect((screen.getByLabelText("Session title") as HTMLInputElement).value).toBe("New");
  });

  it("a thrown rename shows its message", async () => {
    const onRename = vi.fn(async (): Promise<RenameResult> => {
      throw new Error("boom");
    });
    const { input } = open(onRename);
    fireEvent.change(input, { target: { value: "New" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect((await screen.findByRole("alert")).textContent).toBe("Couldn't rename: boom");
  });

  it("is read-only and busy while saving", async () => {
    let finish: (result: RenameResult) => void = () => undefined;
    const onRename = vi.fn(
      () =>
        new Promise<RenameResult>((resolve) => {
          finish = resolve;
        }),
    );
    const { input } = open(onRename);
    fireEvent.change(input, { target: { value: "New" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(input.getAttribute("aria-busy")).toBe("true"));
    expect(input.readOnly).toBe(true);
    await act(async () => finish({ ok: true }));
  });

  it("takes the keyboard on start and gives it back on close", async () => {
    const { keyboard, input } = open(accepted);
    expect(keyboard).toHaveBeenLastCalledWith(true);
    fireEvent.keyDown(input, { key: "Escape" });
    expect(keyboard).toHaveBeenLastCalledWith(false);
  });
});
