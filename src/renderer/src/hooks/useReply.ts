import { useSyncExternalStore } from "react";
import type { AgentReply, ReplyStore } from "@/lib/replies";

export function useReply(store: ReplyStore, key: string): AgentReply {
  return useSyncExternalStore(store.subscribe, () => store.get(key));
}
