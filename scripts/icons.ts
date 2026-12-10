import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";

const root = join(import.meta.dirname, "..");

const targets = [
  { source: "build/icon.svg", output: "build/icon.png", width: 1024 },
  { source: "resources/trayTemplate.svg", output: "resources/trayTemplate.png", width: 18 },
  { source: "resources/trayTemplate.svg", output: "resources/trayTemplate@2x.png", width: 36 },
];

for (const { source, output, width } of targets) {
  const svg = readFileSync(join(root, source));
  const png = new Resvg(svg, { fitTo: { mode: "width", value: width } }).render().asPng();
  writeFileSync(join(root, output), png);
}
