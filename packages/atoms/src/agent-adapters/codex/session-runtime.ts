import type {
  AgentSessionRuntimeContext as MeshAgentSessionRuntimeContext,
  SessionEventRuntimeDefinition
} from '@monad/agent-runtime';
import type { MeshAgentView } from '@monad/protocol';

import { createCodexSessionRuntimeFromLaunch } from '@monad/agent-adapter-codex';

import { parseCodexSessionJsonl } from './app-server/events.ts';
import { buildCodexSessionLaunch } from './launch.ts';

export const CODEX_APP_SERVER_IDLE_TIMEOUT_MS = 300_000;

export function createCodexSessionRuntime(
  agent: MeshAgentView,
  context: MeshAgentSessionRuntimeContext
): SessionEventRuntimeDefinition {
  const launch = buildCodexSessionLaunch(
    {
      ...agent,
      ...(context.env || agent.env ? { env: { ...(agent.env ?? {}), ...(context.env ?? {}) } } : {})
    },
    {
      workingPath: context.workingPath,
      extraWorkingPaths: context.extraWorkingPaths,
      skipProviderApprovals: context.skipProviderApprovals,
      speed: context.speed,
      mcpConfigArgs: context.mcpConfigArgs
    }
  );
  return createCodexSessionRuntimeFromLaunch(launch, context, parseCodexSessionJsonl);
}
