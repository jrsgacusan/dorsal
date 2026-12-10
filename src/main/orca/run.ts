import { execFile as nodeExecFile } from "node:child_process";
import { z } from "zod";
import type { AgentRow } from "../../shared/agents";
import { findOrcaBinary } from "./binary";
import {
  agentReadArgs,
  agentShowArgs,
  closeTerminalArgs,
  menuEnterArgs,
  menuKeyArgs,
  ORCA_COMMANDS,
  RAISE_ORCA,
  renameTerminalArgs,
  replyArgs,
  screenReadArgs,
  switchTerminalArgs,
  terminalListArgs,
  type OrcaCommand,
} from "./commands";
import {
  AgentReadResultSchema,
  AgentShowResultSchema,
  EnvelopeSchema,
  MenuSendResultSchema,
  RenameResultSchema,
  RESULT_SCHEMAS,
  SendResultSchema,
  TerminalListResultSchema,
  TerminalReadResultSchema,
  type AgentReadResult,
  type AgentShowResult,
  type OrcaResultFor,
  type TerminalListResult,
} from "./schema";

export type OrcaFailure = {
  ok: false;
  kind: "not-installed" | "spawn" | "timeout" | "bad-json" | "schema" | "orca" | "prompt-blocked";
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

function parseReply(key: string, stdout: string, resultSchema: z.ZodType): OrcaResult<unknown> {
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
    if (envelope.data.error?.code === "agent_prompt_blocked") {
      return failure("prompt-blocked", envelope.data.error.message ?? "Orca returned an error");
    }
    return failure("orca", envelope.data.error?.message ?? "Orca returned an error");
  }
  const parsed = resultSchema.safeParse(envelope.data.result);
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

  function invoke(
    label: string,
    binary: string,
    args: readonly string[],
    resultSchema: z.ZodType,
  ): Promise<OrcaResult<unknown>> {
    return new Promise((resolve) => {
      exec(binary, args, { timeout, maxBuffer: MAX_BUFFER }, (error, stdout, stderr) => {
        if (error?.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") {
          console.error("orca", label, "spawn", error.message, stderr);
          return resolve(failure("spawn", "Orca returned too much output"));
        }
        if (error?.killed) return resolve(failure("timeout", "Orca timed out"));
        if (!error) return resolve(parseReply(label, stdout, resultSchema));
        const reply = parseReply(label, stdout, resultSchema);
        if (!reply.ok && (reply.kind === "orca" || reply.kind === "prompt-blocked")) {
          return resolve(reply);
        }
        console.error("orca", label, "spawn", error.message, stderr);
        resolve(failure("spawn", "Orca CLI failed"));
      });
    });
  }

  function execute(key: OrcaCommand): Promise<OrcaResult<unknown>> {
    const binary = findBinary();
    if (!binary) return Promise.resolve(failure("not-installed", "Orca CLI not found"));
    return invoke(key, binary, ORCA_COMMANDS[key], RESULT_SCHEMAS[key]);
  }

  function raiseOrca(): Promise<{ ok: true } | OrcaFailure> {
    return new Promise((resolve) => {
      exec(
        RAISE_ORCA.file,
        RAISE_ORCA.args,
        { timeout, maxBuffer: MAX_BUFFER },
        (error, _stdout, stderr) => {
          if (!error) return resolve({ ok: true });
          console.error("orca", "raise", error.message, stderr);
          resolve(failure("spawn", "Switched to the terminal, but couldn't bring Orca forward"));
        },
      );
    });
  }

  function listTerminals(worktreeId: string): Promise<OrcaResult<TerminalListResult>> {
    const binary = findBinary();
    if (!binary) return Promise.resolve(failure("not-installed", "Orca CLI not found"));
    return invoke(
      "terminal list",
      binary,
      terminalListArgs(worktreeId),
      TerminalListResultSchema,
    ) as Promise<OrcaResult<TerminalListResult>>;
  }

  async function openTerminal(
    target: string | NonNullable<AgentRow["openPane"]>,
  ): Promise<{ ok: true } | OrcaFailure> {
    let handle: string;
    if (typeof target === "string") {
      handle = target;
    } else {
      const listed = await listTerminals(target.worktreeId);
      if (!listed.ok) return listed;
      const matches = listed.result.terminals.filter(
        (terminal) =>
          terminal.worktreeId === target.worktreeId &&
          terminal.executionHostId === "local" &&
          terminal.connected === true &&
          terminal.orphaned === false &&
          terminal.tabId &&
          terminal.leafId &&
          `${terminal.tabId}:${terminal.leafId}` === target.paneKey,
      );
      const found = matches[0]?.handle;
      if (matches.length !== 1 || !found || !/^term_[A-Za-z0-9][A-Za-z0-9_-]*$/.test(found)) {
        return failure("orca", "Couldn't locate that agent's terminal in Orca");
      }
      handle = found;
    }
    const binary = findBinary();
    if (!binary) return failure("not-installed", "Orca CLI not found");
    const switched = await invoke(
      "terminal switch",
      binary,
      switchTerminalArgs(handle),
      z.unknown(),
    );
    if (!switched.ok) {
      console.error("orca", "terminal switch", handle, switched.kind, switched.message);
      return switched;
    }
    return raiseOrca();
  }

  async function closeTerminal(handle: string): Promise<{ ok: true } | OrcaFailure> {
    const binary = findBinary();
    if (!binary) {
      const missing = failure("not-installed", "Orca CLI not found");
      console.error("orca", "terminal close", handle, missing.kind, missing.message);
      return missing;
    }
    const closed = await invoke("terminal close", binary, closeTerminalArgs(handle), z.unknown());
    if (!closed.ok) {
      console.error("orca", "terminal close", handle, closed.kind, closed.message);
      if (closed.kind === "timeout") {
        return failure("timeout", "Orca didn't confirm in time. Check Orca before you retry");
      }
      return closed;
    }
    return { ok: true };
  }

  async function sendReply(handle: string, text: string): Promise<{ ok: true } | OrcaFailure> {
    const binary = findBinary();
    if (!binary) return failure("not-installed", "Orca CLI not found");
    const sent = await invoke("terminal send", binary, replyArgs(handle, text), SendResultSchema);
    if (!sent.ok) {
      if (sent.kind === "timeout") {
        return failure(
          "timeout",
          "Orca didn't confirm in time. Check the agent's terminal before you retry",
        );
      }
      return sent;
    }
    const parsed = SendResultSchema.safeParse(sent.result);
    if (parsed.success && parsed.data.accepted === false) {
      return failure("orca", "Orca didn't take the reply");
    }
    return { ok: true };
  }

  async function renameTerminal(
    handle: string,
    title: string,
  ): Promise<{ ok: true } | OrcaFailure> {
    const binary = findBinary();
    if (!binary) return failure("not-installed", "Orca CLI not found");
    const renamed = await invoke(
      "terminal rename",
      binary,
      renameTerminalArgs(handle, title),
      RenameResultSchema,
    );
    if (!renamed.ok) return renamed;
    return { ok: true };
  }

  async function readScreen(handle: string): Promise<OrcaResult<string[]>> {
    const binary = findBinary();
    if (!binary) return failure("not-installed", "Orca CLI not found");
    const read = await invoke(
      "terminal read",
      binary,
      screenReadArgs(handle),
      TerminalReadResultSchema,
    );
    if (!read.ok) return read;
    const parsed = TerminalReadResultSchema.safeParse(read.result);
    if (!parsed.success) return failure("schema", "Orca returned an unexpected reply");
    const { terminal } = parsed.data;
    if (terminal.source !== "screen") {
      return failure("schema", "Orca couldn't render that terminal");
    }
    return { ok: true, result: terminal.tail };
  }

  async function sendMenuInput(
    label: string,
    args: readonly string[],
    refused: string,
  ): Promise<{ ok: true } | OrcaFailure> {
    const binary = findBinary();
    if (!binary) return failure("not-installed", "Orca CLI not found");
    const sent = await invoke(label, binary, args, MenuSendResultSchema);
    if (!sent.ok) {
      if (sent.kind === "timeout") {
        return failure(
          "timeout",
          "Orca didn't confirm in time. Check the agent's terminal before you retry",
        );
      }
      return sent;
    }
    const parsed = MenuSendResultSchema.safeParse(sent.result);
    const accepted = parsed.success ? (parsed.data.send?.accepted ?? parsed.data.accepted) : null;
    if (accepted !== true) return failure("orca", refused);
    return { ok: true };
  }

  async function sendKey(handle: string, key: string): Promise<{ ok: true } | OrcaFailure> {
    if (!/^[1-9]$/.test(key)) return failure("orca", "That option can't be sent");
    return sendMenuInput("terminal send key", menuKeyArgs(handle, key), "Orca didn't take the key");
  }

  function sendEnter(handle: string): Promise<{ ok: true } | OrcaFailure> {
    return sendMenuInput("terminal send enter", menuEnterArgs(handle), "Orca didn't take Enter");
  }

  function run<K extends OrcaCommand>(key: K): Promise<OrcaResult<OrcaResultFor<K>>> {
    const running = inFlight.get(key);
    if (running) return running as Promise<OrcaResult<OrcaResultFor<K>>>;
    const call = execute(key).finally(() => inFlight.delete(key));
    inFlight.set(key, call);
    return call as Promise<OrcaResult<OrcaResultFor<K>>>;
  }

  const reading = new Map<string, Promise<OrcaResult<AgentReadResult>>>();

  function readAgent(sessionId: string): Promise<OrcaResult<AgentReadResult>> {
    const running = reading.get(sessionId);
    if (running) return running;
    const binary = findBinary();
    if (!binary) return Promise.resolve(failure("not-installed", "Orca CLI not found"));
    const call = (
      invoke("agent read", binary, agentReadArgs(sessionId), AgentReadResultSchema) as Promise<
        OrcaResult<AgentReadResult>
      >
    ).finally(() => reading.delete(sessionId));
    reading.set(sessionId, call);
    return call;
  }

  function showAgent(sessionId: string): Promise<OrcaResult<AgentShowResult>> {
    const binary = findBinary();
    if (!binary) return Promise.resolve(failure("not-installed", "Orca CLI not found"));
    return invoke("agent show", binary, agentShowArgs(sessionId), AgentShowResultSchema) as Promise<
      OrcaResult<AgentShowResult>
    >;
  }

  return {
    run,
    listTerminals,
    openTerminal,
    renameTerminal,
    closeTerminal,
    sendReply,
    readAgent,
    showAgent,
    readScreen,
    sendKey,
    sendEnter,
  };
}

export type OrcaRunner = ReturnType<typeof createOrcaRunner>;
