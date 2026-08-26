import { z } from 'zod';

const codexExecResultSchema = z
  .object({
    type: z.literal('result'),
    result: z.string().optional(),
    is_error: z.boolean().optional(),
    subtype: z.string().optional(),
    status: z.string().optional(),
    permission_denials: z.unknown().optional()
  })
  .passthrough();

const codexExecItemSchema = z
  .object({
    type: z.enum(['item.started', 'item.completed']),
    item: z.record(z.string(), z.unknown())
  })
  .passthrough();

const codexExecEventMessageSchema = z
  .object({
    type: z.literal('event_msg'),
    payload: z.discriminatedUnion('type', [
      z.object({ type: z.literal('task_started'), started_at: z.number().optional() }).passthrough(),
      z.object({ type: z.literal('task_complete'), completed_at: z.number().optional() }).passthrough(),
      z.object({ type: z.literal('agent_message'), message: z.string() }).passthrough()
    ])
  })
  .passthrough();

const codexExecResponseItemSchema = z
  .object({
    type: z.literal('response_item'),
    payload: z.record(z.string(), z.unknown())
  })
  .passthrough();

export const codexExecRecordSchema = z.union([
  codexExecResultSchema,
  codexExecItemSchema,
  codexExecEventMessageSchema,
  codexExecResponseItemSchema
]);

export type CodexExecRecord = z.infer<typeof codexExecRecordSchema>;
