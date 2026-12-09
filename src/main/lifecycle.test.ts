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
    createTray: vi.fn(),
  };
  return { deps, calls, pill, fireSecondInstance: () => secondInstance() };
}

describe("start", () => {
  it("quits without creating anything when the lock is taken", async () => {
    const { deps } = makeDeps(false);
    await start(deps);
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

  it("shows the existing pill on a second launch without creating another", async () => {
    const { deps, pill, fireSecondInstance } = makeDeps(true);
    await start(deps);
    fireSecondInstance();
    expect(pill.showInactive).toHaveBeenCalledTimes(1);
    expect(deps.createPill).toHaveBeenCalledTimes(1);
  });
});

describe("trayMenuTemplate", () => {
  it("offers Hide while the pill is visible", () => {
    const template = trayMenuTemplate(
      true,
      () => undefined,
      () => undefined,
    );
    expect(template.map((item) => item.label)).toEqual(["Hide Dorsal", undefined, "Quit Dorsal"]);
    expect(template[1]?.type).toBe("separator");
  });

  it("offers Show while the pill is hidden", () => {
    const template = trayMenuTemplate(
      false,
      () => undefined,
      () => undefined,
    );
    expect(template[0]?.label).toBe("Show Dorsal");
  });

  it("wires the toggle and quit handlers", () => {
    const toggle = vi.fn();
    const quit = vi.fn();
    const template = trayMenuTemplate(true, toggle, quit);
    template[0]?.click?.({} as never, undefined, {} as never);
    template[2]?.click?.({} as never, undefined, {} as never);
    expect(toggle).toHaveBeenCalledTimes(1);
    expect(quit).toHaveBeenCalledTimes(1);
  });
});
