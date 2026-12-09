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

function fakePill() {
  const listeners: Record<string, (() => void)[]> = {};
  const pill = {
    visible: false,
    isVisible: () => pill.visible,
    showInactive: vi.fn(),
    hide: vi.fn(),
    on(event: "show" | "hide", listener: () => void) {
      (listeners[event] ??= []).push(listener);
      return pill;
    },
    emit(event: "show" | "hide") {
      for (const listener of listeners[event] ?? []) listener();
    },
  };
  return pill;
}

function latest() {
  const tray = trays[trays.length - 1];
  if (!tray) throw new Error("no tray created");
  const template = tray.templates[tray.templates.length - 1];
  if (!template) throw new Error("no menu set");
  return template;
}

describe("createTray", () => {
  beforeEach(() => {
    trays.length = 0;
  });

  it("relabels the menu when the pill shows", () => {
    const pill = fakePill();
    createTray(pill, vi.fn(), vi.fn());
    expect(latest()[0]?.label).toBe("Show Dorsal");
    pill.visible = true;
    pill.emit("show");
    expect(latest()[0]?.label).toBe("Hide Dorsal");
  });

  it("relabels the menu when the pill hides", () => {
    const pill = fakePill();
    pill.visible = true;
    createTray(pill, vi.fn(), vi.fn());
    expect(latest()[0]?.label).toBe("Hide Dorsal");
    pill.visible = false;
    pill.emit("hide");
    expect(latest()[0]?.label).toBe("Show Dorsal");
  });

  it("hides the pill when the first item is clicked while visible", () => {
    const pill = fakePill();
    pill.visible = true;
    createTray(pill, vi.fn(), vi.fn());
    const click = latest()[0]?.click as () => void;
    click();
    expect(pill.hide).toHaveBeenCalledTimes(1);
    expect(pill.showInactive).not.toHaveBeenCalled();
  });

  it("shows the pill when the first item is clicked while hidden", () => {
    const pill = fakePill();
    createTray(pill, vi.fn(), vi.fn());
    const click = latest()[0]?.click as () => void;
    click();
    expect(pill.showInactive).toHaveBeenCalledTimes(1);
    expect(pill.hide).not.toHaveBeenCalled();
  });

  it("calls quit when Quit Dorsal is clicked", () => {
    const pill = fakePill();
    const quit = vi.fn();
    createTray(pill, quit, vi.fn());
    const item = latest().find((entry) => entry.label === "Quit Dorsal");
    const click = item?.click as () => void;
    click();
    expect(quit).toHaveBeenCalledTimes(1);
  });

  it("the menu has a Placement item that opens settings", () => {
    const pill = fakePill();
    const openPlacement = vi.fn();
    createTray(pill, vi.fn(), openPlacement);
    const item = latest().find((entry) => entry.label === "Placement…");
    const click = item?.click as () => void;
    click();
    expect(openPlacement).toHaveBeenCalledTimes(1);
  });
});
