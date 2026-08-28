import type {
  AgentAdapter,
  AgentAuthState,
  AgentLaunchSpec,
  AgentRuntimeConfig,
  AgentSessionRuntimeContext,
  BinProbes,
  SessionEventRuntimeDefinition
} from '@monad/agent-runtime';

import { homedir } from 'node:os';
import { defaultBinProbes, resolveBinary } from '@monad/agent-runtime';

import { CodexAppServerDriver } from './driver.ts';

export const CODEX_APP_BIN = '/Applications/Codex.app/Contents/Resources/codex';
export const CODEX_NON_INTERACTIVE_ENV = { CODEX_NON_INTERACTIVE: '1' };
export const CODEX_APP_SERVER_IDLE_TIMEOUT_MS = 300_000;

function hasFlag(args: readonly string[], flag: string): boolean {
  return args.some((arg) => arg === flag || arg.startsWith(`${flag}=`));
}

function sessionArgs(agent: AgentRuntimeConfig, context: AgentSessionRuntimeContext): string[] {
  const configured = [...(agent.args ?? [])];
  const approval: string[] = [];
  const remaining: string[] = [];
  for (let index = 0; index < configured.length; index += 1) {
    const arg = configured[index];
    if (arg === '--ask-for-approval') {
      approval.push(arg);
      const value = configured[index + 1];
      if (value !== undefined) {
        approval.push(value);
        index += 1;
      }
    } else if (arg?.startsWith('--ask-for-approval=')) approval.push(arg);
    else if (arg !== undefined) remaining.push(arg);
  }
  return [
    ...(context.extraWorkingPaths ?? []).flatMap((path) => ['--add-dir', path]),
    ...approval,
    ...(context.skipProviderApprovals && !hasFlag(approval, '--ask-for-approval')
      ? ['--ask-for-approval', 'never']
      : []),
    ...(context.speed === 'fast' ? ['-c', 'features.fast_mode=true', '-c', 'service_tier="fast"'] : []),
    ...(context.mcpConfigArgs ?? []),
    'app-server',
    '--stdio',
    ...remaining
  ];
}

export function createCodexSessionRuntime(
  agent: AgentRuntimeConfig,
  context: AgentSessionRuntimeContext,
  parseOutput?: ConstructorParameters<typeof CodexAppServerDriver>[1]
): SessionEventRuntimeDefinition {
  const launch = {
    args: sessionArgs(agent, context),
    cwd: context.workingPath,
    env: { ...(agent.env ?? {}), ...(context.env ?? {}) }
  };
  return createCodexSessionRuntimeFromLaunch(launch, context, parseOutput);
}

export function createCodexSessionRuntimeFromLaunch(
  launch: Extract<SessionEventRuntimeDefinition, { plan: { processModel: 'resident' } }>['plan']['launch'],
  context: AgentSessionRuntimeContext,
  parseOutput?: ConstructorParameters<typeof CodexAppServerDriver>[1]
): SessionEventRuntimeDefinition {
  return {
    plan: {
      processModel: 'resident',
      launch,
      channel: { kind: 'child-stdio' },
      startup: { timeoutMs: 20_000 },
      suspend: { idleTimeoutMs: CODEX_APP_SERVER_IDLE_TIMEOUT_MS }
    },
    driver: new CodexAppServerDriver(context, parseOutput)
  };
}

export function buildCodexAuthLaunch(agent: AgentRuntimeConfig, args: string[]): AgentLaunchSpec {
  return {
    argv: [agent.command, ...args],
    cwd: homedir(),
    env: { ...(agent.env ?? {}), ...CODEX_NON_INTERACTIVE_ENV }
  };
}

export function parseCodexAuthStatus(output: string, exitCode: number | null): AgentAuthState {
  try {
    const parsed = JSON.parse(output) as { authenticated?: unknown; loggedIn?: unknown };
    if (parsed.authenticated === true || parsed.loggedIn === true) return 'authenticated';
    if (parsed.authenticated === false || parsed.loggedIn === false) return 'unauthenticated';
  } catch {}
  if (exitCode === 0) return 'authenticated';
  if (exitCode === 1) return 'unauthenticated';
  return 'unknown';
}

export function createCodexAdapter(probes: BinProbes = defaultBinProbes): AgentAdapter {
  return {
    id: 'codex',
    label: 'Codex',
    capabilities: {
      input: true,
      steer: true,
      interrupt: true,
      approvalProxy: true,
      resume: true,
      sessionLifecycle: true
    },
    detect() {
      const resolvedBinPath = resolveBinary('codex', [CODEX_APP_BIN], probes);
      return {
        installed: resolvedBinPath !== undefined,
        command: 'codex',
        ...(resolvedBinPath ? { resolvedBinPath } : {}),
        installHint: 'Install Codex CLI or Codex.app, then sign in with codex login.',
        installUrl: 'https://developers.openai.com/codex/cli'
      };
    },
    createSessionRuntime: createCodexSessionRuntime,
    buildAuthLaunch: (agent) => buildCodexAuthLaunch(agent, ['login']),
    buildAuthStatusLaunch: (agent) => buildCodexAuthLaunch(agent, ['login', 'status']),
    parseAuthStatus: parseCodexAuthStatus
  };
}

export const codexAgentAdapter = createCodexAdapter();

export { CodexAppServerDriver } from './driver.ts';
export { parseCodexSessionJsonl, recordValue } from './events.ts';
export { codexRuntimeState, findCodexRuntimeState } from './state.ts';
