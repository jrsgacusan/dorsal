import type { AgentRow, AgentsView } from "../../../shared/agents";

export function orcaOpenTarget(agent: AgentRow): string | null {
  return agent.terminal ?? (agent.openPane ? agent.key : null);
}

export type PillSummary = {
  tone: "amber" | "blue" | "grey" | "dim" | "failed" | "limited";
  text: string;
  needCount?: number;
  workingText?: string;
};

export type Mood = "busy" | "needs-you" | "done" | "off" | "idle" | "sleeping" | "error";

export type Summary = { mood: Mood; sentence: string; pill: PillSummary };

function plural(count: number, singular: string, many: string): string {
  return count === 1 ? singular : many;
}

export function countStates(view: AgentsView): {
  needs: number;
  yourTurn: number;
  working: number;
  limited: number;
  done: number;
} {
  const counts = { needs: 0, yourTurn: 0, working: 0, limited: 0, done: 0 };
  if (view.status !== "ready") return counts;
  for (const agent of view.agents) {
    if (agent.state === "needs-you") counts.needs += 1;
    else if (agent.state === "your-turn") counts.yourTurn += 1;
    else if (agent.state === "working") counts.working += 1;
    else if (agent.state === "rate-limited") counts.limited += 1;
    else counts.done += 1;
  }
  return counts;
}

export function summarize(view: AgentsView): Summary {
  switch (view.status) {
    case "loading":
      return { mood: "idle", sentence: "Loading agents", pill: { tone: "dim", text: "Loading" } };
    case "orca-not-running":
      return {
        mood: "off",
        sentence: "Orca isn't running",
        pill: { tone: "dim", text: "Orca not running" },
      };
    case "error":
      return {
        mood: "error",
        sentence: "Can't read Orca",
        pill: { tone: "amber", text: "Orca error" },
      };
    case "ready":
      break;
  }
  const { needs, yourTurn, working, limited, done } = countStates(view);
  if (needs > 0) {
    const verb = plural(needs, "agent needs you", "agents need you");
    const sentence = working > 0 ? `${needs} ${verb}, ${working} working` : `${needs} ${verb}`;
    const pill: PillSummary = { tone: "amber", text: "need you", needCount: needs };
    if (working > 0) pill.workingText = `${working} working`;
    return { mood: "needs-you", sentence, pill };
  }
  if (working > 0) {
    return {
      mood: "busy",
      sentence: `${working} ${plural(working, "agent working", "agents working")}${limited ? `, ${limited} rate limited` : ""}`,
      pill: { tone: "blue", text: `${working} working${limited ? ` · ${limited} limited` : ""}` },
    };
  }
  if (limited > 0) {
    return {
      mood: "error",
      sentence: `${limited} ${plural(limited, "agent reached its rate limit", "agents reached their rate limits")}`,
      pill: { tone: "limited", text: "Limit reached" },
    };
  }
  if (view.agents.some((agent) => agent.failed)) {
    return {
      mood: "error",
      sentence: "An agent run failed",
      pill: { tone: "failed", text: "Run failed" },
    };
  }
  if (yourTurn > 0) {
    return {
      mood: "idle",
      sentence: `${yourTurn} ${plural(yourTurn, "agent", "agents")} ended a turn`,
      pill: { tone: "grey", text: "Your turn" },
    };
  }
  if (done > 0) {
    return {
      mood: "done",
      sentence: done === 1 ? "1 agent done" : `All ${done} agents done`,
      pill: { tone: "grey", text: "All done" },
    };
  }
  return {
    mood: "sleeping",
    sentence: "No agents running in Orca",
    pill: { tone: "grey", text: "No agents" },
  };
}
