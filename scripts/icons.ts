import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";

const root = join(import.meta.dirname, "..");

const targets = [
  { source: "build/icon.svg", output: "build/icon.png", width: 1024 },
  ...[512, 128, 32, 16].map((width) => ({
    source: "build/icon.svg",
    output: `brand/icon-${width}.png`,
    width,
  })),
  { source: "resources/trayTemplate.svg", output: "resources/trayTemplate.png", width: 18 },
  { source: "resources/trayTemplate.svg", output: "resources/trayTemplate@2x.png", width: 36 },
  { source: "brand/dmg-background.svg", output: "brand/dmg-background.png", width: 660 },
  { source: "brand/dmg-background.svg", output: "brand/dmg-background@2x.png", width: 1320 },
  ...Object.entries({
    "icon-mascot": 1024,
    "volume-icon": 1024,
    "download-macos": 520,
    "wordmark-light": 416,
    "wordmark-dark": 416,
    "lockup-light": 550,
    "lockup-dark": 550,
    "social-card": 1200,
    favicon: 32,
  }).map(([name, width]) => ({
    source: `brand/${name}.svg`,
    output: `brand/${name}.png`,
    width,
  })),
];

for (const { source, output, width } of targets) {
  const svg = readFileSync(join(root, source));
  const png = new Resvg(svg, { fitTo: { mode: "width", value: width } }).render().asPng();
  writeFileSync(join(root, output), png);
}
