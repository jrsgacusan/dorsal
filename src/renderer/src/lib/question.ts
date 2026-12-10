export type SplitQuestion = { context: string; question: string };

const SENTENCE_END = /[.!?]\s+/g;

export function splitQuestion(text: string): SplitQuestion | null {
  const trimmed = text.trim();
  if (!trimmed.endsWith("?")) return null;
  const body = trimmed.slice(0, -1);
  let start = 0;
  for (const match of body.matchAll(SENTENCE_END)) {
    start = match.index + match[0].length;
  }
  return {
    context: trimmed.slice(0, start).trim(),
    question: trimmed.slice(start),
  };
}
