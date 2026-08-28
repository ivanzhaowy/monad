import { z } from 'zod';

const requestIdSchema = z.union([z.string().min(1), z.number()]);
const payloadBase = z.object({}).catchall(z.unknown());

export const agentOutputEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('session_usage_updated'), payload: payloadBase }),
  z.object({
    type: z.literal('session_ref'),
    payload: payloadBase.extend({ providerSessionRef: z.string().min(1) })
  }),
  z.object({
    type: z.literal('agent_message'),
    payload: payloadBase.extend({ text: z.string(), final: z.boolean().optional() })
  }),
  z.object({
    type: z.literal('tool_call'),
    payload: payloadBase.extend({
      callId: requestIdSchema.optional(),
      tool: z.string().min(1).optional(),
      input: z.unknown().optional()
    })
  }),
  z.object({
    type: z.literal('tool_result'),
    payload: payloadBase.extend({ callId: requestIdSchema.optional(), output: z.unknown().optional() })
  }),
  z.object({
    type: z.literal('web_search_result'),
    payload: payloadBase.extend({ callId: requestIdSchema.optional(), status: z.string().optional() })
  }),
  z.object({
    type: z.literal('connection_required'),
    payload: payloadBase.extend({ code: z.string().min(1).optional(), reason: z.string().min(1) })
  }),
  z.object({
    type: z.literal('provider_error'),
    payload: payloadBase.extend({
      responseId: requestIdSchema.optional(),
      code: requestIdSchema.optional(),
      message: z.string().min(1)
    })
  }),
  z.object({
    type: z.literal('event_page'),
    payload: payloadBase.extend({
      responseId: requestIdSchema,
      items: z.array(z.unknown()),
      nextCursor: z.string().nullable(),
      backwardsCursor: z.string().nullable()
    })
  }),
  z.object({
    type: z.literal('approval_requested'),
    payload: payloadBase.extend({ requestId: requestIdSchema, kind: z.string().min(1) })
  }),
  z.object({
    type: z.literal('approval_resolved'),
    payload: payloadBase.extend({ requestId: requestIdSchema })
  }),
  z.object({
    type: z.literal('turn_started'),
    payload: payloadBase.extend({ turnId: z.string().min(1) })
  }),
  z.object({
    type: z.literal('turn_completed'),
    payload: payloadBase.extend({
      turnId: z.string().min(1),
      outcome: z.enum(['completed', 'interrupted', 'failed'])
    })
  })
]);
export interface AgentOutputEvent {
  type:
    | 'approval_requested'
    | 'approval_resolved'
    | 'agent_message'
    | 'connection_required'
    | 'event_page'
    | 'provider_error'
    | 'session_usage_updated'
    | 'session_ref'
    | 'tool_call'
    | 'tool_result'
    | 'turn_completed'
    | 'turn_started'
    | 'web_search_result';
  payload: Record<string, unknown>;
}

export const providerSessionIdentifiedEventSchema = z.object({
  type: z.literal('provider_session_identified'),
  payload: z.object({ providerSessionRef: z.string().min(1) })
});
export interface ProviderSessionIdentifiedEvent {
  type: 'provider_session_identified';
  payload: { providerSessionRef: string };
}

export const agentSessionEventSchema = z.union([agentOutputEventSchema, providerSessionIdentifiedEventSchema]);
export type AgentSessionEvent = AgentOutputEvent | ProviderSessionIdentifiedEvent;
