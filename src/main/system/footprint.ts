import { execFile as nodeExecFile } from "node:child_process";

export type ExecFileLike = (
  file: string,
  args: readonly string[],
  options: { timeout: number; maxBuffer: number },
  callback: (error: Error | null, stdout: string, stderr: string) => void,
) => unknown;

export type PhysFootprint = { bytes: number; processes: number };

const FOOTPRINT_BIN = "/usr/bin/footprint";
const TIMEOUT_MS = 5000;
const MAX_BUFFER = 1024 * 1024;
const PROCESS_HEADER = /\[(\d+)\]:/;
const PHYS_FOOTPRINT = /^\s*phys_footprint:\s*(\d+)\s*B\s*$/;

const defaultExecFile: ExecFileLike = (file, args, options, callback) =>
  nodeExecFile(file, [...args], options, (error, stdout, stderr) =>
    callback(error, stdout, stderr),
  );

export function parsePhysFootprint(
  stdout: string,
  pids: readonly number[],
): PhysFootprint | undefined {
  const wanted = new Set(pids);
  const counted = new Set<number>();
  let bytes = 0;
  let current: number | undefined;
  for (const line of stdout.split("\n")) {
    const header = PROCESS_HEADER.exec(line);
    if (header) {
      current = Number(header[1]);
      continue;
    }
    const value = PHYS_FOOTPRINT.exec(line);
    if (value && current !== undefined && wanted.has(current) && !counted.has(current)) {
      counted.add(current);
      bytes += Number(value[1]);
    }
  }
  if (counted.size === 0) return undefined;
  return { bytes, processes: counted.size };
}

export function readPhysFootprint(
  pids: readonly number[],
  execFile: ExecFileLike = defaultExecFile,
): Promise<PhysFootprint> {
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
        const total = parsePhysFootprint(stdout, pids);
        if (total === undefined) {
          reject(new Error("footprint output had no phys_footprint for the requested processes"));
          return;
        }
        resolve(total);
      },
    );
  });
}
