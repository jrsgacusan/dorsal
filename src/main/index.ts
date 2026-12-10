import { EventEmitter } from "node:events";
import { app, globalShortcut, nativeTheme, screen, shell, systemPreferences } from "electron";
import type { Tray } from "electron";
import { createIPCHandler } from "electron-trpc/main";
import { watchConversation } from "./agents/conversation";
import { createTranscripts } from "./transcripts";
import { createPoller } from "./agents/poller";
import { createAppearanceSource, createSystemAppearance } from "./appearance";
import { createFootprintSampler } from "./footprint";
import { createAppRouter } from "./ipc/router";
import { start } from "./lifecycle";
import type { Running } from "./lifecycle";
import { setupLogging } from "./logging";
import { createLoginItem } from "./login";
import { createOrcaRunner } from "./orca";
import { createOverlayController } from "./overlay/controller";
import type { PlacementSource } from "./overlay/controller";
import { trackDisplays } from "./overlay/displays";
import { createModeTracker } from "./overlay/mode";
import { buildGeometries, listDisplays, resolveDisplay } from "./overlay/placement";
import { createScreenProbe } from "./overlay/screens";
import { createVisibility } from "./overlay/visibility";
import { createPillWindow } from "./overlay/window";
import { makeKeyWindow, resignKeyWindow } from "./panel";
import { watchRenderer } from "./recover";
import {
  createAppearanceSettings,
  createMenuSettings,
  createPlacementSettings,
  createShortcutSettings,
  openSettingsStore,
  type StoreLike,
} from "./settings";
import { createRenameStore, type RenameStore } from "./renames";
import { createSeenStore, type SeenStore } from "./seen";
import { createShortcut } from "./shortcut";
import { readPhysFootprint } from "./system";
import { createTray } from "./tray";

setupLogging();

let running: Running<ReturnType<typeof createPillWindow>, Tray> | undefined;

const orca = createOrcaRunner();
let seen: SeenStore | undefined;
let renames: RenameStore | undefined;
const poller = createPoller({
  runner: orca,
  renames: { all: () => renames?.all() ?? {}, drop: (keys) => renames?.drop(keys) },
  seen: (key, updatedAt) => seen?.isSeen(key, updatedAt) ?? true,
});
const footprint = createFootprintSampler({
  metrics: () => app.getAppMetrics(),
  physical: (pids) => readPhysFootprint(pids),
  log: (line) => console.info(line),
  warn: (line) => console.warn(line),
});
let ipcHandler: Disposable | undefined;
let store: StoreLike | undefined;
let tray: ReturnType<typeof createTray> | undefined;
let visibility: ReturnType<typeof createVisibility> | undefined;
let modes: ReturnType<typeof createModeTracker> | undefined;
let shortcut: ReturnType<typeof createShortcut> | undefined;
const disposers: (() => void)[] = [];
const commands = new EventEmitter();

function settingsStore(): StoreLike {
  store ??= openSettingsStore();
  return store;
}

start({
  requestLock: () => app.requestSingleInstanceLock(),
  quit: () => app.quit(),
  hideDock: () => app.dock?.hide(),
  onSecondInstance: (handler) => app.on("second-instance", handler),
  whenReady: () => app.whenReady(),
  createPill: () => createPillWindow(),
  showPill: () => visibility?.show(),
  createTray: (pill) => {
    const settings = createShortcutSettings(settingsStore());
    const target = createVisibility(pill);
    const tracker = createModeTracker((mode) => {
      poller.setMode(mode);
      footprint.setMode(mode);
    });
    footprint.setMode("collapsed");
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
      login: createLoginItem(app),
      openPlacement: () => {
        target.show();
        commands.emit("command", "open-settings");
      },
    });
    return tray;
  },
  onReady: (pill) => {
    const probe = createScreenProbe();
    const settings = createPlacementSettings(settingsStore());
    const placement: PlacementSource = () => {
      const native = probe.screens();
      const geometries = buildGeometries(screen.getAllDisplays(), native);
      const placed = settings.get();
      return {
        geometry: resolveDisplay(geometries, screen.getPrimaryDisplay().id, placed.displayId),
        anchor: placed.anchor,
      };
    };
    const overlay = createOverlayController(pill, {
      placement,
      makeKey: (handle) => makeKeyWindow(handle),
      resignKey: (handle) => resignKeyWindow(handle),
      onExpanded: (expanded) => modes?.setExpanded(expanded),
    });
    if (!visibility) throw new Error("visibility was not created");
    disposers.push(
      watchRenderer(pill, {
        onReload: () => {
          overlay.setExpanded(false);
          overlay.setInteractive(false);
        },
      }),
    );
    overlay.relayout();
    disposers.push(
      trackDisplays(screen, () => overlay.relayout()),
      settings.onChange(() => overlay.relayout()),
    );
    const menuSettings = createMenuSettings(settingsStore());
    const appearance = createAppearanceSource(
      createAppearanceSettings(settingsStore()),
      createSystemAppearance({ nativeTheme, systemPreferences }),
    );
    disposers.push(() => appearance.dispose());
    const seenStore = createSeenStore(settingsStore(), Date.now);
    seen = seenStore;
    const renameStore = createRenameStore(settingsStore(), Date.now);
    renames = renameStore;
    const transcripts = createTranscripts({
      place: async (sessionId) => {
        const shown = await orca.showAgent(sessionId);
        const place = shown.ok ? shown.result.places[0] : undefined;
        const cwd = place?.worktreeId?.split("::").at(-1);
        return place?.agent && cwd ? { agent: place.agent, cwd } : null;
      },
    });
    ipcHandler = createIPCHandler({
      router: createAppRouter({
        poller,
        seen: seenStore,
        renames: renameStore,
        overlay,
        visibility,
        commands,
        orca,
        menuSettings,
        appearance,
        wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        conversation: {
          watch: (id, signal) =>
            watchConversation(
              {
                readAgent: orca.readAgent,
                status: () => orca.run("status"),
                rich: transcripts.read,
              },
              id,
              signal,
            ),
        },
        links: { open: (url) => shell.openExternal(url) },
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
  footprint.stop();
  shortcut?.dispose();
  for (const dispose of disposers.splice(0)) dispose();
  ipcHandler?.[Symbol.dispose]();
  running?.tray.destroy();
});
