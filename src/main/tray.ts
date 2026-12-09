import type { EventEmitter } from "node:events";
import { join } from "node:path";
import { Menu, Tray, nativeImage } from "electron";
import type { MenuItemConstructorOptions } from "electron";
import { SHORTCUT_CHOICES } from "./shortcut";

export type TrayMenuInput = {
  visible: boolean;
  activeShortcut: string | null;
  toggle: () => void;
  chooseShortcut: (accelerator: string) => void;
  quit: () => void;
};

export type TrayDeps = {
  visibility: { state(): { visible: boolean }; toggle(): void; events: EventEmitter };
  shortcut: { active(): string | null };
  chooseShortcut: (accelerator: string) => void;
  quit: () => void;
};

export function trayMenuTemplate(input: TrayMenuInput): MenuItemConstructorOptions[] {
  return [
    {
      label: input.visible ? "Hide Dorsal" : "Show Dorsal",
      accelerator: input.activeShortcut ?? undefined,
      registerAccelerator: false,
      click: input.toggle,
    },
    {
      label: "Shortcut",
      submenu: SHORTCUT_CHOICES.map((choice) => ({
        type: "radio" as const,
        label: choice.label,
        checked: choice.accelerator === input.activeShortcut,
        click: () => input.chooseShortcut(choice.accelerator),
      })),
    },
    { type: "separator" },
    { label: "Quit Dorsal", click: input.quit },
  ];
}

export function createTray(deps: TrayDeps): Tray & { refresh(): void } {
  const iconPath = join(import.meta.dirname, "../../resources/trayTemplate.png");
  const image = nativeImage.createFromPath(iconPath);
  image.setTemplateImage(true);
  const tray = new Tray(image);
  tray.setToolTip("Dorsal");
  if (image.isEmpty()) {
    console.error("tray icon missing at", iconPath);
    tray.setTitle("Dorsal");
  }

  const refresh = () => {
    tray.setContextMenu(
      Menu.buildFromTemplate(
        trayMenuTemplate({
          visible: deps.visibility.state().visible,
          activeShortcut: deps.shortcut.active(),
          toggle: () => deps.visibility.toggle(),
          chooseShortcut: deps.chooseShortcut,
          quit: deps.quit,
        }),
      ),
    );
  };

  deps.visibility.events.on("change", refresh);
  tray.on("mouse-enter", refresh);
  refresh();
  return Object.assign(tray, { refresh });
}
