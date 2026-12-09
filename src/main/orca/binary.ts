import { accessSync, constants } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const BUNDLE_PATH = "Applications/Orca.app/Contents/Resources/bin/orca";

function isExecutable(path: string): boolean {
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function findOrcaBinary(
  env: NodeJS.ProcessEnv = process.env,
  exists: (path: string) => boolean = isExecutable,
): string | undefined {
  const candidates = [
    env["ORCA_CLI_PATH"],
    `/${BUNDLE_PATH}`,
    join(homedir(), BUNDLE_PATH),
    "/usr/local/bin/orca",
  ];
  return candidates.find((path): path is string => Boolean(path) && exists(path as string));
}
