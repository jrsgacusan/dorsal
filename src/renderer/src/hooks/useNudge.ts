import { useSubscription } from "@trpc/tanstack-react-query";
import { useCallback, useState } from "react";
import type { AgentRow, AgentsView } from "../../../shared/agents";
import { nudgeAgent, nudgeFromChanges, nudgeId, type NudgeTarget } from "@/lib/nudge";
import { useTRPC } from "@/lib/trpc";

export function useNudge(view: AgentsView): {
  agent: AgentRow | null;
  id: string | null;
  dismiss: () => void;
} {
  const trpc = useTRPC();
  const [target, setTarget] = useState<NudgeTarget | null>(null);
  useSubscription(
    trpc.agents.onGroupChange.subscriptionOptions(undefined, {
      onData: (changes) => {
        const next = nudgeFromChanges(changes);
        if (next !== null) setTarget(next);
      },
      onError: (error) => {
        console.error("group change subscription", error);
      },
    }),
  );
  const dismiss = useCallback(() => setTarget(null), []);
  const agent = nudgeAgent(target, view);
  return { agent, id: agent && target ? nudgeId(target) : null, dismiss };
}
