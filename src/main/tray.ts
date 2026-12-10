import type { EventEmitter } from "node:events";
import { join } from "node:path";
import { Menu, Tray, nativeImage } from "electron";
import type { MenuItemConstructorOptions } from "electron";
import type { LoginItem } from "./login";
import { SHORTCUT_CHOICES } from "./shortcut";

export type TrayMenuInput = {
  visible: boolean;
  activeShortcut: string | null;
  failedShortcut: string | null;
  toggle: () => void;
  chooseShortcut: (accelerator: string) => void;
  quit: () => void;
  openPlacement: () => void;
  openAtLogin: boolean;
  toggleOpenAtLogin: (next: boolean) => void;
};

export type TrayDeps = {
  visibility: { state(): { visible: boolean }; toggle(): void; events: EventEmitter };
  shortcut: { active(): string | null; failed(): string | null };
  chooseShortcut: (accelerator: string) => void;
  quit: () => void;
  openPlacement: () => void;
  login: LoginItem;
};

function shortcutNotices(input: TrayMenuInput): MenuItemConstructorOptions[] {
  const notices: MenuItemConstructorOptions[] = [];
  if (input.activeShortcut === null) {
    notices.push({ label: "No shortcut: another app is using it", enabled: false });
  }
  if (input.failedShortcut !== null && input.failedShortcut !== input.activeShortcut) {
    const failed = input.failedShortcut;
    const label = SHORTCUT_CHOICES.find((choice) => choice.accelerator === failed)?.label ?? failed;
    notices.push({ label: `${label} is used by another app`, enabled: false });
  }
  return notices;
}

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
      submenu: [
        ...shortcutNotices(input),
        ...SHORTCUT_CHOICES.map((choice) => ({
          type: "radio" as const,
          label: choice.label,
          checked: choice.accelerator === input.activeShortcut,
          click: () => input.chooseShortcut(choice.accelerator),
        })),
      ],
    },
    { label: "Placement…", click: input.openPlacement },
    {
      type: "checkbox",
      label: "Open at Login",
      checked: input.openAtLogin,
      click: (item) => input.toggleOpenAtLogin(item.checked),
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
          failedShortcut: deps.shortcut.failed(),
          toggle: () => deps.visibility.toggle(),
          chooseShortcut: deps.chooseShortcut,
          quit: deps.quit,
          openPlacement: deps.openPlacement,
          openAtLogin: deps.login.enabled(),
          toggleOpenAtLogin: (next) => {
            try {
              deps.login.set(next);
            } finally {
              refresh();
            }
          },
        }),
      ),
    );
  };

  deps.visibility.events.on("change", refresh);
  tray.on("mouse-enter", refresh);
  refresh();
  return Object.assign(tray, { refresh });
}
