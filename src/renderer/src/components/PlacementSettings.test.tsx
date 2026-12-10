import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DisplayOption, Placement } from "../../../shared/layout";
import { PlacementSettings } from "./PlacementSettings";

afterEach(cleanup);

const DISPLAYS: DisplayOption[] = [
  { id: 1, label: "LG", main: true, connected: true },
  { id: 2, label: "Built-in", main: false, connected: true },
];

const PLACEMENT: Placement = { anchor: "menu-bar", displayId: null, displayLabel: null };

function mount(
  overrides: {
    placement?: Placement | undefined;
    displays?: DisplayOption[];
    menuAnswers?: boolean | undefined;
  } = {},
) {
  const onChange = vi.fn();
  const onMenuAnswersChange = vi.fn();
  const onClose = vi.fn();
  const view = render(
    <PlacementSettings
      displays={overrides.displays ?? DISPLAYS}
      placement={"placement" in overrides ? overrides.placement : PLACEMENT}
      onChange={onChange}
      menuAnswers={"menuAnswers" in overrides ? overrides.menuAnswers : false}
      onMenuAnswersChange={onMenuAnswersChange}
      onClose={onClose}
    />,
  );
  return { onChange, onMenuAnswersChange, onClose, ...view };
}

describe("PlacementSettings", () => {
  it("the menu switch is off by default and reports a change", () => {
    const { onMenuAnswersChange } = mount();
    const toggle = screen.getByRole("switch", { name: "Answer Claude menus from Dorsal" });
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByRole("heading", { name: "Menus" })).not.toBeNull();
    fireEvent.click(toggle);
    expect(onMenuAnswersChange.mock.calls.map(([value]) => value)).toEqual([true]);
  });

  it("the menu switch is disabled until the setting loads", () => {
    mount({ menuAnswers: undefined });
    const toggle = screen.getByRole("switch", { name: "Answer Claude menus from Dorsal" });
    expect(toggle.hasAttribute("disabled") || toggle.getAttribute("aria-disabled") === "true").toBe(
      true,
    );
  });

  it("renders two pickers and no native select", () => {
    const { container } = mount();
    expect(container.querySelector("select")).toBeNull();
    expect(screen.getByRole("combobox", { name: "Display" })).not.toBeNull();
    expect(screen.getByRole("combobox", { name: "Position" })).not.toBeNull();
    expect(screen.getByRole("heading", { name: "Placement" })).not.toBeNull();
  });

  it("the settings view is tall enough for the picker popup to open below", () => {
    mount();
    const region = screen.getByRole("region", { name: "Placement settings" });
    expect(region.className.split(" ")).toContain("min-h-[300px]");
  });

  it("marks the select popup interactive", async () => {
    mount();
    const trigger = screen.getByRole("combobox", { name: "Position" });
    await act(async () => {
      trigger.focus();
    });
    await act(async () => {
      fireEvent.keyDown(trigger, { key: "ArrowDown" });
    });
    const listbox = await screen.findByRole("listbox");
    expect(listbox.closest("[data-interactive]")).not.toBeNull();
  });

  it("keyboard: opening Position and choosing Top-right corner calls onChange", async () => {
    const { onChange } = mount();
    const trigger = screen.getByRole("combobox", { name: "Position" });
    await act(async () => {
      trigger.focus();
    });
    await act(async () => {
      fireEvent.keyDown(trigger, { key: "ArrowDown" });
    });
    await screen.findByRole("listbox");
    await act(async () => {
      fireEvent.keyDown(document.activeElement as Element, { key: "ArrowDown" });
    });
    await act(async () => {
      fireEvent.keyDown(document.activeElement as Element, { key: "Enter" });
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ anchor: "corner", displayId: null });
  });

  it("lists a disconnected saved display", async () => {
    mount({
      displays: [...DISPLAYS, { id: 7, label: "Dell", main: false, connected: false }],
      placement: { anchor: "menu-bar", displayId: 7, displayLabel: "Dell" },
    });
    const trigger = screen.getByRole("combobox", { name: "Display" });
    expect(trigger.textContent).toContain("Dell (not connected)");
    await act(async () => {
      fireEvent.click(trigger);
    });
    const options = (await screen.findAllByRole("option")).map((option) => option.textContent);
    expect(options).toContain("Main display");
    expect(options).toContain("Dell (not connected)");
  });

  it("Escape with no popup open calls onClose", () => {
    const { onClose } = mount();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("the close button calls onClose", () => {
    const { onClose } = mount();
    fireEvent.click(screen.getByRole("button", { name: "Close placement settings" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("Escape with a popup open closes the popup, not the view", async () => {
    const { onClose } = mount();
    const trigger = screen.getByRole("combobox", { name: "Position" });
    await act(async () => {
      fireEvent.click(trigger);
    });
    await screen.findByRole("listbox");
    await act(async () => {
      fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
    });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("pickers are disabled until the placement has loaded", () => {
    mount({ placement: undefined });
    for (const name of ["Display", "Position"]) {
      const trigger = screen.getByRole("combobox", { name });
      expect(
        trigger.hasAttribute("data-disabled") || trigger.getAttribute("aria-disabled") === "true",
      ).toBe(true);
    }
  });

  it("after choosing with Enter, Escape closes the view", async () => {
    const { onChange, onClose } = mount();
    const trigger = screen.getByRole("combobox", { name: "Position" });
    await act(async () => {
      trigger.focus();
    });
    await act(async () => {
      fireEvent.keyDown(trigger, { key: "ArrowDown" });
    });
    await screen.findByRole("listbox");
    await act(async () => {
      fireEvent.keyDown(document.activeElement as Element, { key: "ArrowDown" });
    });
    await act(async () => {
      fireEvent.keyDown(document.activeElement as Element, { key: "Enter" });
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.keyDown(document, { key: "Escape" });
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
