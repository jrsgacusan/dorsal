import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";

type Options = Record<string, unknown>;

const state = vi.hoisted(() => ({
  instances: [] as {
    options: Record<string, unknown>;
    handlers: Map<string, () => void>;
    webContents: { setWindowOpenHandler: Mock; on: Mock };
    setIgnoreMouseEvents: Mock;
    setAlwaysOnTop: Mock;
    setVisibleOnAllWorkspaces: Mock;
    getNativeWindowHandle: Mock;
    show: Mock;
    showInactive: Mock;
  }[],
  loadFileResult: undefined as Promise<void> | undefined,
}));

vi.mock("electron", () => {
  class FakeBrowserWindow {
    options: Options;
    handlers = new Map<string, () => void>();
    webContents = { setWindowOpenHandler: vi.fn(), on: vi.fn() };
    setIgnoreMouseEvents = vi.fn();
    setAlwaysOnTop = vi.fn();
    setVisibleOnAllWorkspaces = vi.fn();
    getNativeWindowHandle = vi.fn(() => Buffer.alloc(8));
    show = vi.fn();
    showInactive = vi.fn();
    loadURL = vi.fn(() => Promise.resolve());
    loadFile = vi.fn(() => state.loadFileResult ?? Promise.resolve());
    constructor(options: Options) {
      this.options = options;
      state.instances.push(this);
    }
    once(event: string, handler: () => void) {
      this.handlers.set(event, handler);
    }
  }
  return {
    BrowserWindow: FakeBrowserWindow,
    screen: {
      getPrimaryDisplay: () => ({
        id: 1,
        label: "LG",
        bounds: { x: 0, y: 0, width: 5120, height: 1440 },
        workArea: { x: 0, y: 25, width: 5120, height: 1415 },
      }),
    },
  };
});

const applyNonActivating = vi.hoisted(() => vi.fn());

vi.mock("../panel", () => ({ applyNonActivating }));

import { createPillWindow } from "./window";

function last() {
  const instance = state.instances.at(-1);
  if (!instance) throw new Error("no window created");
  return instance;
}

beforeEach(() => {
  state.instances.length = 0;
  state.loadFileResult = undefined;
  applyNonActivating.mockReset();
  applyNonActivating.mockReturnValue({ ok: true });
  vi.restoreAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("createPillWindow", () => {
  it("creates a transparent non-focusable panel at the top centre of the display", () => {
    createPillWindow();
    const { options } = last();
    expect(options["type"]).toBe("panel");
    expect(options["transparent"]).toBe(true);
    expect(options["focusable"]).toBe(false);
    expect(options).toMatchObject({ x: 2320, y: 0, width: 480, height: 864 });
  });

  it("lets Chromium throttle the hidden renderer", () => {
    createPillWindow();
    const prefs = last().options["webPreferences"] as Record<string, unknown>;
    expect(prefs["backgroundThrottling"]).toBe(true);
  });

  it("denies new windows and blocks navigation", () => {
    createPillWindow();
    const { webContents } = last();
    const open = webContents.setWindowOpenHandler.mock.calls[0]?.[0] as () => unknown;
    expect(open()).toEqual({ action: "deny" });
    const navigation = webContents.on.mock.calls.find((call) => call[0] === "will-navigate");
    if (!navigation) throw new Error("no will-navigate listener");
    const handler = navigation[1] as (event: { preventDefault: () => void }) => void;
    const preventDefault = vi.fn();
    handler({ preventDefault });
    expect(preventDefault).toHaveBeenCalledTimes(1);
  });

  it("starts click-through with forwarded moves", () => {
    createPillWindow();
    expect(last().setIgnoreMouseEvents).toHaveBeenCalledWith(true, { forward: true });
    expect(last().options["width"]).toBe(480);
  });

  it("floats above full screen apps on every workspace", () => {
    createPillWindow();
    const win = last();
    expect(win.setAlwaysOnTop).toHaveBeenCalledWith(true, "screen-saver");
    expect(win.setVisibleOnAllWorkspaces).toHaveBeenCalledWith(true, {
      visibleOnFullScreen: true,
      skipTransformProcessType: true,
    });
  });

  it("applies the non-activating style once to the native handle", () => {
    createPillWindow();
    const win = last();
    expect(applyNonActivating).toHaveBeenCalledTimes(1);
    expect(applyNonActivating).toHaveBeenCalledWith(
      win.getNativeWindowHandle.mock.results[0]?.value,
    );
  });

  it("shows inactive and never active when ready", () => {
    createPillWindow();
    const win = last();
    win.handlers.get("ready-to-show")?.();
    expect(win.showInactive).toHaveBeenCalledTimes(1);
    expect(win.show).not.toHaveBeenCalled();
  });

  it("still returns the window and logs when the panel addon fails", () => {
    applyNonActivating.mockReturnValue({ ok: false, reason: "x" });
    const win = createPillWindow();
    expect(win).toBe(last());
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("x"));
  });

  it("logs when the renderer fails to load", async () => {
    state.loadFileResult = Promise.reject(new Error("load failed"));
    createPillWindow();
    await Promise.resolve();
    await Promise.resolve();
    expect(console.error).toHaveBeenCalledWith(
      "pill renderer failed to load",
      expect.any(String),
      expect.any(Error),
    );
  });
});
