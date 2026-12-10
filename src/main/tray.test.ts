import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MenuItemConstructorOptions } from "electron";

const trays: { templates: MenuItemConstructorOptions[][] }[] = [];

vi.mock("electron", () => {
  class Tray {
    templates: MenuItemConstructorOptions[][] = [];
    constructor() {
      trays.push(this);
    }
    setToolTip() {}
    setTitle() {}
    setContextMenu(template: MenuItemConstructorOptions[]) {
      this.templates.push(template);
    }
    on() {}
  }
  return {
    Tray,
    Menu: { buildFromTemplate: (template: MenuItemConstructorOptions[]) => template },
    nativeImage: {
      createFromPath: () => ({ setTemplateImage() {}, isEmpty: () => false }),
    },
  };
});

import { createTray } from "./tray";

function setup(
  options: {
    visible?: boolean;
    active?: string | null;
    failed?: string | null;
    openAtLogin?: boolean;
    loginSticks?: boolean;
    loginThrows?: boolean;
  } = {},
) {
  const events = new EventEmitter();
  const visibility = {
    visible: options.visible ?? true,
    state: () => ({ visible: visibility.visible }),
    toggle: vi.fn(),
    events,
  };
  const shortcut = {
    current: options.active === undefined ? "Alt+Shift+Command+D" : options.active,
  };
  const failed = { current: options.failed ?? null };
  const chooseShortcut = vi.fn();
  const quit = vi.fn();
  const openPlacement = vi.fn();
  const loginState = { enabled: options.openAtLogin ?? false };
  const login = {
    enabled: () => loginState.enabled,
    set: vi.fn((next: boolean) => {
      if (options.loginThrows) throw new Error("denied");
      if (options.loginSticks ?? true) loginState.enabled = next;
    }),
  };
  const tray = createTray({
    visibility,
    shortcut: { active: () => shortcut.current, failed: () => failed.current },
    chooseShortcut,
    quit,
    openPlacement,
    login,
  });
  return {
    tray,
    visibility,
    shortcut,
    chooseShortcut,
    quit,
    openPlacement,
    login,
    change: (visible: boolean) => {
      visibility.visible = visible;
      events.emit("change", { visible, seq: 1 });
    },
  };
}

function latest() {
  const tray = trays[trays.length - 1];
  if (!tray) throw new Error("no tray created");
  const template = tray.templates[tray.templates.length - 1];
  if (!template) throw new Error("no menu set");
  return template;
}

function presets() {
  const submenu = latest()[1]?.submenu;
  if (!Array.isArray(submenu)) throw new Error("no shortcut submenu");
  return submenu as MenuItemConstructorOptions[];
}

function radios() {
  return presets().filter((item) => item.type === "radio");
}

