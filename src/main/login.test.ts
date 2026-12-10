import { describe, expect, it, vi } from "vitest";
import { createLoginItem } from "./login";

describe("createLoginItem", () => {
  it("reads the OS setting", () => {
    const app = { getLoginItemSettings: () => ({ openAtLogin: true }), setLoginItemSettings: vi.fn() };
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
