import { app } from "electron";
import type { Tray } from "electron";
import { start } from "./lifecycle";
import type { Running } from "./lifecycle";
import { createPillWindow } from "./overlay/window";
import { createTray } from "./tray";

let running: Running<ReturnType<typeof createPillWindow>, Tray> | undefined;

start({
  requestLock: () => app.requestSingleInstanceLock(),
  quit: () => app.quit(),
  hideDock: () => app.dock?.hide(),
  onSecondInstance: (handler) => app.on("second-instance", handler),
  whenReady: () => app.whenReady(),
  createPill: () => createPillWindow(),
  createTray: (pill) => createTray(pill, () => app.quit()),
})
  .then((result) => {
    running = result;
  })
  .catch((error: unknown) => {
    console.error("Dorsal failed to start", error);
    app.quit();
  });

app.on("before-quit", () => {
  running?.tray.destroy();
});
