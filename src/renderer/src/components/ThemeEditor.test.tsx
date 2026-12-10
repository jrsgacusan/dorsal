import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HEX_HINT, MIN_CONTRAST, PRESETS, contrastRatio } from "../../../shared/theme";
import type { Palette } from "../../../shared/theme";
import { ThemeEditor } from "./ThemeEditor";

afterEach(cleanup);

const START: Palette = { ...(PRESETS[0] as (typeof PRESETS)[number]).dark };

function mount(
  start: Palette = START,
  onSave = vi.fn(async (): Promise<void> => undefined),
  error: string | null = null,
) {
  const onCancel = vi.fn();
  const onDraft = vi.fn();
  const view = render(
    <ThemeEditor
      start={start}
      startName="My theme"
      error={error}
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
  it("typing a low-contrast text colour shows a warning, and fixing it clears it", () => {
    mount();
    expect(screen.queryByRole("status")).toBeNull();
    fireEvent.change(hex("Text"), { target: { value: "#5d6069" } });
    const status = screen.getByRole("status");
    expect(status.textContent).toContain("Text on panel is");
    expect(status.textContent).toContain("You can still save it.");
    fireEvent.change(hex("Text"), { target: { value: "#f2f2f5" } });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("text that passes on background but fails on panel warns", () => {
    mount({ ...START, bg: "#000000", panel: "#808080", text: "#ffffff", text2: "#ffffff" });
    expect(contrastRatio("#ffffff", "#000000")).toBeGreaterThanOrEqual(MIN_CONTRAST);
    expect(screen.getByRole("status").textContent).toContain("Text on panel is 3.9:1.");
  });

  it("a 4.49 ratio warns and 4.5 does not", () => {
    const grays = Array.from({ length: 256 }, (_, level) => {
      const part = level.toString(16).padStart(2, "0");
      return `#${part}${part}${part}`;
    });
    const passing = grays.findIndex((gray) => contrastRatio(gray, "#000000") >= MIN_CONTRAST);
    const base = { ...START, bg: "#000000", panel: "#000000", text2: "#ffffff" };
    const below = grays[passing - 1] as string;
    const at = grays[passing] as string;
    expect(contrastRatio(below, "#000000")).toBeLessThan(MIN_CONTRAST);
    const first = mount({ ...base, text: below });
    expect(screen.getByRole("status")).not.toBeNull();
    first.unmount();
    mount({ ...base, text: at });
    expect(screen.queryByRole("status")).toBeNull();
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

  it("a failed save keeps the editor and shows the error", async () => {
    const onSave = vi.fn(async (): Promise<void> => {
      throw new Error("nope");
    });
    const view = mount(START, onSave);
    expect(screen.queryByRole("alert")).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save as theme" }));
    });
    view.rerender(
      <ThemeEditor
        start={START}
        startName="My theme"
        error="nope"
        onSave={onSave}
        onCancel={view.onCancel}
        onDraft={view.onDraft}
      />,
    );
    expect(screen.getByRole("alert").textContent).toBe(
      "Couldn't save the theme. Your colours are still here. Try again.",
    );
    expect(screen.getByRole("button", { name: "Save as theme" }).hasAttribute("disabled")).toBe(
      false,
    );
    view.unmount();
    expect(view.onDraft).toHaveBeenLastCalledWith(null);
  });

  it("Save is disabled while saving", async () => {
    let finish: () => void = () => undefined;
    const onSave = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    mount(START, onSave);
    const save = screen.getByRole("button", { name: "Save as theme" });
    fireEvent.click(save);
    fireEvent.click(save);
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(save.hasAttribute("disabled")).toBe(true);
    await act(async () => {
      finish();
    });
    expect(save.hasAttribute("disabled")).toBe(false);
  });

  it("after a successful save, unmount keeps the draft", async () => {
    const { onDraft, unmount } = mount();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save as theme" }));
    });
    unmount();
    expect(onDraft).not.toHaveBeenCalled();
  });

  it("an empty name shows a hint", () => {
    mount();
    expect(screen.queryByText("Give your theme a name.")).toBeNull();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "  " } });
    expect(screen.getByText("Give your theme a name.")).not.toBeNull();
    expect(screen.getByLabelText("Name").getAttribute("aria-describedby")).toBe("theme-name-hint");
  });

  it("Escape cancels", () => {
    const { onCancel } = mount();
    fireEvent.keyDown(screen.getByLabelText("Name"), { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
