import type { ChatView } from "../../shared/agents";
import {
  isOrcaDown,
  toChatTurns,
  type AgentReadResult,
  type OrcaFailure,
  type OrcaResult,
  type StatusResult,
} from "../orca";

export const CHAT_POLL_MS = 3000;

export type ConversationDeps = {
  readAgent(id: string): Promise<OrcaResult<AgentReadResult>>;
  status(): Promise<OrcaResult<StatusResult>>;
  now?: () => number;
  wait?: (ms: number, signal: AbortSignal) => Promise<void>;
};

function defaultWait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const done = () => {
      clearTimeout(handle);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const handle = setTimeout(done, ms);
    signal.addEventListener("abort", done, { once: true });
  });
}

function checksStatus(kind: OrcaFailure["kind"]): boolean {
  return kind === "spawn" || kind === "orca" || kind === "timeout";
}

async function viewAfterFailure(deps: ConversationDeps, failure: OrcaFailure): Promise<ChatView> {
  if (failure.kind === "not-installed") {
    return { status: "orca-not-running", message: failure.message };
  }
  if (checksStatus(failure.kind)) {
    const status = await deps.status();
    if (status.ok && isOrcaDown(status.result)) {
      return { status: "orca-not-running", message: "Orca isn't running" };
    }
  }
  return { status: "error", message: failure.message };
}

async function readView(
  deps: ConversationDeps,
  sessionId: string,
  now: () => number,
): Promise<ChatView> {
  try {
    const result = await deps.readAgent(sessionId);
    if (result.ok) {
      return {
        status: "ready",
        turns: toChatTurns(result.result),
        limited: result.result.limited === true,
        at: now(),
      };
    }
    return await viewAfterFailure(deps, result);
  } catch (error) {
    console.error("conversation", sessionId, "read failed", error);
    return { status: "error", message: error instanceof Error ? error.message : String(error) };
  }
}

function withoutTime(view: ChatView): string {
  return JSON.stringify(view.status === "ready" ? { ...view, at: 0 } : view);
}

export async function* watchConversation(
  deps: ConversationDeps,
  sessionId: string,
  signal: AbortSignal,
): AsyncGenerator<ChatView> {
  const now = deps.now ?? Date.now;
  const wait = deps.wait ?? defaultWait;
  if (signal.aborted) return;
  yield { status: "loading" };
  let last: string | undefined;
  while (!signal.aborted) {
    const view = await readView(deps, sessionId, now);
    if (signal.aborted) return;
    const key = withoutTime(view);
    if (key !== last) {
      last = key;
      yield view;
    }
    await wait(CHAT_POLL_MS, signal);
  }
}
