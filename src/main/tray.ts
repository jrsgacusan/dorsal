import { join } from "node:path";
import { Menu, Tray, nativeImage } from "electron";
import type { MenuItemConstructorOptions } from "electron";

type Pill = {
  isVisible(): boolean;
  showInactive(): void;
  hide(): void;
  on(event: "show" | "hide", listener: () => void): unknown;
};

export function trayMenuTemplate(
  visible: boolean,
  toggle: () => void,
  quit: () => void,
  openPlacement: () => void,
): MenuItemConstructorOptions[] {
  return [
    { label: visible ? "Hide Dorsal" : "Show Dorsal", click: toggle },
    { label: "Placement…", click: openPlacement },
    { type: "separator" },
    { label: "Quit Dorsal", click: quit },
  ];
}

export function createTray(pill: Pill, quit: () => void, openPlacement: () => void): Tray {
  const iconPath = join(import.meta.dirname, "../../resources/trayTemplate.png");
  const image = nativeImage.createFromPath(iconPath);
  image.setTemplateImage(true);
  const tray = new Tray(image);
  tray.setToolTip("Dorsal");
  if (image.isEmpty()) {
    console.error("tray icon missing at", iconPath);
    tray.setTitle("Dorsal");
  }

  const rebuild = () => {
    tray.setContextMenu(
      Menu.buildFromTemplate(trayMenuTemplate(pill.isVisible(), toggle, quit, openPlacement)),
    );
  };
  const toggle = () => {
    if (pill.isVisible()) pill.hide();
    else pill.showInactive();
    rebuild();
  };

  pill.on("show", rebuild);
  pill.on("hide", rebuild);
  tray.on("mouse-enter", rebuild);
  rebuild();
  return tray;
}
