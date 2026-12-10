import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CUSTOM_ID, DEFAULT_APPEARANCE, PRESETS } from "../../../shared/theme";
import type { Appearance, Palette, SystemAppearance } from "../../../shared/theme";
import { AppearanceSettings } from "./AppearanceSettings";

afterEach(cleanup);

const SYSTEM: SystemAppearance = { dark: true, accent: null, reduceTransparency: false };

function mount(
  appearance: Appearance = DEFAULT_APPEARANCE,
  system: SystemAppearance = SYSTEM,
  onChange = vi.fn(async (_next: Appearance): Promise<void> => undefined),
) {
  const onDraft = vi.fn();
  const view = render(
    <AppearanceSettings
      appearance={appearance}
      system={system}
      onChange={onChange}
      onDraft={onDraft}
    />,
  );
  return { onChange, onDraft, ...view };
}

describe("AppearanceSettings", () => {
  it("changes Skim's finish, visibility and still mode without changing the theme", () => {
    const { onChange } = mount();
    fireEvent.click(screen.getByRole("radio", { name: "Blueprint" }));
    expect(onChange).toHaveBeenLastCalledWith({
      ...DEFAULT_APPEARANCE,
      skim: { ...DEFAULT_APPEARANCE.skim, finish: "Blueprint" },
    });
    fireEvent.click(screen.getByRole("switch", { name: "Show Skim" }));
    expect(onChange).toHaveBeenLastCalledWith({
      ...DEFAULT_APPEARANCE,
      skim: { ...DEFAULT_APPEARANCE.skim, enabled: false },
    });
    fireEvent.click(screen.getByRole("switch", { name: "Keep Skim still" }));
    expect(onChange).toHaveBeenLastCalledWith({
      ...DEFAULT_APPEARANCE,
      skim: { ...DEFAULT_APPEARANCE.skim, still: true },
    });
  });
  it("picking a theme card calls onChange with its id", () => {
    const { onChange } = mount();
    fireEvent.click(screen.getByRole("radio", { name: "Ocean theme" }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_APPEARANCE, preset: "ocean" });
  });

  it("the selected card is checked", () => {
    mount({ ...DEFAULT_APPEARANCE, preset: "graphite" });
    expect(screen.getByRole("radio", { name: "Graphite theme" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    expect(screen.getByRole("radio", { name: "Midnight theme" }).getAttribute("aria-checked")).toBe(
      "false",
    );
    expect(screen.getAllByRole("radio", { name: /theme$/ })).toHaveLength(PRESETS.length);
  });

  it("mode radios switch mode", () => {
    const { onChange } = mount();
    expect(screen.getByRole("radio", { name: "Dark" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: "Light" }));
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_APPEARANCE, mode: "light" });
    fireEvent.click(screen.getByRole("radio", { name: "System" }));
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_APPEARANCE, mode: "system" });
  });

  it("System accent is offered and selectable", () => {
    const { onChange } = mount();
    fireEvent.click(screen.getByRole("radio", { name: "System accent" }));
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_APPEARANCE, accent: "system" });
    fireEvent.click(screen.getByRole("radio", { name: "Teal" }));
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_APPEARANCE, accent: "teal" });
  });

  it("Theme accent is offered and selectable", () => {
    const { onChange } = mount({ ...DEFAULT_APPEARANCE, accent: "teal" });
    expect(screen.getByRole("radio", { name: "Theme accent" })).not.toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Theme accent" }));
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_APPEARANCE, accent: "theme" });
  });

  it("the System accent swatch uses the macOS accent", () => {
    mount(DEFAULT_APPEARANCE, { dark: true, accent: "#ff0000", reduceTransparency: false });
    const dot = screen.getByRole("radio", { name: "System accent" }).querySelector("i");
    expect(dot?.style.background).toBe("#ff0000");
  });

  it("the editor closes only after the save resolves", async () => {
    let finish: () => void = () => undefined;
    const onChange = vi.fn(
      (_next: Appearance) =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    mount(DEFAULT_APPEARANCE, SYSTEM, onChange);
    fireEvent.click(screen.getByRole("button", { name: /Customize/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save as theme" }));
    expect(screen.getByLabelText("Name")).not.toBeNull();
    await act(async () => {
      finish();
    });
    expect(screen.queryByLabelText("Name")).toBeNull();
    expect(screen.getByRole("radio", { name: "Midnight theme" })).not.toBeNull();
  });

  it("a rejected save keeps the editor open", async () => {
    const onChange = vi.fn(async (_next: Appearance): Promise<void> => {
      throw new Error("nope");
    });
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mount(DEFAULT_APPEARANCE, SYSTEM, onChange);
    fireEvent.click(screen.getByRole("button", { name: /Customize/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save as theme" }));
    });
    expect(screen.getByLabelText("Name")).not.toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("Your colours are still here");
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });

  it("cards show the light variant in light mode", () => {
    mount({ ...DEFAULT_APPEARANCE, mode: "light" });
    const preview = screen
      .getByRole("radio", { name: "Midnight theme" })
      .querySelector("span") as HTMLElement;
    expect(preview.style.background).toBe("#f7f7f9");
  });

  it("cards follow the system in system mode", () => {
    mount(
      { ...DEFAULT_APPEARANCE, mode: "system" },
      { dark: false, accent: null, reduceTransparency: false },
    );
    const preview = screen
      .getByRole("radio", { name: "Midnight theme" })
      .querySelector("span") as HTMLElement;
    expect(preview.style.background).toBe("#f7f7f9");
  });

  it("a saved custom theme appears in the theme list", () => {
    const colors: Palette = { ...(PRESETS[0] as (typeof PRESETS)[number]).dark };
    mount({ ...DEFAULT_APPEARANCE, preset: CUSTOM_ID, custom: { name: "Dusk", colors } });
    const card = screen.getByRole("radio", { name: "Dusk theme" });
    expect(card.getAttribute("aria-checked")).toBe("true");
    expect(screen.getAllByRole("radio", { name: /theme$/ })).toHaveLength(PRESETS.length + 1);
  });

  it("Customize opens the editor starting from the applied colours", () => {
    const { onDraft } = mount({ ...DEFAULT_APPEARANCE, preset: "ocean" });
    fireEvent.click(screen.getByRole("button", { name: /Customize/ }));
    const ocean = PRESETS.find((p) => p.id === "ocean") as (typeof PRESETS)[number];
    expect((screen.getByLabelText("Background") as HTMLInputElement).value).toBe(ocean.dark.bg);
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("My theme");
    expect(screen.queryByRole("radio", { name: "Ocean theme" })).toBeNull();
    expect(onDraft).not.toHaveBeenCalled();
  });

  it("saving the editor stores the custom theme and returns to the group", async () => {
    const { onChange, onDraft } = mount({ ...DEFAULT_APPEARANCE, accent: "teal" });
    fireEvent.click(screen.getByRole("button", { name: /Customize/ }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Dusk" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save as theme" }));
    });
    const midnight = PRESETS[0] as (typeof PRESETS)[number];
    const saved = onChange.mock.calls[0]?.[0] as Appearance;
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(saved.preset).toBe(CUSTOM_ID);
    expect(saved.accent).toBe("theme");
    expect(saved.custom?.name).toBe("Dusk");
    expect(saved.custom?.colors.bg).toBe("#0a0a0b");
    expect(saved.custom?.colors.accent).toBe("#5fd0c4");
    expect(midnight.dark.accent).not.toBe("#5fd0c4");
    expect(screen.getByRole("radio", { name: "Midnight theme" })).not.toBeNull();
    expect(onDraft).not.toHaveBeenCalled();
  });

  it("Escape in the editor returns to the group without saving", () => {
    const { onChange, onDraft } = mount();
    fireEvent.click(screen.getByRole("button", { name: /Customize/ }));
    fireEvent.keyDown(screen.getByLabelText("Name"), { key: "Escape" });
    expect(screen.getByRole("radio", { name: "Midnight theme" })).not.toBeNull();
    expect(onChange).not.toHaveBeenCalled();
    expect(onDraft).toHaveBeenLastCalledWith(null);
  });
});
