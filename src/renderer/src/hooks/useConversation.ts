import { skipToken } from "@tanstack/react-query";
import { useSubscription } from "@trpc/tanstack-react-query";
import { useEffect, useState } from "react";
import type { ChatView } from "../../../shared/agents";
import { useTRPC } from "@/lib/trpc";

const LOADING: ChatView = { status: "loading" };

export function useConversation(sessionId: string | null): ChatView {
  const trpc = useTRPC();
  const [received, setReceived] = useState<{ sessionId: string; view: ChatView } | null>(null);
  useSubscription(
    trpc.agents.conversation.subscriptionOptions(sessionId ? { sessionId } : skipToken, {
      onData: (view) => {
        if (sessionId) setReceived({ sessionId, view });
      },
      onError: (error) => {
        console.error("conversation subscription", error);
        if (sessionId)
          setReceived({ sessionId, view: { status: "error", message: error.message } });
      },
    }),
  );
  useEffect(() => {
    if (sessionId === null) setReceived(null);
  }, [sessionId]);
  if (sessionId !== null && received?.sessionId === sessionId) return received.view;
  return LOADING;
}
