import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "../..");
const PNG_SIGNATURE = "89504e470d0a1a0a";

function pngSize(path: string) {
  const buffer = readFileSync(join(root, path));
  expect(buffer.subarray(0, 8).toString("hex")).toBe(PNG_SIGNATURE);
  return [buffer.readUInt32BE(16), buffer.readUInt32BE(20)];
}

describe("icons", () => {
  it("ships a 1024 px app icon", () => {
    expect(pngSize("build/icon.png")).toEqual([1024, 1024]);
  });

  it("ships the tray template at 1x and 2x", () => {
    expect(pngSize("resources/trayTemplate.png")).toEqual([18, 18]);
    expect(pngSize("resources/trayTemplate@2x.png")).toEqual([36, 36]);
  });

  it("draws the tray template in black only", () => {
    const svg = readFileSync(join(root, "resources/trayTemplate.svg"), "utf8");
    expect(svg).not.toMatch(/#(?!000\b)[0-9a-f]{3,6}/i);
  });

  it("points electron-builder at the app icon", () => {
    const config = readFileSync(join(root, "electron-builder.yml"), "utf8");
    expect(config).toContain("icon: build/icon.png");
  });
});
