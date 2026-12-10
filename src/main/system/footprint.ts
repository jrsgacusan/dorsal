import { execFile as nodeExecFile } from "node:child_process";

export type ExecFileLike = (
  file: string,
  args: readonly string[],
  options: { timeout: number; maxBuffer: number },
  callback: (error: Error | null, stdout: string, stderr: string) => void,
) => unknown;

const FOOTPRINT_BIN = "/usr/bin/footprint";
const TIMEOUT_MS = 5000;
const MAX_BUFFER = 1024 * 1024;
const PHYS_FOOTPRINT = /^\s*phys_footprint:\s*(\d+)\s*B\s*$/gm;

const defaultExecFile: ExecFileLike = (file, args, options, callback) =>
  nodeExecFile(file, [...args], options, (error, stdout, stderr) =>
    callback(error, stdout, stderr),
  );

export function parsePhysFootprint(stdout: string): number | undefined {
  const values = [...stdout.matchAll(PHYS_FOOTPRINT)].map((match) => Number(match[1]));
  if (values.length === 0) return undefined;
  return values.reduce((sum, value) => sum + value, 0);
}

export function readPhysFootprint(
  pids: readonly number[],
  execFile: ExecFileLike = defaultExecFile,
): Promise<number> {
  if (pids.length === 0) return Promise.reject(new Error("no processes to measure"));
  const args = ["--noCategories", "-f", "bytes", ...pids.flatMap((pid) => ["-p", String(pid)])];
  return new Promise((resolve, reject) => {
    execFile(
      FOOTPRINT_BIN,
      args,
      { timeout: TIMEOUT_MS, maxBuffer: MAX_BUFFER },
      (error, stdout) => {
        if (error) {
          reject(error);
          return;
        }
        const total = parsePhysFootprint(stdout);
        if (total === undefined) {
          reject(new Error("footprint output had no phys_footprint"));
          return;
        }
        resolve(total);
      },
    );
  });
}
