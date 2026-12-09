import { app } from "electron";
import { start } from "./lifecycle";
import { createPillWindow } from "./overlay/window";
import { createTray } from "./tray";

let pill: ReturnType<typeof createPillWindow> | undefined;

void start({
  requestLock: () => app.requestSingleInstanceLock(),
  quit: () => app.quit(),
  hideDock: () => app.dock?.hide(),
  onSecondInstance: (handler) => app.on("second-instance", handler),
  whenReady: () => app.whenReady(),
  createPill: () => {
    pill = createPillWindow();
    return pill;
  },
  createTray: () => {
    if (pill) createTray(pill, () => app.quit());
  },
});
