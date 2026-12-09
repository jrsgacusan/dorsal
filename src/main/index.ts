import { EventEmitter } from "node:events";
import { app, screen } from "electron";
import type { Tray } from "electron";
import { createIPCHandler } from "electron-trpc/main";
import { createPoller } from "./agents/poller";
import { createAppRouter } from "./ipc/router";
import { start } from "./lifecycle";
import type { Running } from "./lifecycle";
import { createOrcaRunner } from "./orca";
import { createOverlayController } from "./overlay/controller";
import type { PlacementSource } from "./overlay/controller";
import { trackDisplays } from "./overlay/displays";
import { listDisplays, resolveDisplay } from "./overlay/placement";
import type { DisplayGeometry } from "./overlay/placement";
import { createScreenProbe } from "./overlay/screens";
import { createPillWindow } from "./overlay/window";
import { makeKeyWindow } from "./panel";
import { createPlacementSettings, openSettingsStore } from "./settings";
import { createTray } from "./tray";

let running: Running<ReturnType<typeof createPillWindow>, Tray> | undefined;

const poller = createPoller({ runner: createOrcaRunner() });
let ipcHandler: Disposable | undefined;
const disposers: (() => void)[] = [];
const commands = new EventEmitter();

start({
  requestLock: () => app.requestSingleInstanceLock(),
  quit: () => app.quit(),
  hideDock: () => app.dock?.hide(),
  onSecondInstance: (handler) => app.on("second-instance", handler),
  whenReady: () => app.whenReady(),
  createPill: () => createPillWindow(),
  createTray: (pill) =>
    createTray(
      pill,
      () => app.quit(),
      () => {
        if (!pill.isVisible()) pill.showInactive();
        commands.emit("command", "open-settings");
      },
    ),
  onReady: (pill) => {
    const probe = createScreenProbe();
    const settings = createPlacementSettings(openSettingsStore());
    const placement: PlacementSource = () => {
      const native = probe.screens();
      const geometries = screen.getAllDisplays().map((display): DisplayGeometry => {
        const match = native.find((entry) => entry.id === display.id);
        return {
          id: display.id,
          label: display.label,
          bounds: display.bounds,
          workArea: display.workArea,
          notch: match?.notch ? { ...match.notch, height: match.safeAreaTop } : null,
        };
      });
      const placed = settings.get();
      return {
        geometry: resolveDisplay(geometries, screen.getPrimaryDisplay().id, placed.displayId),
        anchor: placed.anchor,
        statusItems: probe.statusItems(),
      };
    };
    const overlay = createOverlayController(pill, {
      placement,
      makeKey: (handle) => makeKeyWindow(handle),
    });
    overlay.relayout();
    disposers.push(
      trackDisplays(screen, () => overlay.relayout()),
      settings.onChange(() => overlay.relayout()),
    );
    ipcHandler = createIPCHandler({
      router: createAppRouter({
        poller,
        overlay,
        commands,
        displays: () =>
          listDisplays(screen.getAllDisplays(), screen.getPrimaryDisplay().id, settings.get()),
        settings,
      }),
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
  for (const dispose of disposers.splice(0)) dispose();
  ipcHandler?.[Symbol.dispose]();
  running?.tray.destroy();
});
