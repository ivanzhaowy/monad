import type { AgentOutputEvent } from '@monad/agent-protocol';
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

import { ClaudeCodeSessionDriver } from './session-driver.ts';

const CLAUDE_IDLE_TIMEOUT_MS = 300_000;

function hasFlag(args: readonly string[], flag: string): boolean {
  return args.some((arg) => arg === flag || arg.startsWith(`${flag}=`));
}

function compact<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as T;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

function textFromContent(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((block) =>
      record(block)?.type === 'text' && typeof record(block)?.text === 'string' ? record(block)?.text : ''
    )
    .join('');
}

export function parseClaudeCodeStreamJson(chunk: string): AgentOutputEvent[] {
  const events: AgentOutputEvent[] = [];
  for (const rawLine of chunk.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith('{')) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      continue;
    }
    const message = record(parsed);
    if (!message) continue;
    if (message.type === 'system' && message.subtype === 'init' && typeof message.session_id === 'string') {
      events.push({
        type: 'session_ref',
        payload: compact({
          providerSessionRef: message.session_id,
          cwd: message.cwd,
          model: message.model,
          permissionMode: message.permissionMode
        })
      });
      continue;
    }
    if (message.type === 'assistant' || message.type === 'user') {
      const body = record(message.message);
      const content = body?.content;
      const text = textFromContent(content);
      if (text) events.push({ type: 'agent_message', payload: { text } });
      if (Array.isArray(content)) {
        for (const item of content) {
          const block = record(item);
          if (block?.type === 'tool_use') {
            events.push({
              type: 'tool_call',
              payload: compact({ callId: block.id, tool: block.name, input: block.input })
            });
          } else if (block?.type === 'tool_result') {
            events.push({
              type: 'tool_result',
              payload: compact({ callId: block.tool_use_id, output: block.content })
            });
          }
        }
      }
      continue;
    }
    if (message.type === 'result') {
      if (message.subtype === 'success' && typeof message.result === 'string') {
        events.push({ type: 'agent_message', payload: { text: message.result, final: true } });
      } else {
        events.push({
          type: 'provider_error',
          payload: {
            code: typeof message.subtype === 'string' ? message.subtype : 'claude_error',
            message: typeof message.result === 'string' ? message.result : 'Claude Code turn failed'
          }
        });
      }
    }
  }
  return events;
}

export function createClaudeCodeSessionRuntime(
  agent: AgentRuntimeConfig,
  context: AgentSessionRuntimeContext,
  parseOutput: (chunk: string) => AgentOutputEvent[] = parseClaudeCodeStreamJson
): SessionEventRuntimeDefinition {
  const args = [...(agent.args ?? [])];
  if (!args.includes('-p') && !args.includes('--print')) args.unshift('-p');
  if (!hasFlag(args, '--input-format')) args.push('--input-format', 'stream-json');
  if (!hasFlag(args, '--output-format')) args.push('--output-format', 'stream-json');
  if (!args.includes('--verbose')) args.push('--verbose');
  if (!args.includes('--include-partial-messages')) args.push('--include-partial-messages');
  if (!args.includes('--replay-user-messages')) args.push('--replay-user-messages');
  const model = context.modelId ?? context.modelName;
  if (model && !hasFlag(args, '--model')) args.push('--model', model);
  if (context.reasoningEffort && !hasFlag(args, '--effort')) args.push('--effort', context.reasoningEffort);
  const instructions = context.startInput?.immutableInstructions;
  if (instructions?.file && !hasFlag(args, '--append-system-prompt-file')) {
    args.push('--append-system-prompt-file', instructions.file);
  }
  if (context.skipProviderApprovals && !hasFlag(args, '--dangerously-skip-permissions')) {
    args.push('--dangerously-skip-permissions');
  }
  for (const path of context.extraWorkingPaths ?? []) args.push('--add-dir', path);
  args.push(...(context.mcpConfigArgs ?? []));

  return createClaudeCodeSessionRuntimeFromArgs({ ...agent, args }, context, parseOutput);
}

export function createClaudeCodeSessionRuntimeFromArgs(
  agent: AgentRuntimeConfig,
  context: AgentSessionRuntimeContext,
  parseOutput: (chunk: string) => AgentOutputEvent[] = parseClaudeCodeStreamJson
): SessionEventRuntimeDefinition {
  const args = [...(agent.args ?? [])];

  const buildLaunch = (providerSessionRef?: string) => ({
    args: [...args, ...(providerSessionRef ? ['--resume', providerSessionRef] : [])],
    cwd: context.workingPath,
    ...(context.env || agent.env ? { env: { ...(agent.env ?? {}), ...(context.env ?? {}) } } : {})
  });

  return {
    plan: {
      processModel: 'resident',
      launch: buildLaunch(),
      buildLaunch: ({ providerSessionRef }) => buildLaunch(providerSessionRef),
      channel: { kind: 'child-stdio' },
      startup: { timeoutMs: 20_000 },
      suspend: { idleTimeoutMs: CLAUDE_IDLE_TIMEOUT_MS }
    },
    driver: new ClaudeCodeSessionDriver({ parseOutput, providerSessionRef: context.providerSessionRef })
  };
}

export function buildClaudeCodeAuthLaunch(agent: AgentRuntimeConfig, args: string[]): AgentLaunchSpec {
  return { argv: [agent.command, ...args], cwd: homedir(), ...(agent.env ? { env: agent.env } : {}) };
}

export function parseClaudeCodeAuthStatus(output: string, exitCode: number | null): AgentAuthState {
  try {
    const parsed = JSON.parse(output) as { authenticated?: unknown; loggedIn?: unknown };
    if (parsed.authenticated === true || parsed.loggedIn === true) return 'authenticated';
    if (parsed.authenticated === false || parsed.loggedIn === false) return 'unauthenticated';
  } catch {}
  if (exitCode === 0) return 'authenticated';
  if (exitCode === 1) return 'unauthenticated';
  return 'unknown';
}

export function createClaudeCodeAdapter(probes: BinProbes = defaultBinProbes): AgentAdapter {
  return {
    id: 'claude-code',
    label: 'Claude Code',
    capabilities: {
      input: true,
      steer: true,
      interrupt: true,
      approvalProxy: false,
      resume: true,
      sessionLifecycle: false
    },
    detect() {
      const resolvedBinPath = resolveBinary('claude', [], probes);
      return {
        installed: resolvedBinPath !== undefined,
        command: 'claude',
        ...(resolvedBinPath ? { resolvedBinPath } : {}),
        installHint: 'Install Claude Code, then sign in with claude auth.',
        installUrl: 'https://docs.anthropic.com/en/docs/claude-code/setup'
      };
    },
    createSessionRuntime: createClaudeCodeSessionRuntime,
    buildAuthLaunch: (agent) => buildClaudeCodeAuthLaunch(agent, ['auth', 'login']),
    buildAuthStatusLaunch: (agent) => buildClaudeCodeAuthLaunch(agent, ['auth', 'status', '--json']),
    parseAuthStatus: parseClaudeCodeAuthStatus
  };
}

export const claudeCodeAgentAdapter = createClaudeCodeAdapter();

export { ClaudeCodeSessionDriver } from './session-driver.ts';
