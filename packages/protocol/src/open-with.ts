import { z } from 'zod';

import { filePreviewTargetSchema } from './mesh-agent/mesh-agent-attachments.ts';

export const openWithPlatformSchema = z.enum(['darwin', 'win32', 'linux']);
export type OpenWithPlatform = z.infer<typeof openWithPlatformSchema>;

export const openWithTargetKindSchema = z.enum(['editor', 'terminal', 'file-manager']);
export type OpenWithTargetKind = z.infer<typeof openWithTargetKindSchema>;

export const openWithDetectionStrategySchema = z.enum(['application', 'command', 'system']);
export type OpenWithDetectionStrategy = z.infer<typeof openWithDetectionStrategySchema>;

export const openWithTargetCapabilitiesSchema = z.object({
  openFile: z.boolean(),
  openDirectory: z.boolean(),
  revealFile: z.boolean(),
  gotoLocation: z.boolean(),
  remoteWorkspace: z.boolean()
});
export type OpenWithTargetCapabilities = z.infer<typeof openWithTargetCapabilitiesSchema>;

export const openWithTargetSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  kind: openWithTargetKindSchema,
  icon: z.string().min(1),
  iconUrl: z.string().startsWith('/'),
  source: z.literal('built-in'),
  available: z.boolean(),
  detection: z.object({
    strategies: z.array(openWithDetectionStrategySchema).min(1),
    matchedStrategy: openWithDetectionStrategySchema.nullable()
  }),
  capabilities: openWithTargetCapabilitiesSchema
});
export type OpenWithTarget = z.infer<typeof openWithTargetSchema>;

export const listOpenWithTargetsResponseSchema = z.object({
  platform: openWithPlatformSchema,
  targets: z.array(openWithTargetSchema)
});
export type ListOpenWithTargetsResponse = z.infer<typeof listOpenWithTargetsResponseSchema>;

export const openFilePreviewWithRequestSchema = z.object({
  targetId: z.string().min(1),
  target: filePreviewTargetSchema
});
export type OpenFilePreviewWithRequest = z.infer<typeof openFilePreviewWithRequestSchema>;

export const openFilePreviewWithResponseSchema = z.object({
  ok: z.literal(true),
  targetId: z.string().min(1)
});
export type OpenFilePreviewWithResponse = z.infer<typeof openFilePreviewWithResponseSchema>;
