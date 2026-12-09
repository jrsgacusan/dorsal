import { execFile as nodeExecFile } from "node:child_process";
import { z } from "zod";
import { findOrcaBinary } from "./binary";
import { ORCA_COMMANDS, type OrcaCommand } from "./commands";
import { EnvelopeSchema, RESULT_SCHEMAS, type OrcaResultFor } from "./schema";

export type OrcaFailure = {
  ok: false;
  kind: "not-installed" | "spawn" | "timeout" | "bad-json" | "schema" | "orca";
  message: string;
};

export type OrcaResult<T> = { ok: true; result: T } | OrcaFailure;

type ExecError = Error & { code?: unknown; killed?: boolean; signal?: unknown };

export type ExecFileLike = (
  file: string,
  args: readonly string[],
  options: { timeout: number; maxBuffer: number },
  callback: (error: ExecError | null, stdout: string, stderr: string) => void,
) => unknown;

const TIMEOUT_MS = 10_000;
const MAX_BUFFER = 8 * 1024 * 1024;

const defaultExecFile: ExecFileLike = (file, args, options, callback) =>
  nodeExecFile(file, [...args], options, (error, stdout, stderr) =>
    callback(error, stdout, stderr),
  );

function failure(kind: OrcaFailure["kind"], message: string): OrcaFailure {
  return { ok: false, kind, message };
}

function parseReply(key: OrcaCommand, stdout: string): OrcaResult<unknown> {
  let json: unknown;
  try {
    json = JSON.parse(stdout);
  } catch {
    console.error("orca", key, "bad-json", stdout.slice(0, 500));
    return failure("bad-json", "Orca returned an unexpected reply");
  }
  const envelope = EnvelopeSchema.safeParse(json);
  if (!envelope.success) {
    console.error("orca", key, "schema", z.prettifyError(envelope.error));
    return failure("schema", "Orca returned an unexpected reply");
  }
  if (!envelope.data.ok) {
    return failure("orca", envelope.data.error?.message ?? "Orca returned an error");
  }
  const parsed = RESULT_SCHEMAS[key].safeParse(envelope.data.result);
  if (!parsed.success) {
    console.error("orca", key, "schema", z.prettifyError(parsed.error));
    return failure("schema", "Orca returned an unexpected reply");
  }
  return { ok: true, result: parsed.data };
}

export function createOrcaRunner(
  deps: {
    execFile?: ExecFileLike;
    findBinary?: () => string | undefined;
    timeoutMs?: number;
  } = {},
) {
  const exec = deps.execFile ?? defaultExecFile;
  const findBinary = deps.findBinary ?? (() => findOrcaBinary());
  const timeout = deps.timeoutMs ?? TIMEOUT_MS;
  const inFlight = new Map<OrcaCommand, Promise<OrcaResult<unknown>>>();

  function execute(key: OrcaCommand): Promise<OrcaResult<unknown>> {
    const binary = findBinary();
    if (!binary) return Promise.resolve(failure("not-installed", "Orca CLI not found"));
    return new Promise((resolve) => {
      exec(
        binary,
        ORCA_COMMANDS[key],
        { timeout, maxBuffer: MAX_BUFFER },
        (error, stdout, stderr) => {
          if (error?.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") {
            console.error("orca", key, "spawn", error.message, stderr);
            return resolve(failure("spawn", "Orca returned too much output"));
          }
          if (error?.killed) return resolve(failure("timeout", "Orca timed out"));
          if (!error) return resolve(parseReply(key, stdout));
          const reply = parseReply(key, stdout);
          if (!reply.ok && reply.kind === "orca") return resolve(reply);
          console.error("orca", key, "spawn", error.message, stderr);
          resolve(failure("spawn", "Orca CLI failed"));
        },
      );
    });
  }

  function run<K extends OrcaCommand>(key: K): Promise<OrcaResult<OrcaResultFor<K>>> {
    const running = inFlight.get(key);
    if (running) return running as Promise<OrcaResult<OrcaResultFor<K>>>;
    const call = execute(key).finally(() => inFlight.delete(key));
    inFlight.set(key, call);
    return call as Promise<OrcaResult<OrcaResultFor<K>>>;
  }

  return { run };
}
