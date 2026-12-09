import { join } from "node:path";
import { BrowserWindow, screen } from "electron";
import { applyNonActivating } from "../panel";
import { pillBounds } from "./placement";

export function createPillWindow(): BrowserWindow {
  const win = new BrowserWindow({
    type: "panel",
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    hasShadow: false,
    roundedCorners: false,
    enableLargerThanScreen: true,
    skipTaskbar: true,
    show: false,
    focusable: false,
    ...pillBounds(screen.getPrimaryDisplay()),
    webPreferences: {
      preload: join(import.meta.dirname, "../preload/index.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  win.setAlwaysOnTop(true, "screen-saver");
  win.setVisibleOnAllWorkspaces(true, {
    visibleOnFullScreen: true,
    skipTransformProcessType: true,
  });

  const result = applyNonActivating(win.getNativeWindowHandle());
  if (!result.ok) console.error(`non-activating panel unavailable: ${result.reason}`);

  win.once("ready-to-show", () => {
    win.showInactive();
  });

  const rendererUrl = process.env["ELECTRON_RENDERER_URL"];
  const target = rendererUrl ?? join(import.meta.dirname, "../renderer/index.html");
  const loaded = rendererUrl ? win.loadURL(rendererUrl) : win.loadFile(target);
  loaded.catch((error: unknown) => {
    console.error("pill renderer failed to load", target, error);
  });

  return win;
}
