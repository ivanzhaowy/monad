import { z } from 'zod';

const timestampSchema = z.union([z.string(), z.number()]);

export const openClawTextContentSchema = z.object({ type: z.literal('text'), text: z.string() }).passthrough();
export const openClawThinkingContentSchema = z
  .object({ type: z.literal('thinking'), thinking: z.string() })
  .passthrough();
export const openClawReasoningContentSchema = z
  .object({ type: z.literal('reasoning'), text: z.string() })
  .passthrough();
export const openClawLiveToolCallContentSchema = z
  .object({
    type: z.literal('toolCall'),
    name: z.string(),
    toolCallId: z.string(),
    arguments: z.unknown().optional()
  })
  .passthrough();

export const openClawTranscriptToolCallContentSchema = z
  .object({
    type: z.literal('toolCall'),
    name: z.string(),
    id: z.string(),
    arguments: z.unknown().optional()
  })
  .passthrough();

export const openClawContentSchema = z.union([
  openClawTextContentSchema,
  openClawThinkingContentSchema,
  openClawReasoningContentSchema,
  openClawLiveToolCallContentSchema,
  openClawTranscriptToolCallContentSchema
]);

export const openClawTranscriptMessageSchema = z
  .object({
    role: z.enum(['user', 'assistant', 'system', 'toolResult']),
    content: z.union([z.string(), z.array(openClawContentSchema)]).optional(),
    text: z.string().optional(),
    timestamp: timestampSchema.optional(),
    name: z.string().optional(),
    toolName: z.string().optional(),
    toolCallId: z.string().optional(),
    isError: z.boolean().optional()
  })
  .passthrough();

export const openClawTranscriptEnvelopeSchema = z
  .object({ timestamp: timestampSchema.optional(), message: openClawTranscriptMessageSchema })
  .passthrough();
export const openClawTranscriptRecordSchema = z.union([
  openClawTranscriptMessageSchema,
  openClawTranscriptEnvelopeSchema
]);

const openClawAgentDataSchema = z
  .object({
    phase: z.enum(['start', 'end', 'error', 'aborted']).optional(),
    kind: z.string().optional(),
    name: z.string().optional(),
    title: z.string().optional(),
    toolCallId: z.string().optional(),
    status: z.string().optional(),
    error: z.string().optional(),
    startedAt: z.number().optional(),
    endedAt: z.number().optional(),
    text: z.string().optional(),
    delta: z.string().optional()
  })
  .passthrough();

export const openClawAgentEventSchema = z
  .object({
    type: z.literal('event'),
    event: z.literal('agent'),
    payload: z
      .object({
        runId: z.string(),
        stream: z.enum(['assistant', 'item', 'lifecycle', 'reasoning', 'thinking']),
        data: openClawAgentDataSchema,
        sessionKey: z.string().optional(),
        ts: z.number().optional()
      })
      .passthrough()
  })
  .passthrough();

export const openClawChatEventSchema = z
  .object({
    type: z.literal('event'),
    event: z.literal('chat'),
    payload: z
      .object({
        runId: z.string(),
        state: z.enum(['delta', 'final', 'error']),
        deltaText: z.string().optional(),
        errorMessage: z.string().optional(),
        message: openClawTranscriptMessageSchema.optional(),
        sessionKey: z.string().optional(),
        ts: z.number().optional()
      })
      .passthrough()
  })
  .passthrough();

export const openClawObservationRecordSchema = z.union([
  openClawAgentEventSchema,
  openClawChatEventSchema,
  openClawTranscriptRecordSchema
]);

export type OpenClawContent = z.infer<typeof openClawContentSchema>;
export type OpenClawTranscriptMessage = z.infer<typeof openClawTranscriptMessageSchema>;
export type OpenClawObservationRecord = z.infer<typeof openClawObservationRecordSchema>;
export type ParsedOpenClawObservationRecord =
  | { source: 'agent'; record: z.infer<typeof openClawAgentEventSchema> }
  | { source: 'chat'; record: z.infer<typeof openClawChatEventSchema> }
  | { source: 'transcript-envelope'; record: z.infer<typeof openClawTranscriptEnvelopeSchema> }
  | { source: 'transcript'; record: OpenClawTranscriptMessage };

export function parseOpenClawObservationRecord(value: unknown): ParsedOpenClawObservationRecord | undefined {
  const agent = openClawAgentEventSchema.safeParse(value);
  if (agent.success) return { source: 'agent', record: agent.data };
  const chat = openClawChatEventSchema.safeParse(value);
  if (chat.success) return { source: 'chat', record: chat.data };
  const envelope = openClawTranscriptEnvelopeSchema.safeParse(value);
  if (envelope.success) return { source: 'transcript-envelope', record: envelope.data };
  const transcript = openClawTranscriptMessageSchema.safeParse(value);
  return transcript.success ? { source: 'transcript', record: transcript.data } : undefined;
}
