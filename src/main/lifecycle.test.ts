import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({
  Tray: class {},
  Menu: { buildFromTemplate: () => ({}) },
  nativeImage: { createFromPath: () => ({ setTemplateImage: () => undefined }) },
}));

import { start } from "./lifecycle";
import { trayMenuTemplate } from "./tray";

function makeDeps(lock: boolean) {
  const calls: string[] = [];
  let secondInstance: () => void = () => undefined;
  const pill = { showInactive: vi.fn() };
  const tray = { id: "tray" };
  const deps = {
    requestLock: vi.fn(() => lock),
    quit: vi.fn(() => {
      calls.push("quit");
    }),
    hideDock: vi.fn(() => {
      calls.push("hideDock");
    }),
    onSecondInstance: vi.fn((f: () => void) => {
      secondInstance = f;
    }),
    whenReady: vi.fn(() => {
      calls.push("whenReady");
      return Promise.resolve();
    }),
    createPill: vi.fn(() => pill),
    createTray: vi.fn((): { id: string } => tray),
    onReady: vi.fn((): void => undefined),
  };
  return { deps, calls, pill, tray, fireSecondInstance: () => secondInstance() };
}

describe("start", () => {
  it("quits without creating anything when the lock is taken", async () => {
    const { deps } = makeDeps(false);
    expect(await start(deps)).toBeUndefined();
    expect(deps.onSecondInstance).not.toHaveBeenCalled();
    expect(deps.quit).toHaveBeenCalledTimes(1);
    expect(deps.whenReady).not.toHaveBeenCalled();
    expect(deps.hideDock).not.toHaveBeenCalled();
    expect(deps.createPill).not.toHaveBeenCalled();
    expect(deps.createTray).not.toHaveBeenCalled();
  });

  it("hides the dock before ready and creates one pill and one tray", async () => {
    const { deps, calls } = makeDeps(true);
    await start(deps);
    expect(calls).toEqual(["hideDock", "whenReady"]);
    expect(deps.quit).not.toHaveBeenCalled();
    expect(deps.createPill).toHaveBeenCalledTimes(1);
    expect(deps.createTray).toHaveBeenCalledTimes(1);
  });

  it("calls onReady with the pill after the tray is created", async () => {
    const { deps, pill } = makeDeps(true);
    await start(deps);
    expect(deps.onReady).toHaveBeenCalledTimes(1);
    expect(deps.onReady).toHaveBeenCalledWith(pill);
    const trayOrder = deps.createTray.mock.invocationCallOrder[0] ?? 0;
    const readyOrder = deps.onReady.mock.invocationCallOrder[0] ?? 0;
    expect(trayOrder).toBeGreaterThan(0);
    expect(readyOrder).toBeGreaterThan(trayOrder);
  });

  it("shows the existing pill on a second launch without creating another", async () => {
    const { deps, pill, fireSecondInstance } = makeDeps(true);
    await start(deps);
    fireSecondInstance();
    expect(pill.showInactive).toHaveBeenCalledTimes(1);
    expect(deps.createPill).toHaveBeenCalledTimes(1);
  });

  it("a second launch shows through showPill when given", async () => {
    const { deps, pill, fireSecondInstance } = makeDeps(true);
    const showPill = vi.fn();
    await start({ ...deps, showPill });
    fireSecondInstance();
    expect(showPill).toHaveBeenCalledWith(pill);
    expect(pill.showInactive).not.toHaveBeenCalled();
  });
});

describe("start lifecycle", () => {
  it("resolves to the pill and the tray the deps created", async () => {
    const { deps, pill, tray } = makeDeps(true);
    const running = await start(deps);
    expect(running?.pill).toBe(pill);
    expect(running?.tray).toBe(tray);
    expect(deps.createTray).toHaveBeenCalledWith(pill);
  });

  it("registers the second-instance handler before ready and ignores it until the pill exists", async () => {
    const { deps, pill, fireSecondInstance } = makeDeps(true);
    let release: () => void = () => undefined;
    deps.whenReady.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const started = start(deps);
    expect(deps.onSecondInstance).toHaveBeenCalledTimes(1);
    expect(() => fireSecondInstance()).not.toThrow();
    expect(pill.showInactive).not.toHaveBeenCalled();
    release();
    await started;
    fireSecondInstance();
    expect(pill.showInactive).toHaveBeenCalledTimes(1);
  });

  it("rejects when creating the pill throws", async () => {
    const { deps } = makeDeps(true);
    deps.createPill.mockImplementation(() => {
      throw new Error("boom");
    });
    await expect(start(deps)).rejects.toThrow("boom");
  });
});

describe("trayMenuTemplate", () => {
  const input = (
    overrides: Partial<Parameters<typeof trayMenuTemplate>[0]> = {},
  ): Parameters<typeof trayMenuTemplate>[0] => ({
    visible: true,
    activeShortcut: "Alt+Shift+Command+D",
    failedShortcut: null,
    toggle: () => undefined,
    chooseShortcut: () => undefined,
    quit: () => undefined,
    openPlacement: () => undefined,
    openAtLogin: false,
    toggleOpenAtLogin: () => undefined,
    ...overrides,
  });

  it("offers Hide while the pill is visible", () => {
    const template = trayMenuTemplate(input());
    expect(template.map((item) => item.label)).toEqual([
      "Hide Dorsal",
      "Shortcut",
      "Placement…",
      "Open at Login",
      undefined,
      "Quit Dorsal",
    ]);
    expect(template[4]?.type).toBe("separator");
  });

  it("offers Show while the pill is hidden", () => {
    const template = trayMenuTemplate(input({ visible: false }));
    expect(template[0]?.label).toBe("Show Dorsal");
  });

  it("lists a failed shortcut in the shortcut submenu", () => {
    const template = trayMenuTemplate(input({ failedShortcut: "Alt+Shift+Command+K" }));
    const submenu = template[1]?.submenu as { label?: string; enabled?: boolean }[];
    expect(submenu[0]?.label).toBe("Alt+Shift+Command+K is used by another app");
    expect(submenu[0]?.enabled).toBe(false);
  });

  it("wires the toggle and quit handlers", () => {
    const toggle = vi.fn();
    const quit = vi.fn();
    const template = trayMenuTemplate(input({ toggle, quit }));
    template[0]?.click?.({} as never, undefined, {} as never);
    template[5]?.click?.({} as never, undefined, {} as never);
    expect(toggle).toHaveBeenCalledTimes(1);
    expect(quit).toHaveBeenCalledTimes(1);
  });
});
