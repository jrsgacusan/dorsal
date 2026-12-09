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

function setup(options: { visible?: boolean; active?: string | null } = {}) {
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
  const chooseShortcut = vi.fn();
  const quit = vi.fn();
  const tray = createTray({
    visibility,
    shortcut: { active: () => shortcut.current },
    chooseShortcut,
    quit,
  });
  return {
    tray,
    visibility,
    shortcut,
    chooseShortcut,
    quit,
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
    expect(presets().map((item) => item.checked)).toEqual([false, true, false]);
    expect(presets().map((item) => item.label)).toEqual(["⌥⇧⌘D", "⌥⇧⌘O", "⌥⇧⌘J"]);
  });

  it("checks no preset when no shortcut is active", () => {
    setup({ active: null });
    expect(presets().map((item) => item.checked)).toEqual([false, false, false]);
  });

  it("choosing a preset stores it", () => {
    const { chooseShortcut } = setup();
    const click = presets()[2]?.click as () => void;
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
    expect(presets().map((item) => item.checked)).toEqual([false, true, false]);
  });

  it("calls quit when Quit Dorsal is clicked", () => {
    const { quit } = setup();
    const item = latest().find((entry) => entry.label === "Quit Dorsal");
    const click = item?.click as () => void;
    click();
    expect(quit).toHaveBeenCalledTimes(1);
  });
});
