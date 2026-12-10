import {
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  FilePen,
  CircleDashed,
  Wrench,
} from "lucide-react";
import type { ChatEntry, ChatStep, DiffLine } from "../../../shared/agents";
import { ChatMarkdown } from "@/components/ChatMarkdown";
import { cn } from "@/lib/utils";

type Tool = Extract<ChatStep, { kind: "tool" }>;

export function duration(ms: number): string {
  const seconds = Math.max(1, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

export function entryKeys(entries: ChatEntry[]): string[] {
  const seen = new Map<string, number>();
  let previous = "start";
  return entries.map((entry) => {
    const base =
      entry.kind === "work"
        ? `work:${previous}`
        : `${entry.kind}:${entry.at ?? ""}:${entry.text.slice(0, 48)}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    previous = `${base}:${count}`;
    return previous;
  });
}

const OUTPUT_LINES = 14;
const DIFF_LINES = 40;

export function headLines(text: string, max: number): { shown: string; more: number } {
  const lines = text.replace(/\s+$/, "").split("\n");
  return { shown: lines.slice(0, max).join("\n"), more: Math.max(0, lines.length - max) };
}

function More({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <p className="m-0 px-2 py-1 text-[11px] text-text-3">
      {count} more {count === 1 ? "line" : "lines"} in Orca
    </p>
  );
}

function counts(diff: DiffLine[]): { added: number; removed: number } {
  return {
    added: diff.filter((line) => line.kind === "add").length,
    removed: diff.filter((line) => line.kind === "del").length,
  };
}

function base(path: string): string {
  return path.split("/").filter(Boolean).at(-1) ?? path;
}

function DiffCard({ file, diff }: { file: string | null; diff: DiffLine[] }) {
  const { added, removed } = counts(diff);
  return (
    <div data-slot="diff" className="mt-1.5 overflow-hidden rounded-lg border border-text-1/10">
      <div className="flex items-center gap-1.5 bg-field px-2.5 py-1.5 text-[11.5px]">
        <FilePen aria-hidden="true" className="size-3.5 text-text-3" />
        <span className="truncate text-text-1">{file ? base(file) : "Edit"}</span>
        <span className="text-added">+{added}</span>
        <span className="text-failed">-{removed}</span>
      </div>
      <div className="bg-tab font-mono text-[11px] leading-[1.55]">
        {diff.slice(0, DIFF_LINES).map((line, index) =>
          line.kind === "gap" ? (
            <div key={index} className="border-y border-text-1/6 bg-field/60 px-2 text-text-3">
              {line.text || "⋯"}
            </div>
          ) : (
            <div
              key={index}
              className={cn(
                "flex",
                line.kind === "add" && "bg-added/14",
                line.kind === "del" && "bg-failed/14",
              )}
            >
              <span className="w-8 shrink-0 pr-1.5 text-right text-text-3 select-none">
                {line.line ?? ""}
              </span>
              <span
                className={cn(
                  "w-3 shrink-0 select-none",
                  line.kind === "add" && "text-added",
                  line.kind === "del" && "text-failed",
                )}
              >
                {line.kind === "add" ? "+" : line.kind === "del" ? "-" : " "}
              </span>
              <span className="pr-2 break-all whitespace-pre-wrap text-text-1">{line.text}</span>
            </div>
          ),
        )}
        <More count={diff.length - DIFF_LINES} />
      </div>
    </div>
  );
}

function StatusIcon({ tool }: { tool: Tool }) {
  if (tool.pending) {
    return <CircleDashed aria-label="Working" className="size-3 text-amber" />;
  }
  if (tool.error) return <span aria-label="Failed" className="size-1.5 rounded-full bg-failed" />;
  if (tool.diff) return <FilePen aria-hidden="true" className="size-3 text-text-3" />;
  return <Wrench aria-hidden="true" className="size-3 text-text-3" />;
}

function ToolRow({ tool }: { tool: Tool }) {
  const hasBody = Boolean(tool.detail || tool.output || tool.diff);
  const label = tool.pending ? "working" : tool.error ? "failed" : null;
  const header = (
    <span className="flex min-w-0 items-center gap-2">
      <span className="flex size-3.5 shrink-0 items-center justify-center">
        <StatusIcon tool={tool} />
      </span>
      <span className={cn("min-w-0 flex-1 truncate", tool.error ? "text-text-1" : "text-text-2")}>
        {tool.title}
      </span>
      {label && (
        <span className={cn("shrink-0 text-[11px]", tool.error ? "text-failed" : "text-text-3")}>
          {label}
        </span>
      )}
    </span>
  );
  if (!hasBody) return <div className="py-0.5 text-[12.5px]">{header}</div>;
  return (
    <details data-slot="tool" className="group/tool py-0.5 text-[12.5px]">
      <summary className="list-none rounded-md hover:bg-row-hover [&::-webkit-details-marker]:hidden">
        {header}
      </summary>
      <div className="mt-1 ml-5.5 flex flex-col gap-1.5">
        {tool.detail && tool.detail !== tool.title && (
          <pre className="m-0 rounded-md bg-field px-2 py-1.5 font-mono text-[11px] break-all whitespace-pre-wrap text-text-2">
            {headLines(tool.detail, OUTPUT_LINES).shown}
          </pre>
        )}
        {tool.diff ? (
          <DiffCard file={tool.file} diff={tool.diff} />
        ) : (
          tool.output && <Output text={tool.output} error={tool.error} />
        )}
      </div>
    </details>
  );
}

function Output({ text, error }: { text: string; error: boolean }) {
  const { shown, more } = headLines(text, OUTPUT_LINES);
  return (
    <div className="rounded-md bg-tab">
      <pre
        className={cn(
          "m-0 px-2 py-1.5 font-mono text-[11px] break-all whitespace-pre-wrap",
          error ? "text-failed" : "text-text-3",
        )}
      >
        {shown}
      </pre>
      <More count={more} />
    </div>
  );
}

function ThinkingRow({ text }: { text: string }) {
  return (
    <details data-slot="thinking" className="py-0.5 text-[12.5px]">
      <summary className="flex list-none items-center gap-2 rounded-md text-text-3 hover:bg-row-hover [&::-webkit-details-marker]:hidden">
        <Brain aria-hidden="true" className="size-3.5" />
        Thought
      </summary>
      <p className="m-0 mt-1 ml-5.5 text-[12px] whitespace-pre-wrap text-text-3 italic">{text}</p>
    </details>
  );
}

function summary(steps: ChatStep[]): string {
  const tools = steps.filter((step) => step.kind === "tool");
  const edits = tools.filter((tool) => tool.diff).length;
  const parts = [];
  if (tools.length - edits > 0)
    parts.push(`${tools.length - edits} ${tools.length - edits === 1 ? "step" : "steps"}`);
  if (edits > 0) parts.push(`${edits} ${edits === 1 ? "edit" : "edits"}`);
  return parts.join(" · ");
}

function Work({ entry, live }: { entry: Extract<ChatEntry, { kind: "work" }>; live: boolean }) {
  const working = entry.steps.some((step) => step.kind === "tool" && step.pending);
  const failed = entry.steps.some((step) => step.kind === "tool" && step.error);
  const lead =
    working && live ? "Working" : entry.ms ? `Worked for ${duration(entry.ms)}` : "Worked";
  return (
    <details data-slot="work" open={live || undefined} className="group/work">
      <summary className="flex w-fit list-none items-center gap-1 text-[12.5px] text-text-3 hover:text-text-2 [&::-webkit-details-marker]:hidden">
        {working && live ? (
          <CircleDashed aria-hidden="true" className="size-3 text-amber" />
        ) : failed ? (
          <span aria-hidden="true" className="mr-0.5 size-1.5 rounded-full bg-failed" />
        ) : (
          <Check aria-hidden="true" className="size-3" />
        )}
        <span>{lead}</span>
        <span className="text-text-3/80">· {summary(entry.steps)}</span>
        <ChevronRight aria-hidden="true" className="size-3 group-open/work:hidden" />
        <ChevronDown aria-hidden="true" className="hidden size-3 group-open/work:block" />
      </summary>
      <div className="mt-1 flex flex-col border-l border-text-1/8 pl-2.5">
        {entry.steps.map((step, index) =>
          step.kind === "tool" ? (
            <ToolRow key={index} tool={step} />
          ) : (
            <ThinkingRow key={index} text={step.text} />
          ),
        )}
      </div>
    </details>
  );
}

export function RichChat({
  entries,
  onLink,
}: {
  entries: ChatEntry[];
  onLink: (url: string) => void;
}) {
  const keys = entryKeys(entries);
  const lastWork = entries.findLastIndex((entry) => entry.kind === "work");
  const live = lastWork === entries.length - 1;
  return (
    <>
      {entries.map((entry, index) => {
        const key = keys[index] ?? String(index);
        if (entry.kind === "work") {
          return <Work key={key} entry={entry} live={live && index === lastWork} />;
        }
        if (entry.kind === "user") {
          return (
            <div key={key} data-turn="user" className="flex justify-end">
              <div
                data-slot="bubble"
                className="max-w-[300px] rounded-[12px_12px_4px_12px] bg-you px-3 py-2 text-[13px]"
              >
                <ChatMarkdown text={entry.text} onLink={onLink} />
              </div>
            </div>
          );
        }
        return (
          <div key={key} data-turn="agent" className="text-[13px]">
            <ChatMarkdown text={entry.text} onLink={onLink} />
          </div>
        );
      })}
    </>
  );
}
