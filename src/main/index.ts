import { app, globalShortcut, screen } from "electron";
import type { Tray } from "electron";
import { createIPCHandler } from "electron-trpc/main";
import { createPoller } from "./agents/poller";
import { createAppRouter } from "./ipc/router";
import { start } from "./lifecycle";
import type { Running } from "./lifecycle";
import { createOrcaRunner } from "./orca";
import { createOverlayController } from "./overlay/controller";
import { createModeTracker } from "./overlay/mode";
import { createVisibility } from "./overlay/visibility";
import { createPillWindow } from "./overlay/window";
import { makeKeyWindow } from "./panel";
import { createShortcutSettings, openSettingsStore } from "./settings";
import { createShortcut } from "./shortcut";
import { createTray } from "./tray";

let running: Running<ReturnType<typeof createPillWindow>, Tray> | undefined;

const poller = createPoller({ runner: createOrcaRunner() });
let ipcHandler: Disposable | undefined;
let tray: ReturnType<typeof createTray> | undefined;
let visibility: ReturnType<typeof createVisibility> | undefined;
let modes: ReturnType<typeof createModeTracker> | undefined;
let shortcut: ReturnType<typeof createShortcut> | undefined;

start({
  requestLock: () => app.requestSingleInstanceLock(),
  quit: () => app.quit(),
  hideDock: () => app.dock?.hide(),
  onSecondInstance: (handler) => app.on("second-instance", handler),
  whenReady: () => app.whenReady(),
  createPill: () => createPillWindow(),
  showPill: () => visibility?.show(),
  createTray: (pill) => {
    const settings = createShortcutSettings(openSettingsStore());
    const target = createVisibility(pill);
    const tracker = createModeTracker((mode) => poller.setMode(mode));
    target.events.on("change", (state: { visible: boolean }) => tracker.setVisible(state.visible));
    visibility = target;
    modes = tracker;
    shortcut = createShortcut({
      globalShortcut,
      settings,
      onPress: () => target.toggle(),
      onActiveChange: () => tray?.refresh(),
    });
    tray = createTray({
      visibility: target,
      shortcut,
      chooseShortcut: (accelerator) => settings.set(accelerator),
      quit: () => app.quit(),
    });
    return tray;
  },
  onReady: (pill) => {
    const overlay = createOverlayController(pill, {
      display: () => screen.getPrimaryDisplay(),
      makeKey: (handle) => makeKeyWindow(handle),
      onExpanded: (expanded) => modes?.setExpanded(expanded),
    });
    if (!visibility) throw new Error("visibility was not created");
    ipcHandler = createIPCHandler({
      router: createAppRouter({ poller, overlay, visibility }),
      preload: false,
    });
    poller.start();
  },
})
  .then((result) => {
    running = result;
  })
  .catch((error: unknown) => {
    console.error("Dorsal failed to start", error);
    app.quit();
  });

app.on("before-quit", () => {
  poller.stop();
  shortcut?.dispose();
  ipcHandler?.[Symbol.dispose]();
  running?.tray.destroy();
});
