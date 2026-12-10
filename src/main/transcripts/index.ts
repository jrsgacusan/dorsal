import { open, readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ChatEntry, ChatSource } from "../../shared/agents";
import { decodeClaude } from "./claude";
import { decodeCodex } from "./codex";
import { group, lastAgentText } from "./group";
import type { RawItem } from "./raw";

const TAIL_BYTES = 4 * 1024 * 1024;
const HEAD_BYTES = 64 * 1024;
const CANDIDATES = 16;
const CODEX_DAYS = 7;

type TranscriptSource = Exclude<ChatSource, "orca">;

export type Rich = { source: TranscriptSource; entries: ChatEntry[] };

export type AgentPlace = { agent: string; cwd: string };

export type TranscriptDeps = {
  place(sessionId: string): Promise<AgentPlace | null>;
  home?: string;
};

const DECODERS: Record<TranscriptSource, (lines: string[]) => RawItem[]> = {
  claude: decodeClaude,
  codex: decodeCodex,
};

async function readSlice(path: string, from: "head" | "tail", bytes: number): Promise<string> {
  const handle = await open(path, "r");
  try {
    const { size } = await handle.stat();
    const length = Math.min(size, bytes);
    const position = from === "tail" ? size - length : 0;
    const buffer = Buffer.alloc(length);
    await handle.read(buffer, 0, length, position);
    const text = buffer.toString("utf8");
    if (from === "tail" && position > 0) return text.slice(text.indexOf("\n") + 1);
    return text;
  } finally {
    await handle.close();
  }
}

async function tailLines(path: string): Promise<string[]> {
  return (await readSlice(path, "tail", TAIL_BYTES)).split("\n").filter(Boolean);
}

async function newest(paths: string[]): Promise<string[]> {
  const stamped = await Promise.all(
    paths.map(async (path) => {
      try {
        return { path, at: (await stat(path)).mtimeMs };
      } catch {
        return { path, at: 0 };
      }
    }),
  );
  return stamped
    .sort((left, right) => right.at - left.at)
    .slice(0, CANDIDATES)
    .map((entry) => entry.path);
}

async function list(dir: string): Promise<string[]> {
  try {
    return (await readdir(dir)).map((name) => join(dir, name));
  } catch {
    return [];
  }
}

export function claudeSlug(cwd: string): string {
  return cwd.replace(/[^A-Za-z0-9]/g, "-");
}

async function claudeCandidates(home: string, cwd: string): Promise<string[]> {
  const roots = (await readdir(home).catch(() => [] as string[]))
    .filter((name) => /^\.claude(-[\w-]+)?$/.test(name))
    .map((name) => join(home, name, "projects"));
  const env = process.env.CLAUDE_CONFIG_DIR;
  if (env) roots.push(join(env, "projects"));
  const files = (
    await Promise.all([...new Set(roots)].map((root) => list(join(root, claudeSlug(cwd)))))
  )
    .flat()
    .filter((path) => path.endsWith(".jsonl"));
  return newest(files);
}

function dayDirs(root: string, now: Date): string[] {
  const dirs: string[] = [];
  for (let back = 0; back < CODEX_DAYS; back += 1) {
    const day = new Date(now.getTime() - back * 86_400_000);
    const parts = [
      String(day.getFullYear()),
      String(day.getMonth() + 1).padStart(2, "0"),
      String(day.getDate()).padStart(2, "0"),
    ];
    dirs.push(join(root, ...parts));
  }
  return dirs;
}

async function codexCandidates(home: string, cwd: string): Promise<string[]> {
  const roots = [join(process.env.CODEX_HOME ?? join(home, ".codex"), "sessions")];
  const files = (await Promise.all(roots.flatMap((root) => dayDirs(root, new Date()).map(list))))
    .flat()
    .filter((path) => path.endsWith(".jsonl"));
  const matching: string[] = [];
  for (const path of await newest(files)) {
    const head = await readSlice(path, "head", HEAD_BYTES).catch(() => "");
    const found = /"cwd"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(head);
    if (found?.[1] && JSON.parse(`"${found[1]}"`) === cwd) matching.push(path);
  }
  return matching;
}

function normal(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function sameText(left: string, right: string): boolean {
  const a = normal(left);
  const b = normal(right);
  if (!a || !b) return false;
  return a === b || a.slice(-160) === b.slice(-160) || a.slice(0, 160) === b.slice(0, 160);
}

export function sourceOf(agent: string): TranscriptSource | null {
  if (agent === "claude") return "claude";
  if (agent === "codex") return "codex";
  return null;
}

export function createTranscripts(deps: TranscriptDeps) {
  const home = deps.home ?? homedir();
  const matched = new Map<string, { source: TranscriptSource; path: string }>();

  async function locate(sessionId: string, wanted: string) {
    const place = await deps.place(sessionId);
    const source = place ? sourceOf(place.agent) : null;
    if (!place || !source) return null;
    const candidates =
      source === "claude"
        ? await claudeCandidates(home, place.cwd)
        : await codexCandidates(home, place.cwd);
    for (const path of candidates) {
      const items = DECODERS[source](await tailLines(path).catch(() => []));
      const last = lastAgentText(items);
      if (last && sameText(last, wanted)) return { source, path, items };
    }
    return null;
  }

  async function read(sessionId: string, lastAgentMessage: string | null): Promise<Rich | null> {
    const known = matched.get(sessionId);
    if (known) {
      const items = DECODERS[known.source](await tailLines(known.path).catch(() => []));
      if (items.length > 0) return { source: known.source, entries: group(items) };
    }
    if (!lastAgentMessage) return null;
    const found = await locate(sessionId, lastAgentMessage);
    if (!found) return null;
    matched.set(sessionId, { source: found.source, path: found.path });
    return { source: found.source, entries: group(found.items) };
  }

  return { read };
}

export type Transcripts = ReturnType<typeof createTranscripts>;
