import type { ReplyResult } from "../../../shared/agents";

export type ReplyStatus = "sending" | "delivered" | "failed" | "not-sent";

export type Outgoing = {
  id: number;
  text: string;
  status: ReplyStatus;
  message: string | null;
  sentAt: number;
};

export type AgentReply = { draft: string; outgoing: Outgoing | null };

export type SendReply = (input: { key: string; text: string }) => Promise<ReplyResult>;

export type ReplyStore = {
  subscribe: (listener: () => void) => () => void;
  version: () => number;
  get: (key: string) => AgentReply;
  setDraft: (key: string, text: string) => void;
  send: (key: string) => Promise<void>;
  retry: (key: string) => Promise<void>;
};

const EMPTY: AgentReply = { draft: "", outgoing: null };

export function createReplyStore(send: SendReply, now: () => number = Date.now): ReplyStore {
  const replies = new Map<string, AgentReply>();
  const listeners = new Set<() => void>();
  let version = 0;
  let nextId = 0;

  function get(key: string): AgentReply {
    return replies.get(key) ?? EMPTY;
  }

  function change(key: string, next: Partial<AgentReply>) {
    replies.set(key, { ...get(key), ...next });
    version += 1;
    listeners.forEach((listener) => listener());
  }

  function settle(key: string, id: number, next: Partial<Outgoing>, clearDraft: boolean) {
    const reply = get(key);
    const current = reply.outgoing;
    if (!current || current.id !== id) return;
    change(key, {
      outgoing: { ...current, ...next },
      ...(clearDraft && reply.draft === current.text ? { draft: "" } : {}),
    });
  }

  async function dispatch(key: string, text: string) {
    nextId += 1;
    const id = nextId;
    change(key, {
      outgoing: { id, text, status: "sending", message: null, sentAt: now() },
    });
    try {
      const result = await send({ key, text });
      if (result.ok) {
        settle(key, id, { status: "delivered", message: null }, true);
      } else {
        settle(
          key,
          id,
          { status: result.reason === "menu" ? "not-sent" : "failed", message: result.message },
          false,
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      settle(key, id, { status: "failed", message }, false);
    }
  }

  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    version: () => version,
    get,
    setDraft: (key, text) => {
      if (get(key).draft === text) return;
      change(key, { draft: text });
    },
    send: async (key) => {
      const { draft, outgoing } = get(key);
      if (draft.trim() === "" || outgoing?.status === "sending") return;
      await dispatch(key, draft);
    },
    retry: async (key) => {
      const { outgoing } = get(key);
      if (outgoing?.status !== "failed") return;
      await dispatch(key, outgoing.text);
    },
  };
}
