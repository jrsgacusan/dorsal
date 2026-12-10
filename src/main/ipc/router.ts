import { on } from "node:events";
import { initTRPC } from "@trpc/server";
import { z } from "zod";
import type { EventEmitter } from "node:events";
import type {
  AgentsView,
  ChatView,
  CloseResult,
  GroupChange,
  MenuPickResult,
  MenuView,
  OpenResult,
  RenameResult,
  ReplyResult,
} from "../../shared/agents";
import { ANCHORS } from "../../shared/layout";
import type { Appearance, AppearanceState } from "../../shared/theme";
import { appearanceSchema } from "../settings";
import type { DisplayOption, Layout, Placement } from "../../shared/layout";
import type { Poller } from "../agents/poller";
import { parseMenu } from "../orca";
import type { OrcaRunner } from "../orca";
import type { VisibilityState } from "../../shared/visibility";

export type RouterDeps = {
  poller: Pick<Poller, "current" | "events" | "refresh">;
  seen: { mark(key: string, updatedAt: number | null, keep: readonly string[]): void };
  renames: { set(key: string, title: string, keep: readonly string[]): void };
  overlay: {
    setInteractive(interactive: boolean): void;
    relocated(seq: number): void;
    setExpanded(expanded: boolean): void;
    takeKeyboard(): void;
    releaseKeyboard(): void;
    layout(): Layout;
    events: EventEmitter;
  };
  visibility: {
    state(): VisibilityState;
    settled(seq: number): void;
    events: EventEmitter;
  };
  commands: EventEmitter;
  orca: Pick<
    OrcaRunner,
    | "openTerminal"
    | "renameTerminal"
    | "closeTerminal"
    | "sendReply"
    | "readScreen"
    | "sendKey"
    | "sendEnter"
  >;
  menuSettings: { get(): boolean; set(value: boolean): void };
  wait: (ms: number) => Promise<void>;
  conversation: { watch(sessionId: string, signal: AbortSignal): AsyncGenerator<ChatView> };
  links: { open(url: string): Promise<void> };
  displays(): DisplayOption[];
  settings: { get(): Placement; set(next: Placement): void };
  appearance: { get(): AppearanceState; set(next: Appearance): void; events: EventEmitter };
};

const t = initTRPC.create();

const VIEW_STATUSES: readonly string[] = ["loading", "ready", "orca-not-running", "error"];

function isAgentsView(value: unknown): value is AgentsView {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    typeof value.status === "string" &&
    VIEW_STATUSES.includes(value.status)
  );
}

const conversationInput = z.object({ sessionId: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/) });

const linkInput = z.object({ url: z.string() });

const OPENABLE_PROTOCOLS: readonly string[] = ["http:", "https:", "mailto:"];

function isOpenableLink(url: string): boolean {
  try {
    return OPENABLE_PROTOCOLS.includes(new URL(url).protocol);
  } catch {
    return false;
  }
}

const openInput = z.object({ terminal: z.string().min(1) });

const MAX_TITLE = 200;

const renameInput = z.object({ key: z.string().min(1), title: z.string() });

const closeInput = z.object({ key: z.string().min(1) });

const MAX_REPLY = 8000;

const MENU_MESSAGE = "Answer this one in Orca";

const replyInput = z.object({
  key: z.string().min(1),
  text: z.string(),
});

const menuInput = z.object({ key: z.string().min(1), at: z.number().nullable() });

const pickInput = z.object({
  key: z.string().min(1),
  option: z.string().regex(/^[1-9]$/),
  signature: z.string(),
});

const menuAnswersInput = z.object({ on: z.boolean() });

const MENU_CHANGED = "This menu changed in Orca. Nothing was sent.";
const MENU_NO_KEY = "The menu didn't take the key. Check Orca";
const MENU_UNCONFIRMED =
  "The key was sent, but Dorsal couldn't confirm it. Check Orca before you retry";
const SETTLE_READS = 5;
const SETTLE_MS = 150;

function menuTerminal(view: AgentsView, key: string): string | null {
  if (view.status !== "ready") return null;
  const row = view.agents.find((agent) => agent.key === key);
  return row?.menu && row.state !== "rate-limited" && row.agent === "claude" ? row.terminal : null;
}

const keyboardInput = z.object({ take: z.boolean() });

const markSeenInput = z.object({ key: z.string().min(1), updatedAt: z.number().nullable() });

const expandedInput = z.object({ expanded: z.boolean() });

const interactiveInput = z.object({ interactive: z.boolean() });

const settledInput = z.object({ seq: z.number().int().nonnegative() });

