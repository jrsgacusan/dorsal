import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "../..");
const PNG_SIGNATURE = "89504e470d0a1a0a";
const RGBA_COLOR_TYPE = 6;

const targets = [
  { svg: "build/icon.svg", png: "build/icon.png", width: 1024, tray: false },
  { svg: "resources/trayTemplate.svg", png: "resources/trayTemplate.png", width: 18, tray: true },
  {
    svg: "resources/trayTemplate.svg",
    png: "resources/trayTemplate@2x.png",
    width: 36,
    tray: true,
  },
];

function pngSize(path: string) {
  const buffer = readFileSync(join(root, path));
  expect(buffer.subarray(0, 8).toString("hex")).toBe(PNG_SIGNATURE);
  return [buffer.readUInt32BE(16), buffer.readUInt32BE(20)];
}

function render(svg: string, width: number) {
  return new Resvg(readFileSync(join(root, svg)), {
    fitTo: { mode: "width", value: width },
  }).render();
}

describe("icons", () => {
  it("ships a 1024 px app icon", () => {
    expect(pngSize("build/icon.png")).toEqual([1024, 1024]);
  });

  it("ships the tray template at 1x and 2x", () => {
    expect(pngSize("resources/trayTemplate.png")).toEqual([18, 18]);
    expect(pngSize("resources/trayTemplate@2x.png")).toEqual([36, 36]);
  });

  it.each(targets)("$png matches a fresh render of its SVG", ({ svg, png, width }) => {
    const fresh = render(svg, width).asPng();
    expect(Buffer.compare(fresh, readFileSync(join(root, png)))).toBe(0);
  });

  it.each(targets)("$png is stored as RGBA", ({ png }) => {
    expect(readFileSync(join(root, png))[25]).toBe(RGBA_COLOR_TYPE);
  });

  it.each(targets)("$png draws something", ({ svg, width, tray }) => {
    const alphas = Array.from(render(svg, width).pixels).filter((_, index) => index % 4 === 3);
    expect(alphas.some((alpha) => alpha > 0)).toBe(true);
    if (tray) {
      expect(alphas.some((alpha) => alpha === 0)).toBe(true);
    }
  });

  it("draws the tray template in black only", () => {
    const svg = readFileSync(join(root, "resources/trayTemplate.svg"), "utf8");
    const colors = [...svg.matchAll(/(?:fill|stroke)="([^"]*)"/g)].map((match) => match[1]);
    expect(colors.length).toBeGreaterThan(0);
    for (const color of colors) {
      expect(["none", "black", "#000", "#000000"]).toContain(color);
    }
  });

  it("points electron-builder at the app icon", () => {
    const config = readFileSync(join(root, "electron-builder.yml"), "utf8");
    expect(config).toContain("icon: build/icon.png");
  });
});
