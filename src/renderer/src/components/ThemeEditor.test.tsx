import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HEX_HINT, PRESETS } from "../../../shared/theme";
import type { Palette } from "../../../shared/theme";
import { ThemeEditor } from "./ThemeEditor";

afterEach(cleanup);

const START: Palette = { ...(PRESETS[0] as (typeof PRESETS)[number]).dark };

function mount(start: Palette = START) {
  const onSave = vi.fn();
  const onCancel = vi.fn();
  const onDraft = vi.fn();
  const view = render(
    <ThemeEditor
      start={start}
      startName="My theme"
      onSave={onSave}
      onCancel={onCancel}
      onDraft={onDraft}
    />,
  );
  return { onSave, onCancel, onDraft, ...view };
}

function hex(label: string): HTMLInputElement {
  return screen.getByLabelText(label) as HTMLInputElement;
}

describe("ThemeEditor", () => {
  it("a low-contrast text colour shows a warning", () => {
    mount({ ...START, text: "#5d6069" });
    const status = screen.getByRole("status");
    expect(status.textContent).toContain("Text on background is");
    expect(status.textContent).toContain("You can still save it.");
  });

  it("passing colours show the pass note", () => {
    mount();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByText(/Both pass 4\.5:1\./)).not.toBeNull();
  });

  it("an invalid hex is flagged and Save is disabled", () => {
    const { onDraft } = mount();
    const save = screen.getByRole("button", { name: "Save as theme" });
    expect(save.hasAttribute("disabled")).toBe(false);
    fireEvent.change(hex("Background"), { target: { value: "#12" } });
    expect(hex("Background").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText(HEX_HINT)).not.toBeNull();
    expect(save.hasAttribute("disabled")).toBe(true);
    expect(onDraft).not.toHaveBeenCalled();
  });

  it("Save is disabled while the name is empty", () => {
    mount();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "   " } });
    expect(screen.getByRole("button", { name: "Save as theme" }).hasAttribute("disabled")).toBe(
      true,
    );
  });

  it("each valid edit sends a draft", () => {
    const { onDraft } = mount();
    fireEvent.change(hex("Background"), { target: { value: "#112233" } });
    expect(onDraft).toHaveBeenLastCalledWith({ ...START, bg: "#112233" });
    fireEvent.change(screen.getByLabelText("Accent colour picker"), {
      target: { value: "#445566" },
    });
    expect(onDraft).toHaveBeenLastCalledWith({ ...START, bg: "#112233", accent: "#445566" });
    expect(onDraft).toHaveBeenCalledTimes(2);
  });

  it("unmounting the editor clears the draft", () => {
    const { onDraft, unmount } = mount();
    expect(onDraft).not.toHaveBeenCalled();
    unmount();
    expect(onDraft).toHaveBeenCalledTimes(1);
    expect(onDraft).toHaveBeenLastCalledWith(null);
  });

  it("Reset restores the start colours", () => {
    const { onDraft } = mount();
    fireEvent.change(hex("Background"), { target: { value: "#112233" } });
    fireEvent.change(hex("Text"), { target: { value: "#12" } });
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(hex("Background").value).toBe(START.bg);
    expect(hex("Text").value).toBe(START.text);
    expect(hex("Text").getAttribute("aria-invalid")).toBeNull();
    expect(onDraft).toHaveBeenLastCalledWith(START);
  });

  it("Save as theme returns the name and colours", () => {
    const { onSave } = mount();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "  Dusk  " } });
    fireEvent.change(hex("Panel"), { target: { value: "#202020" } });
    fireEvent.click(screen.getByRole("button", { name: "Save as theme" }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith({ name: "Dusk", colors: { ...START, panel: "#202020" } });
  });

  it("Escape cancels", () => {
    const { onCancel } = mount();
    fireEvent.keyDown(screen.getByLabelText("Name"), { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
