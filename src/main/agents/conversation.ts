import type { ChatSource, ChatEntry, ChatView } from "../../shared/agents";
import {
  isOrcaDown,
  toChatEntries,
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
  rich?: (
    sessionId: string,
    lastAgentMessage: string | null,
  ) => Promise<{ source: ChatSource; entries: ChatEntry[] } | null>;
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

function lastAgentMessage(result: AgentReadResult): string | null {
  for (let index = result.entries.length - 1; index >= 0; index -= 1) {
    const entry = result.entries[index];
    if (entry?.role === "assistant" && entry.text?.trim()) return entry.text;
  }
  return null;
}

function orcaView(result: AgentReadResult) {
  const entries = toChatEntries(result);
  return entries.length > 0 ? { source: "orca" as const, entries } : undefined;
}

async function richView(deps: ConversationDeps, sessionId: string, result: AgentReadResult) {
  if (!deps.rich) return orcaView(result);
  try {
    return (await deps.rich(sessionId, lastAgentMessage(result))) ?? orcaView(result);
  } catch (error) {
    console.error("conversation", sessionId, "transcript read failed", error);
    return orcaView(result);
  }
}

async function readView(
  deps: ConversationDeps,
  sessionId: string,
  now: () => number,
): Promise<ChatView> {
  try {
    const result = await deps.readAgent(sessionId);
    if (result.ok) {
      const rich = await richView(deps, sessionId, result.result);
      return {
        status: "ready",
        turns: toChatTurns(result.result),
        limited: result.result.limited === true,
        at: now(),
        ...(rich ? { rich } : {}),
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
