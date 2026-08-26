import type { MeshAgentProviderSessionLifecycleContext } from '@monad/sdk-atom';

import { jsonRpcRequest } from '../shared/transports/jsonrpc.ts';
import { recordValue } from './app-server/events.ts';

type CodexLifecycleEnvironment = Record<string, string | undefined>;

interface CodexLifecycleProcess {
  stdin: { write(chunk: string): unknown };
  stdout: ReadableStream<Uint8Array>;
  kill(): void;
}

type CodexLifecycleSpawn = (
  argv: string[],
  options: {
    cwd: string;
    env: Record<string, string | undefined>;
    stdin: 'pipe';
    stdout: 'pipe';
    stderr: 'ignore';
  }
) => CodexLifecycleProcess;

export interface CodexLifecycleOptions {
  env?: CodexLifecycleEnvironment;
  spawn?: CodexLifecycleSpawn;
}

function extractJsonRpcResponse(input: string, id: number): Record<string, unknown> | undefined {
  for (const line of input.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const record = recordValue(JSON.parse(line));
      if (record?.id === id || record?.id === String(id)) return record;
    } catch {}
  }
  return undefined;
}

function archivedThreadResult(result: Record<string, unknown>): boolean {
  const thread = recordValue(result.thread);
  return (
    typeof thread?.path === 'string' &&
    (thread.path.includes('/archived_sessions/') || thread.path.includes('\\archived_sessions\\'))
  );
}

function mayAlreadyBeArchived(error: unknown): boolean {
  return (
    error instanceof Error && /no rollout found for thread id|thread .* (?:is archived|not found)/i.test(error.message)
  );
}

async function runCodexThreadLifecycle(
  context: MeshAgentProviderSessionLifecycleContext,
  method: 'thread/archive' | 'thread/unarchive' | 'thread/delete',
  options: CodexLifecycleOptions = {}
): Promise<void> {
  const spawn = options.spawn ?? ((argv, spawnOptions) => Bun.spawn(argv, spawnOptions));
  const proc = spawn([context.agent.command, ...(context.agent.args ?? []), 'app-server', '--stdio'], {
    cwd: context.workingPath,
    env: { ...process.env, ...(context.agent.env ?? {}), ...(options.env ?? {}) },
    stdin: 'pipe',
    stdout: 'pipe',
    stderr: 'ignore'
  });
  const reader = proc.stdout.getReader();
  const decoder = new TextDecoder();
  const requestId = 2;
  let output = '';
  const waitForResponse = async (id: number, responseMethod: string): Promise<Record<string, unknown>> => {
    while (true) {
      const record = extractJsonRpcResponse(output, id);
      if (record === undefined) {
        const chunk = await reader.read();
        if (!chunk.done) {
          output += decoder.decode(chunk.value, { stream: true });
          continue;
        }
        output += decoder.decode();
        const finalRecord = extractJsonRpcResponse(output, id);
        if (finalRecord === undefined) throw new Error(`codex ${responseMethod} exited before responding`);
        const finalError = recordValue(finalRecord.error);
        if (finalError) {
          throw new Error(`codex ${responseMethod} failed: ${String(finalError.message ?? 'unknown error')}`);
        }
        return recordValue(finalRecord.result) ?? {};
      }
      const error = recordValue(record.error);
      if (error) throw new Error(`codex ${responseMethod} failed: ${String(error.message ?? 'unknown error')}`);
      return recordValue(record.result) ?? {};
    }
  };

  try {
    proc.stdin.write(
      jsonRpcRequest('initialize', 1, {
        clientInfo: { name: 'monad', version: '0' },
        capabilities: null
      })
    );
    await waitForResponse(1, 'initialize');
    proc.stdin.write(`${JSON.stringify({ method: 'initialized' })}\n`);
    proc.stdin.write(jsonRpcRequest(method, requestId, { threadId: context.providerSessionRef }));
    try {
      await waitForResponse(requestId, method);
    } catch (error) {
      if (method !== 'thread/archive' || !mayAlreadyBeArchived(error)) throw error;
      proc.stdin.write(jsonRpcRequest('thread/read', 3, { threadId: context.providerSessionRef, includeTurns: false }));
      const result = await waitForResponse(3, 'thread/read');
      if (!archivedThreadResult(result)) throw error;
    }
  } finally {
    proc.kill();
  }
}

export function archiveCodexSession(
  context: MeshAgentProviderSessionLifecycleContext,
  options?: CodexLifecycleOptions
): Promise<void> {
  return runCodexThreadLifecycle(context, 'thread/archive', options);
}

export function unarchiveCodexSession(
  context: MeshAgentProviderSessionLifecycleContext,
  options?: CodexLifecycleOptions
): Promise<void> {
  return runCodexThreadLifecycle(context, 'thread/unarchive', options);
}

export function deleteCodexSession(
  context: MeshAgentProviderSessionLifecycleContext,
  options?: CodexLifecycleOptions
): Promise<void> {
  return runCodexThreadLifecycle(context, 'thread/delete', options);
}