describe("createTray", () => {
  beforeEach(() => {
    trays.length = 0;
  });

  it("labels the first item from the visibility target", () => {
    setup({ visible: false });
    expect(latest()[0]?.label).toBe("Show Dorsal");
    trays.length = 0;
    setup({ visible: true });
    expect(latest()[0]?.label).toBe("Hide Dorsal");
  });

  it("relabels at once when the target changes", () => {
    const { change } = setup({ visible: true });
    change(false);
    expect(latest()[0]?.label).toBe("Show Dorsal");
    change(true);
    expect(latest()[0]?.label).toBe("Hide Dorsal");
  });

  it("clicking the first item toggles visibility", () => {
    const { visibility } = setup();
    const click = latest()[0]?.click as () => void;
    click();
    expect(visibility.toggle).toHaveBeenCalledTimes(1);
  });

  it("checks the active shortcut preset", () => {
    setup({ active: "Alt+Shift+Command+O" });
    expect(radios().map((item) => item.checked)).toEqual([false, true, false]);
    expect(radios().map((item) => item.label)).toEqual(["⌥⇧⌘D", "⌥⇧⌘O", "⌥⇧⌘J"]);
  });

  it("checks no preset when no shortcut is active", () => {
    setup({ active: null });
    expect(radios().map((item) => item.checked)).toEqual([false, false, false]);
  });

  it("says no shortcut is active when none registered", () => {
    setup({ active: null });
    expect(presets()[0]?.label).toBe("No shortcut: another app is using it");
    expect(presets()[0]?.enabled).toBe(false);
  });

  it("names the shortcut another app is using", () => {
    setup({ active: "Alt+Shift+Command+D", failed: "Alt+Shift+Command+O" });
    expect(presets()[0]?.label).toBe("⌥⇧⌘O is used by another app");
    expect(presets()[0]?.enabled).toBe(false);
    expect(radios()).toHaveLength(3);
  });

  it("shows no notice when every shortcut works", () => {
    setup({ active: "Alt+Shift+Command+D" });
    expect(presets()).toHaveLength(3);
  });

  it("choosing a preset stores it", () => {
    const { chooseShortcut } = setup();
    const click = radios()[2]?.click as () => void;
    click();
    expect(chooseShortcut).toHaveBeenCalledWith("Alt+Shift+Command+J");
  });

  it("shows the active shortcut on the first item without registering it", () => {
    setup({ active: "Alt+Shift+Command+J" });
    expect(latest()[0]?.accelerator).toBe("Alt+Shift+Command+J");
    expect(latest()[0]?.registerAccelerator).toBe(false);
  });

  it("rebuilds the menu when refresh is called", () => {
    const { tray, shortcut } = setup({ active: "Alt+Shift+Command+D" });
    shortcut.current = "Alt+Shift+Command+O";
    tray.refresh();
    expect(radios().map((item) => item.checked)).toEqual([false, true, false]);
  });

  it("calls quit when Quit Dorsal is clicked", () => {
    const { quit } = setup();
    const item = latest().find((entry) => entry.label === "Quit Dorsal");
    const click = item?.click as () => void;
    click();
    expect(quit).toHaveBeenCalledTimes(1);
  });

  it("the menu has a Placement item that opens settings", () => {
    const { openPlacement } = setup();
    const item = latest().find((entry) => entry.label === "Placement…");
    const click = item?.click as () => void;
    click();
    expect(openPlacement).toHaveBeenCalledTimes(1);
  });

  it("shows Open at Login checked when enabled", () => {
    setup({ openAtLogin: true });
    const item = latest().find((entry) => entry.label === "Open at Login");
    expect(item?.type).toBe("checkbox");
    expect(item?.checked).toBe(true);
  });

  it("toggling Open at Login flips the OS setting and rebuilds the menu", () => {
    const { login } = setup({ openAtLogin: false });
    const before = trays[trays.length - 1]?.templates.length ?? 0;
    const click = latest().find((entry) => entry.label === "Open at Login")?.click as (
      item: { checked: boolean },
    ) => void;
    click({ checked: true });
    expect(login.set).toHaveBeenCalledWith(true);
    expect(trays[trays.length - 1]?.templates.length).toBe(before + 1);
    expect(latest().find((entry) => entry.label === "Open at Login")?.checked).toBe(true);
  });

  it("reflects what macOS reports after a toggle", () => {
    const { login } = setup({ openAtLogin: false, loginSticks: false });
    const click = latest().find((entry) => entry.label === "Open at Login")?.click as (
      item: { checked: boolean },
    ) => void;
    click({ checked: true });
    expect(login.set).toHaveBeenCalledWith(true);
    expect(latest().find((entry) => entry.label === "Open at Login")?.checked).toBe(false);
  });

  it("toggling uses the clicked item's checked value", () => {
    const { login } = setup({ openAtLogin: true });
    const click = latest().find((entry) => entry.label === "Open at Login")?.click as (
      item: { checked: boolean },
    ) => void;
    click({ checked: true });
    expect(login.set).toHaveBeenCalledWith(true);
  });

  it("rebuilds the menu even when set throws", () => {
    const { login } = setup({ openAtLogin: false, loginThrows: true });
    const before = trays[trays.length - 1]?.templates.length ?? 0;
    const click = latest().find((entry) => entry.label === "Open at Login")?.click as (
      item: { checked: boolean },
    ) => void;
    expect(() => click({ checked: true })).toThrow("denied");
    expect(login.set).toHaveBeenCalledWith(true);
    expect(trays[trays.length - 1]?.templates.length).toBe(before + 1);
  });
});
