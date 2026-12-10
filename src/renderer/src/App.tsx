import { QueryClientProvider, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import { useSubscription } from "@trpc/tanstack-react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AgentRow, CloseResult, OpenResult } from "../../shared/agents";
import type { Appearance, Palette } from "../../shared/theme";
import { Overlay } from "@/components/Overlay";
import { useAgentsView } from "@/hooks/useAgentsView";
import { useConversation } from "@/hooks/useConversation";
import { useLayout } from "@/hooks/useLayout";
import { useMenu } from "@/hooks/useMenu";
import { useNudge } from "@/hooks/useNudge";
import { useTheme } from "@/hooks/useTheme";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { useVisibility } from "@/hooks/useVisibility";
import { createReplyStore } from "@/lib/replies";
import { createClient, createQueryClient, TRPCProvider, useTRPC } from "@/lib/trpc";

function Connected() {
  const trpc = useTRPC();
  const [draft, setDraft] = useState<Palette | null>(null);
  const theme = useTheme(draft);
  const view = useAgentsView();
  const visibility = useVisibility();
  const layout = useLayout();
  const interactive = useMutation(
    trpc.overlay.setInteractive.mutationOptions({
      onError: (error) => {
        console.error("overlay interactive failed", error);
      },
    }),
  );
  const relocatedMutation = useMutation(
    trpc.overlay.relocated.mutationOptions({
      onError: (error) => {
        console.error("overlay relocated failed", error);
      },
    }),
  );
  const expanded = useMutation(
    trpc.overlay.setExpanded.mutationOptions({
      onError: (error) => {
        console.error("overlay expanded failed", error);
      },
    }),
  );
  const keyboard = useMutation(
    trpc.overlay.keyboard.mutationOptions({
      onError: (error) => {
        console.error("overlay keyboard failed", error);
      },
    }),
  );
  const { mutate: mutateKeyboard } = keyboard;
  const setKeyboard = useCallback((take: boolean) => mutateKeyboard({ take }), [mutateKeyboard]);
  const reply = useMutation(trpc.agents.reply.mutationOptions());
  const replyRef = useRef(reply.mutateAsync);
  replyRef.current = reply.mutateAsync;
  const [replies] = useState(() => createReplyStore((input) => replyRef.current(input)));
  const rename = useMutation(trpc.agents.rename.mutationOptions());
  const { mutateAsync: renameAsync } = rename;
  const onRename = useCallback(
    (key: string, title: string) => renameAsync({ key, title }),
    [renameAsync],
  );
  const settled = useMutation(
    trpc.overlay.settled.mutationOptions({
      onError: (error) => {
        console.error("overlay settled failed", error);
      },
    }),
  );
  const { mutate: mutateSettled } = settled;
  const queryClient = useQueryClient();
  const displays = useQuery(trpc.displays.list.queryOptions());
  const placement = useQuery(trpc.settings.placement.queryOptions());
  const setPlacement = useMutation(
    trpc.settings.setPlacement.mutationOptions({
      onError: (error) => console.error("placement change failed", error),
      onSuccess: () =>
        Promise.all([
          queryClient.invalidateQueries({ queryKey: trpc.displays.list.queryKey() }),
          queryClient.invalidateQueries({ queryKey: trpc.settings.placement.queryKey() }),
        ]),
    }),
  );
  const menuAnswers = useQuery(trpc.settings.menuAnswers.queryOptions());
  const setMenuAnswers = useMutation(
    trpc.settings.setMenuAnswers.mutationOptions({
      onError: (error) => console.error("menu answers change failed", error),
      onSuccess: () =>
        Promise.all([
          queryClient.invalidateQueries({ queryKey: trpc.settings.menuAnswers.queryKey() }),
          queryClient.invalidateQueries({ queryKey: trpc.agents.menu.pathKey() }),
        ]),
    }),
  );
  const openAgent = useMutation(trpc.agents.open.mutationOptions());
  const { mutateAsync: openTerminal } = openAgent;
  const onOpen = useCallback(
    async (terminal: string): Promise<OpenResult> => {
      try {
        return await openTerminal({ terminal });
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : "Unknown error" };
      }
    },
    [openTerminal],
  );
  const closeAgent = useMutation(trpc.agents.close.mutationOptions());
  const { mutateAsync: closeTerminal } = closeAgent;
  const onClose = useCallback(
    async (key: string): Promise<CloseResult> => {
      try {
        return await closeTerminal({ key });
      } catch (error) {
        console.error("close agent failed", key, error);
        return { ok: false, message: error instanceof Error ? error.message : "Unknown error" };
      }
    },
    [closeTerminal],
  );
  const [chatSession, setChatSession] = useState<string | null>(null);
  const conversation = useConversation(chatSession);
  const chatAgent =
    view.status === "ready" && chatSession !== null
      ? (view.agents.find((agent) => agent.sessionId === chatSession) ?? null)
      : null;
  const menu = useMenu(chatAgent, menuAnswers.data === true);
  const openLink = useMutation(
    trpc.links.open.mutationOptions({
      onSuccess: (result) => {
        if (!result.ok) console.error("link not opened", result.message);
      },
      onError: (error) => {
        console.error("link open failed", error);
      },
    }),
  );
  const { mutate: mutateOpenLink } = openLink;
  const onLink = useCallback((url: string) => mutateOpenLink({ url }), [mutateOpenLink]);
  const nudge = useNudge(view);
  const markSeen = useMutation(
    trpc.agents.markSeen.mutationOptions({
      onError: (error) => {
        console.error("mark seen failed", error);
      },
    }),
  );
  const { mutate: mutateSeen } = markSeen;
  const onSeen = useCallback(
    (agent: AgentRow) => mutateSeen({ key: agent.key, updatedAt: agent.updatedAt }),
    [mutateSeen],
  );
  const [settingsRequest, setSettingsRequest] = useState(0);
  useSubscription(
    trpc.overlay.commands.subscriptionOptions(undefined, {
      onData: (command) => {
        if (command === "open-settings") setSettingsRequest((count) => count + 1);
      },
      onError: (error) => {
        console.error("commands subscription", error);
      },
    }),
  );
  const refreshPlacement = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: trpc.displays.list.queryKey() });
    void queryClient.invalidateQueries({ queryKey: trpc.settings.placement.queryKey() });
  }, [queryClient, trpc]);
  useEffect(() => {
    refreshPlacement();
  }, [layout, refreshPlacement]);
  const { mutate: mutateInteractive } = interactive;
  const { mutate: mutateRelocated } = relocatedMutation;
  const { mutate: mutateExpanded } = expanded;
  const setInteractive = useCallback(
    (next: boolean) => mutateInteractive({ interactive: next }),
    [mutateInteractive],
  );
  const [relocate, setRelocate] = useState(0);
  useSubscription(
    trpc.overlay.onRelocate.subscriptionOptions(undefined, {
      onData: (seq) => setRelocate(seq),
      onError: (error) => {
        console.error("relocate subscription", error);
      },
    }),
  );
  const onRelocated = useCallback((seq: number) => mutateRelocated({ seq }), [mutateRelocated]);
  const setExpanded = useCallback(
    (next: boolean) => mutateExpanded({ expanded: next }),
    [mutateExpanded],
  );
  const onSettled = useCallback((seq: number) => mutateSettled({ seq }), [mutateSettled]);
  const setAppearance = useMutation(
    trpc.appearance.set.mutationOptions({
      onError: (error) => console.error("appearance change failed", error),
    }),
  );
  const { mutateAsync: mutateAppearance } = setAppearance;
  const onAppearanceChange = useCallback(
    (next: Appearance) => mutateAppearance(next),
    [mutateAppearance],
  );
  const savedAppearance = theme?.appearance;
  useEffect(() => {
    setDraft(null);
  }, [savedAppearance]);
  if (!theme) return null;
  return (
    <Overlay
      view={view}
      layout={layout}
      displays={displays.data ?? []}
      placement={placement.data}
      settingsRequest={settingsRequest}
      onSettingsOpened={refreshPlacement}
      onPlacementChange={(next) => setPlacement.mutate(next)}
      onOpen={onOpen}
      onClose={onClose}
      conversation={conversation}
      onChatOpen={setChatSession}
      onLink={onLink}
      setExpanded={setExpanded}
      visibility={visibility}
      onSettled={onSettled}
      relocate={relocate}
      onRelocated={onRelocated}
      setInteractive={setInteractive}
      nudge={nudge.agent && nudge.id ? { agent: nudge.agent, id: nudge.id } : null}
      onDismissNudge={nudge.dismiss}
      onSeen={onSeen}
      replies={replies}
      setKeyboard={setKeyboard}
      menu={menu}
      menuAnswers={menuAnswers.data}
      onMenuAnswersChange={(on) => setMenuAnswers.mutate({ on })}
      onRename={onRename}
      appearance={theme.appearance}
      system={theme.system}
      onAppearanceChange={onAppearanceChange}
      onDraft={setDraft}
    />
  );
}

export function App() {
  const [queryClient] = useState(createQueryClient);
  const [trpcClient] = useState(createClient);
  const reduce = usePrefersReducedMotion();
  return (
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        <MotionConfig reducedMotion={reduce ? "always" : "never"}>
          <Connected />
        </MotionConfig>
      </TRPCProvider>
    </QueryClientProvider>
  );
}
