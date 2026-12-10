import { describe, expect, it, vi } from "vitest";
import { createLoginItem } from "./login";

describe("createLoginItem", () => {
  it("reads the OS setting", () => {
    const app = {
      getLoginItemSettings: () => ({ openAtLogin: true }),
      setLoginItemSettings: vi.fn(),
    };
    expect(createLoginItem(app).enabled()).toBe(true);
  });

  it("writes the OS setting", () => {
    const app = {
      getLoginItemSettings: () => ({ openAtLogin: false }),
      setLoginItemSettings: vi.fn(),
    };
    createLoginItem(app).set(true);
    expect(app.setLoginItemSettings).toHaveBeenCalledWith({ openAtLogin: true });
  });
});

describe("createLoginItem failures", () => {
  it("logs and does not throw when macOS refuses", () => {
    const log = vi.fn();
    const app = {
      getLoginItemSettings: () => ({ openAtLogin: false }),
      setLoginItemSettings: vi.fn(() => {
        throw new Error("denied");
      }),
    };
    expect(() => createLoginItem(app, log).set(true)).not.toThrow();
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("open at login could not be changed: denied"),
    );
  });

  it("logs when the setting does not stick", () => {
    const log = vi.fn();
    const app = {
      getLoginItemSettings: () => ({ openAtLogin: false }),
      setLoginItemSettings: vi.fn(),
    };
    createLoginItem(app, log).set(true);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("open at login is still off"));
  });
});
