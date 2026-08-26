import { z } from 'zod';

const hermesTextContentSchema = z.object({ type: z.literal('text'), text: z.string() }).passthrough();

const hermesToolCallSchema = z
  .object({
    id: z.string(),
    type: z.literal('function'),
    function: z.object({ name: z.string(), arguments: z.unknown() }).passthrough()
  })
  .passthrough();

export const hermesTranscriptMessageSchema = z
  .object({
    id: z.union([z.string(), z.number()]).optional(),
    role: z.enum(['user', 'assistant', 'system', 'tool']),
    content: z.union([z.string(), z.array(hermesTextContentSchema)]).optional(),
    timestamp: z.union([z.string(), z.number()]).optional(),
    reasoning_content: z.string().nullable().optional(),
    tool_calls: z.array(hermesToolCallSchema).optional(),
    tool_call_id: z.string().nullable().optional(),
    tool_name: z.string().nullable().optional()
  })
  .passthrough();

const hermesGatewayToolPayloadSchema = z
  .object({
    name: z.string(),
    tool_id: z.string(),
    args: z.unknown().optional(),
    context: z.unknown().optional(),
    result: z.unknown().optional(),
    duration_s: z.number().optional()
  })
  .passthrough();

const hermesGatewayMessagePayloadSchema = z
  .object({
    text: z.string().optional(),
    status: z.string().optional()
  })
  .passthrough();

const hermesGatewayIgnoredPayloadSchema = z.record(z.string(), z.unknown());

export const hermesGatewayEventSchema = z
  .object({
    jsonrpc: z.literal('2.0'),
    method: z.literal('event'),
    id: z.union([z.string(), z.number()]).optional(),
    timestamp: z.union([z.string(), z.number()]).optional(),
    params: z.discriminatedUnion('type', [
      z.object({
        type: z.literal('message.start'),
        session_id: z.string(),
        payload: hermesGatewayMessagePayloadSchema.optional()
      }),
      z.object({
        type: z.literal('thinking.delta'),
        session_id: z.string(),
        payload: hermesGatewayMessagePayloadSchema
      }),
      z.object({
        type: z.literal('reasoning.delta'),
        session_id: z.string(),
        payload: hermesGatewayMessagePayloadSchema
      }),
      z.object({
        type: z.literal('reasoning.available'),
        session_id: z.string(),
        payload: hermesGatewayMessagePayloadSchema
      }),
      z.object({
        type: z.literal('message.delta'),
        session_id: z.string(),
        payload: hermesGatewayMessagePayloadSchema
      }),
      z.object({
        type: z.literal('message.complete'),
        session_id: z.string(),
        payload: hermesGatewayMessagePayloadSchema
      }),
      z.object({ type: z.literal('tool.start'), session_id: z.string(), payload: hermesGatewayToolPayloadSchema }),
      z.object({ type: z.literal('tool.complete'), session_id: z.string(), payload: hermesGatewayToolPayloadSchema }),
      z.object({
        type: z.literal('sessions.changed'),
        session_id: z.string(),
        payload: hermesGatewayIgnoredPayloadSchema
      }),
      z.object({ type: z.literal('session.usage'), session_id: z.string(), payload: hermesGatewayIgnoredPayloadSchema })
    ])
  })
  .passthrough();

export const hermesObservationRecordSchema = z.union([hermesGatewayEventSchema, hermesTranscriptMessageSchema]);

export type HermesGatewayEvent = z.infer<typeof hermesGatewayEventSchema>;
export type HermesTranscriptMessage = z.infer<typeof hermesTranscriptMessageSchema>;
export type HermesObservationRecord = z.infer<typeof hermesObservationRecordSchema>;
export type ParsedHermesObservationRecord =
  | { source: 'gateway'; record: HermesGatewayEvent }
  | { source: 'transcript'; record: HermesTranscriptMessage };

export function parseHermesObservationRecord(value: unknown): ParsedHermesObservationRecord | undefined {
  const gateway = hermesGatewayEventSchema.safeParse(value);
  if (gateway.success) return { source: 'gateway', record: gateway.data };
  const transcript = hermesTranscriptMessageSchema.safeParse(value);
  return transcript.success ? { source: 'transcript', record: transcript.data } : undefined;
}
