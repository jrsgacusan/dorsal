import type { AgentsView } from "../../../shared/agents";
import { summarize, type PillSummary } from "./summary";

export type Mood = "busy" | "needs-you" | "done" | "off";

const MOODS: Record<PillSummary["tone"], Mood> = {
  amber: "needs-you",
  blue: "busy",
  grey: "done",
  dim: "off",
};

export function moodOf(tone: PillSummary["tone"]): Mood {
  return MOODS[tone];
}

export function moodOfView(view: AgentsView): Mood {
  return moodOf(summarize(view).pill.tone);
}
