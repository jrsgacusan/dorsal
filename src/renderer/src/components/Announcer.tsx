import type { AgentsView } from "../../../shared/agents";
import { summarize } from "@/lib/summary";

export function Announcer({ view }: { view: AgentsView }) {
  const { sentence } = summarize(view);
  return (
    <>
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {view.status === "error" ? "" : sentence}
      </div>
      <div role="alert" className="sr-only">
        {view.status === "error" ? `Can't read Orca: ${view.message}` : ""}
      </div>
    </>
  );
}
