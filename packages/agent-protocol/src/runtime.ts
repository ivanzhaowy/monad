import { z } from 'zod';

export const agentRuntimeFailureSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  retryable: z.boolean()
});
export type AgentRuntimeFailure = z.infer<typeof agentRuntimeFailureSchema>;

export const agentSessionLifecycleSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('starting') }),
  z.object({ state: z.literal('active') }),
  z.object({
    state: z.literal('terminal'),
    termination: z.object({
      kind: z.enum(['exited', 'stopped', 'failed']),
      at: z.string(),
      exitCode: z.number().int().nullable().optional(),
      signal: z.string().min(1).optional(),
      error: agentRuntimeFailureSchema.optional()
    })
  })
]);
export type AgentSessionLifecycle = z.infer<typeof agentSessionLifecycleSchema>;

export const agentExecutionActivitySchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('idle'), pid: z.null(), queuedTurnCount: z.literal(0) }),
  z.object({
    state: z.literal('starting'),
    pid: z.number().int().positive().nullable(),
    queuedTurnCount: z.number().int().nonnegative()
  }),
  z.object({
    state: z.literal('running'),
    pid: z.number().int().positive(),
    queuedTurnCount: z.number().int().nonnegative()
  }),
  z.object({
    state: z.literal('suspended'),
    pid: z.null(),
    suspendedAt: z.string(),
    queuedTurnCount: z.number().int().nonnegative()
  })
]);
export type AgentExecutionActivity = z.infer<typeof agentExecutionActivitySchema>;

export const agentConnectionConditionSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('inactive') }),
  z.object({ state: z.literal('connecting') }),
  z.object({ state: z.literal('connected') }),
  z.object({
    state: z.literal('reconnecting'),
    attempt: z.number().int().positive(),
    nextAttemptAt: z.string().optional()
  })
]);
export type AgentConnectionCondition = z.infer<typeof agentConnectionConditionSchema>;

export const agentRuntimeCapabilitiesSchema = z.object({
  input: z.boolean(),
  steer: z.boolean(),
  interrupt: z.boolean(),
  approvalResolution: z.boolean(),
  providerSessionContinuation: z.boolean(),
  runtimeRestoration: z.boolean(),
  sessionReopen: z.boolean()
});
export type AgentRuntimeCapabilities = z.infer<typeof agentRuntimeCapabilitiesSchema>;

export const AGENT_TURN_ATTACHMENTS_MAX = 10;

export const agentTurnAttachmentSchema = z.object({
  id: z.string().min(1),
  path: z.string().min(1),
  name: z.string().min(1),
  mime: z.string().min(1),
  bytes: z.number().int().nonnegative()
});
export type AgentTurnAttachment = z.infer<typeof agentTurnAttachmentSchema>;

export const agentTurnInputSchema = z.object({
  text: z.string(),
  attachments: z.array(agentTurnAttachmentSchema).max(AGENT_TURN_ATTACHMENTS_MAX)
});
export type AgentTurnInput = z.infer<typeof agentTurnInputSchema>;

export const agentApprovalScopeSchema = z.enum(['once', 'session', 'agent', 'global']);
export type AgentApprovalScope = z.infer<typeof agentApprovalScopeSchema>;

export const agentApprovalResolutionSchema = z.object({
  requestId: z.string().min(1),
  allow: z.boolean(),
  scope: agentApprovalScopeSchema.optional(),
  reason: z.string().optional()
});
export type AgentApprovalResolution = z.infer<typeof agentApprovalResolutionSchema>;
