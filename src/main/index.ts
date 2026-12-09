import { app, screen } from "electron";
import type { Tray } from "electron";
import { createIPCHandler } from "electron-trpc/main";
import { createPoller } from "./agents/poller";
import { createAppRouter } from "./ipc/router";
import { start } from "./lifecycle";
import type { Running } from "./lifecycle";
import { createOrcaRunner } from "./orca";
import { createOverlayController } from "./overlay/controller";
import { createPillWindow } from "./overlay/window";
import { makeKeyWindow } from "./panel";
import { createTray } from "./tray";

let running: Running<ReturnType<typeof createPillWindow>, Tray> | undefined;

const poller = createPoller({ runner: createOrcaRunner() });
let ipcHandler: Disposable | undefined;

start({
  requestLock: () => app.requestSingleInstanceLock(),
  quit: () => app.quit(),
  hideDock: () => app.dock?.hide(),
  onSecondInstance: (handler) => app.on("second-instance", handler),
  whenReady: () => app.whenReady(),
  createPill: () => createPillWindow(),
  createTray: (pill) => createTray(pill, () => app.quit()),
  onReady: (pill) => {
    const overlay = createOverlayController(pill, {
      display: () => screen.getPrimaryDisplay(),
      makeKey: (handle) => makeKeyWindow(handle),
    });
    ipcHandler = createIPCHandler({ router: createAppRouter({ poller, overlay }), preload: false });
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
  ipcHandler?.[Symbol.dispose]();
  running?.tray.destroy();
});
