import { join } from "node:path";
import { Menu, Tray, nativeImage } from "electron";
import type { MenuItemConstructorOptions } from "electron";

type Pill = { isVisible(): boolean; showInactive(): void; hide(): void };

export function trayMenuTemplate(
  visible: boolean,
  toggle: () => void,
  quit: () => void,
): MenuItemConstructorOptions[] {
  return [
    { label: visible ? "Hide Dorsal" : "Show Dorsal", click: toggle },
    { type: "separator" },
    { label: "Quit Dorsal", click: quit },
  ];
}

export function createTray(pill: Pill, quit: () => void): Tray {
  const image = nativeImage.createFromPath(
    join(import.meta.dirname, "../../resources/trayTemplate.png"),
  );
  image.setTemplateImage(true);
  const tray = new Tray(image);
  tray.setToolTip("Dorsal");

  const rebuild = () => {
    tray.setContextMenu(Menu.buildFromTemplate(trayMenuTemplate(pill.isVisible(), toggle, quit)));
  };
  const toggle = () => {
    if (pill.isVisible()) pill.hide();
    else pill.showInactive();
    rebuild();
  };

  tray.on("mouse-enter", rebuild);
  rebuild();
  return tray;
}