function isVisibilityState(value: unknown): value is VisibilityState {
  return (
    typeof value === "object" &&
    value !== null &&
    "visible" in value &&
    typeof value.visible === "boolean" &&
    "seq" in value &&
    typeof value.seq === "number"
  );
}

const placementInput = z.object({
  anchor: z.enum(ANCHORS),
  displayId: z.number().int().nullable(),
});

function isGroupChanges(value: unknown): value is GroupChange[] {
  return Array.isArray(value);
}

function isLayout(value: unknown): value is Layout {
  return typeof value === "object" && value !== null && "shape" in value && "anchor" in value;
}

function isAppearanceState(value: unknown): value is AppearanceState {
  return typeof value === "object" && value !== null && "appearance" in value && "system" in value;
}

function isCommand(value: unknown): value is "open-settings" {
  return value === "open-settings";
}

export function createAppRouter(deps: RouterDeps) {
  return t.router({
    agents: t.router({
      snapshot: t.procedure.query((): AgentsView => deps.poller.current()),
      open: t.procedure.input(openInput).mutation(async ({ input }): Promise<OpenResult> => {
        const view = deps.poller.current();
        if (view.status !== "ready") {
          return { ok: false, message: "Orca isn't ready yet. Try again in a moment" };
        }
        const matches = view.agents.filter(
          (agent) =>
            agent.terminal === input.terminal || (agent.openPane && agent.key === input.terminal),
        );
        const [known] = matches;
        const target = known?.terminal ?? known?.openPane;
        if (matches.length !== 1 || !known || !target)
          return { ok: false, message: "That agent is no longer in Orca" };
        const opened = await deps.orca.openTerminal(target);
        if (!opened.ok) return { ok: false, message: opened.message };
        try {
          deps.seen.mark(
            known.key,
            known.updatedAt,
            view.agents.map((agent) => agent.key),
          );
        } catch (error) {
          console.error("seen mark failed", known.key, error);
        }
        deps.poller.refresh();
        return { ok: true };
      }),
      rename: t.procedure.input(renameInput).mutation(async ({ input }): Promise<RenameResult> => {
        const title = input.title.trim();
        if (title.length > MAX_TITLE) {
          return {
            ok: false,
            message: `That name is too long (${MAX_TITLE} characters at most)`,
          };
        }
        const view = deps.poller.current();
        if (view.status === "orca-not-running") {
          return { ok: false, message: "Orca isn't running" };
        }
        if (view.status !== "ready") {
          return { ok: false, message: "Orca isn't ready yet. Try again in a moment" };
        }
        const known = view.agents.find((agent) => agent.key === input.key);
        if (!known) return { ok: false, message: "That agent is no longer in Orca" };
        if (!known.terminal) return { ok: false, message: "That agent has no terminal yet" };
        const renamed = await deps.orca.renameTerminal(known.terminal, title);
        if (!renamed.ok) return { ok: false, message: renamed.message };
        try {
          deps.renames.set(
            known.key,
            title,
            view.agents.map((agent) => agent.key),
          );
        } catch (error) {
          console.error("rename store failed", known.key, error);
          deps.poller.refresh();
          return { ok: false, message: "Renamed in Orca, but Dorsal couldn't save the name" };
        }
        deps.poller.refresh();
        return { ok: true };
      }),
      close: t.procedure.input(closeInput).mutation(async ({ input }): Promise<CloseResult> => {
        const view = deps.poller.current();
        if (view.status !== "ready") {
          return { ok: false, message: "Orca isn't ready yet. Try again in a moment" };
        }
        const known = view.agents.find((agent) => agent.key === input.key);
        if (!known) return { ok: false, message: "That agent is no longer in Orca" };
        if (!known.terminal) return { ok: false, message: "That agent has no terminal yet" };
        const closed = await deps.orca.closeTerminal(known.terminal);
        deps.poller.refresh();
        if (!closed.ok) return { ok: false, message: closed.message };
        return { ok: true };
      }),
      reply: t.procedure.input(replyInput).mutation(async ({ input }): Promise<ReplyResult> => {
        if (input.text.trim() === "") {
          return { ok: false, reason: "failed", message: "There's nothing to send" };
        }
        if (input.text.length > MAX_REPLY) {
          return {
            ok: false,
            reason: "failed",
            message: `That reply is too long (${MAX_REPLY} characters at most)`,
          };
        }
        const view = deps.poller.current();
        if (view.status !== "ready") {
          return {
            ok: false,
            reason: "failed",
            message: "Orca isn't ready yet. Try again in a moment",
          };
        }
        const known = view.agents.find((agent) => agent.key === input.key);
        if (!known) {
          return { ok: false, reason: "failed", message: "That agent is no longer in Orca" };
        }
        if (known.state === "rate-limited") {
          return {
            ok: false,
            reason: "failed",
            message: "This agent is rate limited. Try again after the limit resets",
          };
        }
        if (known.menu) {
          return { ok: false, reason: "menu", message: MENU_MESSAGE };
        }
        if (!known.terminal) {
          return { ok: false, reason: "failed", message: "That agent has no terminal yet" };
        }
        const sent = await deps.orca.sendReply(known.terminal, input.text);
        deps.poller.refresh();
        if (sent.ok) return { ok: true };
        if (sent.kind === "prompt-blocked") {
          return { ok: false, reason: "menu", message: MENU_MESSAGE };
        }
        return { ok: false, reason: "failed", message: sent.message };
      }),
      menu: t.procedure.input(menuInput).query(async ({ input }): Promise<MenuView> => {
        if (!deps.menuSettings.get()) return { status: "off" };
        const terminal = menuTerminal(deps.poller.current(), input.key);
        if (!terminal) return { status: "none" };
        const screen = await deps.orca.readScreen(terminal);
        if (!screen.ok) return { status: "error", message: screen.message };
        const parsed = parseMenu(screen.result);
        if (!parsed) return { status: "none" };
        return {
          status: "ready",
          menu: { question: parsed.question, options: parsed.options, signature: parsed.signature },
        };
      }),
      pickMenu: t.procedure
        .input(pickInput)
        .mutation(async ({ input }): Promise<MenuPickResult> => {
          const changed: MenuPickResult = { ok: false, reason: "changed", message: MENU_CHANGED };
          if (!deps.menuSettings.get()) {
            return { ok: false, reason: "off", message: "Menu answers are off" };
          }
          const currentTerminal = () => menuTerminal(deps.poller.current(), input.key);
          const terminal = currentTerminal();
          if (!terminal) return changed;
          const before = await deps.orca.readScreen(terminal);
          if (!before.ok) return { ok: false, reason: "failed", message: before.message };
          const menu = parseMenu(before.result);
          if (
            !menu ||
            menu.signature !== input.signature ||
            !menu.options.some((option) => option.key === input.option) ||
            currentTerminal() !== terminal
          ) {
            return changed;
          }
          try {
            const keyed = await deps.orca.sendKey(terminal, input.option);
            if (!keyed.ok) return { ok: false, reason: "failed", message: keyed.message };
            const unconfirmed: MenuPickResult = {
              ok: false,
              reason: "failed",
              message: MENU_UNCONFIRMED,
            };
            let latest = menu.cursor;
            for (let attempt = 0; attempt < SETTLE_READS; attempt += 1) {
              await deps.wait(SETTLE_MS);
              const after = await deps.orca.readScreen(terminal);
              if (!after.ok) return unconfirmed;
              const next = parseMenu(after.result);
              if (!next || next.signature !== menu.signature) return { ok: true };
              latest = next.cursor;
              if (latest !== menu.cursor) break;
            }
            if (menu.cursor === input.option || latest !== input.option) {
              return { ok: false, reason: "changed", message: MENU_NO_KEY };
            }
            if (currentTerminal() !== terminal) return unconfirmed;
            const entered = await deps.orca.sendEnter(terminal);
            if (!entered.ok) return unconfirmed;
            return { ok: true };
          } finally {
            deps.poller.refresh();
          }
        }),
      markSeen: t.procedure.input(markSeenInput).mutation(({ input }): void => {
        const view = deps.poller.current();
        if (view.status !== "ready") return;
        try {
          deps.seen.mark(
            input.key,
            input.updatedAt,
            view.agents.map((agent) => agent.key),
          );
        } catch (error) {
          console.error("seen mark failed", input.key, error);
        }
        deps.poller.refresh();
      }),
      onGroupChange: t.procedure.subscription(async function* ({ signal }) {
        const changes = on(deps.poller.events, "groups", { signal });
        try {
          for await (const [groups] of changes) {
            if (isGroupChanges(groups)) yield groups;
          }
        } catch (error) {
          if (!signal?.aborted) throw error;
        }
      }),
      conversation: t.procedure.input(conversationInput).subscription(async function* ({
        input,
        signal,
      }): AsyncGenerator<ChatView> {
        const view = deps.poller.current();
        if (
          view.status === "ready" &&
          !view.agents.some((agent) => agent.sessionId === input.sessionId)
        ) {
          yield { status: "error", message: "That agent is no longer in Orca" };
          return;
        }
        if (!signal) throw new Error("conversation subscription needs an abort signal");
        try {
          yield* deps.conversation.watch(input.sessionId, signal);
        } catch (error) {
          if (!signal.aborted) {
            console.error("conversation subscription", input.sessionId, error);
            throw error;
          }
        }
      }),
      onChange: t.procedure.subscription(async function* ({ signal }) {
        const changes = on(deps.poller.events, "change", { signal });
        try {
          yield deps.poller.current();
          for await (const [view] of changes) {
            if (isAgentsView(view)) yield view;
          }
        } catch (error) {
          if (!signal?.aborted) throw error;
        }
      }),
    }),
    overlay: t.router({
      setInteractive: t.procedure.input(interactiveInput).mutation(({ input }) => {
        deps.overlay.setInteractive(input.interactive);
      }),
      keyboard: t.procedure.input(keyboardInput).mutation(({ input }) => {
        if (input.take) deps.overlay.takeKeyboard();
        else deps.overlay.releaseKeyboard();
      }),
      relocated: t.procedure.input(settledInput).mutation(({ input }) => {
        deps.overlay.relocated(input.seq);
      }),
      onRelocate: t.procedure.subscription(async function* ({ signal }) {
        const moves = on(deps.overlay.events, "relocate", { signal });
        try {
          for await (const [seq] of moves) {
            if (typeof seq === "number") yield seq;
          }
        } catch (error) {
          if (!signal?.aborted) throw error;
        }
      }),
      setExpanded: t.procedure.input(expandedInput).mutation(({ input }) => {
        deps.overlay.setExpanded(input.expanded);
      }),
      layout: t.procedure.subscription(async function* ({ signal }) {
        const changes = on(deps.overlay.events, "layout", { signal });
        try {
          yield deps.overlay.layout();
          for await (const [layout] of changes) {
            if (isLayout(layout)) yield layout;
          }
        } catch (error) {
          if (!signal?.aborted) throw error;
        }
      }),
      onVisibility: t.procedure.subscription(async function* ({ signal }) {
        const changes = on(deps.visibility.events, "change", { signal });
        try {
          yield deps.visibility.state();
          for await (const [state] of changes) {
            if (isVisibilityState(state)) yield state;
          }
        } catch (error) {
          if (!signal?.aborted) throw error;
        }
      }),
      settled: t.procedure.input(settledInput).mutation(({ input }) => {
        deps.visibility.settled(input.seq);
      }),
      commands: t.procedure.subscription(async function* ({ signal }) {
        const commands = on(deps.commands, "command", { signal });
        try {
          for await (const [command] of commands) {
            if (isCommand(command)) yield command;
          }
        } catch (error) {
          if (!signal?.aborted) throw error;
        }
      }),
    }),
    appearance: t.router({
      get: t.procedure.query((): AppearanceState => deps.appearance.get()),
      set: t.procedure.input(appearanceSchema).mutation(({ input }) => {
        deps.appearance.set(input);
      }),
      onChange: t.procedure.subscription(async function* ({ signal }) {
        const changes = on(deps.appearance.events, "change", { signal });
        try {
          yield deps.appearance.get();
          for await (const [state] of changes) {
            if (isAppearanceState(state)) yield state;
          }
        } catch (error) {
          if (!signal?.aborted) throw error;
        }
      }),
    }),
    links: t.router({
      open: t.procedure.input(linkInput).mutation(async ({ input }): Promise<OpenResult> => {
        if (!isOpenableLink(input.url)) return { ok: false, message: "That link can't be opened" };
        try {
          await deps.links.open(input.url);
        } catch (error) {
          console.error("link open failed", input.url, error);
          return { ok: false, message: "Couldn't open that link" };
        }
        return { ok: true };
      }),
    }),
    displays: t.router({
      list: t.procedure.query((): DisplayOption[] => deps.displays()),
    }),
    settings: t.router({
      menuAnswers: t.procedure.query((): boolean => deps.menuSettings.get()),
      setMenuAnswers: t.procedure.input(menuAnswersInput).mutation(({ input }) => {
        deps.menuSettings.set(input.on);
      }),
      placement: t.procedure.query((): Placement => deps.settings.get()),
      setPlacement: t.procedure.input(placementInput).mutation(({ input }) => {
        const saved = deps.settings.get();
        const match = deps.displays().find((display) => display.id === input.displayId);
        const keptLabel = saved.displayId === input.displayId ? saved.displayLabel : null;
        deps.settings.set({
          anchor: input.anchor,
          displayId: input.displayId,
          displayLabel: input.displayId === null ? null : (match?.label ?? keptLabel),
        });
      }),
    }),
  });
}

export type AppRouter = ReturnType<typeof createAppRouter>;
