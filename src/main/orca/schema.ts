import { z } from "zod";

const text = z.string().nullable().optional();
const count = z.number().nullable().optional();

const metadataText = z.string().nullable().catch(null).optional();

const AgentSchema = z.looseObject({
  paneKey: metadataText,
  address: text,
  orcaSessionId: text,
  state: text,
  agentType: text,
  prompt: text,
  taskTitle: text,
  displayName: text,
  conversationName: text,
  lastAssistantMessage: text,
  agentWait: z.unknown().optional(),
  toolName: text,
  interrupted: z.boolean().nullable().optional(),
  stateStartedAt: count,
  updatedAt: count,
  mainAgent: z
    .looseObject({
      outcome: metadataText,
      stateStartedAt: count.catch(null),
      failure: z
        .looseObject({ error: metadataText, message: metadataText })
        .nullable()
        .catch(null)
        .optional(),
    })
    .nullable()
    .catch(null)
    .optional(),
  activity: z
    .looseObject({ title: metadataText, status: metadataText })
    .nullable()
    .catch(null)
    .optional(),
  programStatus: z
    .looseObject({ state: metadataText, observedAt: count.catch(null), message: metadataText })
    .nullable()
    .catch(null)
    .optional(),
});

const WorktreeSchema = z.looseObject({
  worktreeId: metadataText,
  hostId: metadataText,
  repo: text,
  displayName: text,
  branch: text,
  path: text,
  agents: z.array(AgentSchema).default([]),
});

export const PsResultSchema = z.looseObject({
  worktrees: z.array(WorktreeSchema),
});

export const StatusResultSchema = z.looseObject({
  app: z.looseObject({ running: z.boolean().nullable().optional() }).nullable().optional(),
  runtime: z.looseObject({ reachable: z.boolean().nullable().optional() }).nullable().optional(),
});

const ListedAgentSchema = z.looseObject({
  orcaSessionId: text,
  kind: text,
  agent: text,
  state: text,
  repo: text,
  workspace: text,
  title: text,
  lastAssistantMessage: text,
  updatedAt: count,
});

export const AgentListResultSchema = z.looseObject({
  agents: z.array(ListedAgentSchema).default([]),
});

export const AgentReadResultSchema = z.looseObject({
  orcaSessionId: text,
  limited: z.boolean().nullable().optional(),
  state: text,
  entries: z
    .array(
      z.looseObject({
        kind: text,
        role: text,
        text,
        tools: z
          .array(z.looseObject({ name: text }))
          .nullable()
          .optional(),
      }),
    )
    .default([]),
});

export const AgentShowResultSchema = z.looseObject({
  places: z.array(z.looseObject({ agent: text, worktreeId: text, kind: text })).default([]),
});

export const SendResultSchema = z.looseObject({
  accepted: z.boolean().nullable().optional(),
  stages: z.array(z.string()).nullable().optional(),
  requestId: text,
});

export const TerminalReadResultSchema = z.looseObject({
  terminal: z.looseObject({
    handle: text,
    status: text,
    tail: z.array(z.string()).default([]),
    source: text,
  }),
});

export const TerminalListResultSchema = z.object({
  terminals: z.array(
    z.object({
      handle: text,
      executionHostId: text,
      worktreeId: text,
      tabId: text,
      leafId: text,
      connected: z.boolean().nullish(),
      orphaned: z.boolean().nullish(),
    }),
  ),
});

export const MenuSendResultSchema = z.looseObject({
  send: SendResultSchema.nullable().optional(),
  accepted: z.boolean().nullable().optional(),
});

export const RenameResultSchema = z.looseObject({
  rename: z.looseObject({ handle: text, title: text }),
});

export const EnvelopeSchema = z.looseObject({
  ok: z.boolean(),
  result: z.unknown().optional(),
  error: z
    .looseObject({ code: z.string().optional(), message: z.string().optional() })
    .nullable()
    .optional(),
});

export const RESULT_SCHEMAS = {
  status: StatusResultSchema,
  ps: PsResultSchema,
  agents: AgentListResultSchema,
  claudeAccounts: z.object({
    accounts: z.array(z.unknown()),
    activeAccountId: z.string().nullable(),
  }),
} as const;

export type PsResult = z.infer<typeof PsResultSchema>;
export type StatusResult = z.infer<typeof StatusResultSchema>;
export type AgentListResult = z.infer<typeof AgentListResultSchema>;
export type AgentReadResult = z.infer<typeof AgentReadResultSchema>;
export type AgentShowResult = z.infer<typeof AgentShowResultSchema>;
export type TerminalReadResult = z.infer<typeof TerminalReadResultSchema>;
export type TerminalListResult = z.infer<typeof TerminalListResultSchema>;
export type OrcaResultFor<K extends keyof typeof RESULT_SCHEMAS> = z.infer<
  (typeof RESULT_SCHEMAS)[K]
>;
