import type { MeshAgentObservationEvent, MeshAgentObservationTool } from '@monad/protocol';
import type { CodexAppServerThreadItem } from '../app-server/protocol.ts';

import {
  compactJson,
  observation,
  rawTextValue,
  recordValue
} from '../../shared/observation/observation-projection.ts';

type CodexToolThreadItem = Extract<
  CodexAppServerThreadItem,
  {
    type:
      | 'collabAgentToolCall'
      | 'commandExecution'
      | 'dynamicToolCall'
      | 'fileChange'
      | 'imageGeneration'
      | 'imageView'
      | 'mcpToolCall'
      | 'sleep'
      | 'webSearch';
  }
>;

const CODEX_TOOL_ITEM_TYPES = new Set<CodexToolThreadItem['type']>([
  'collabAgentToolCall',
  'commandExecution',
  'dynamicToolCall',
  'fileChange',
  'imageGeneration',
  'imageView',
  'mcpToolCall',
  'sleep',
  'webSearch'
]);

export function codexAppServerItemRecord(p: Record<string, unknown>): Record<string, unknown> | undefined {
  const item = p.item;
  if (item && typeof item === 'object' && !Array.isArray(item)) return item as Record<string, unknown>;
  return p;
}

function codexAppServerToolName(item: CodexToolThreadItem): string {
  switch (item.type) {
    case 'mcpToolCall':
    case 'dynamicToolCall':
      return item.tool;
    case 'collabAgentToolCall':
      return item.tool;
    case 'fileChange':
      return 'File change';
    case 'webSearch':
      return 'Search';
    case 'imageView':
      return 'Image view';
    case 'imageGeneration':
      return 'Image generation';
    case 'sleep':
      return 'Sleep';
    case 'commandExecution':
      return 'commandExecution';
  }
}

export function isCodexAppServerToolLikeItem(item: Record<string, unknown>): item is CodexToolThreadItem {
  return typeof item.type === 'string' && CODEX_TOOL_ITEM_TYPES.has(item.type as CodexToolThreadItem['type']);
}

type CodexCommandExecutionItem = Extract<CodexAppServerThreadItem, { type: 'commandExecution' }>;

function codexCommandExecutionActions(
  item: CodexToolThreadItem
): Array<CodexCommandExecutionItem['commandActions'][number]['command']> | undefined {
  if (item.type !== 'commandExecution' || !Array.isArray(item.commandActions)) return undefined;
  const commands = item.commandActions.map((action) => recordValue(action)?.command);
  return commands.every((command): command is string => typeof command === 'string') ? commands : undefined;
}

function codexCommandExecutionOutput(
  item: CodexToolThreadItem
): CodexCommandExecutionItem['aggregatedOutput'] | undefined {
  if (item.type !== 'commandExecution') return undefined;
  const output = item.aggregatedOutput;
  if (typeof output !== 'string' && output !== null) return undefined;
  return output;
}

function codexCommandExecutionAction(item: CodexToolThreadItem): string | undefined {
  const commands =
    codexCommandExecutionActions(item)
      ?.map((command) => command.trim())
      .filter(Boolean) ?? [];
  return commands.length > 0 ? commands.join('\n') : undefined;
}

export function codexAppServerToolInput(record: Record<string, unknown>): unknown {
  if (!isCodexAppServerToolLikeItem(record)) return undefined;
  const item = record;
  switch (item.type) {
    case 'commandExecution':
      return codexCommandExecutionAction(item) ?? item.command;
    case 'fileChange':
      return item.changes;
    case 'mcpToolCall':
    case 'dynamicToolCall':
      return item.arguments;
    case 'collabAgentToolCall':
      return { prompt: item.prompt, model: item.model, receiverThreadIds: item.receiverThreadIds };
    case 'webSearch':
      return item.action ?? item.query;
    case 'imageView':
      return item.path;
    case 'imageGeneration':
      return item.revisedPrompt;
    case 'sleep':
      return { durationMs: item.durationMs };
  }
}

export function hasCodexAppServerToolInput(item: Record<string, unknown>): boolean {
  return isCodexAppServerToolLikeItem(item) && codexAppServerToolInput(item) !== undefined;
}

export function hasCodexAppServerToolOutput(record: Record<string, unknown>): boolean {
  if (!isCodexAppServerToolLikeItem(record)) return false;
  const item = record;
  switch (item.type) {
    case 'commandExecution':
    case 'fileChange':
    case 'imageGeneration':
    case 'imageView':
    case 'webSearch':
      return true;
    case 'mcpToolCall':
      return (item.result !== null && item.result !== undefined) || (item.error !== null && item.error !== undefined);
    case 'dynamicToolCall':
      return (
        (item.contentItems !== null && item.contentItems !== undefined) ||
        (item.success !== null && item.success !== undefined)
      );
    case 'collabAgentToolCall':
      return item.status !== 'inProgress';
    case 'sleep':
      return false;
  }
}

export function isCodexAppServerImageViewItem(item: Record<string, unknown>): boolean {
  return isCodexAppServerToolLikeItem(item) && item.type === 'imageView';
}

function codexMcpContentText(value: unknown): string | undefined {
  const record = recordValue(value);
  if (!record || !Array.isArray(record.content)) return undefined;
  const parts = record.content.flatMap((part) => {
    if (!part || typeof part !== 'object' || Array.isArray(part)) return [];
    const text = rawTextValue((part as Record<string, unknown>).text, (part as Record<string, unknown>).content);
    return text === undefined ? [] : [text];
  });
  return parts.length > 0 ? parts.join('\n') : undefined;
}

export function codexItemToolFields(record: Record<string, unknown>): MeshAgentObservationTool {
  if (!isCodexAppServerToolLikeItem(record)) return {};
  const item = record;
  const rawStatus = 'status' in item ? item.status : undefined;
  const status = rawStatus === 'inProgress' ? 'running' : rawStatus;
  const cwd = item.type === 'commandExecution' ? item.cwd : undefined;
  const exitCode = item.type === 'commandExecution' ? item.exitCode : undefined;
  const durationMs = 'durationMs' in item ? item.durationMs : undefined;
  return {
    name: codexAppServerToolName(item),
    callId: item.id,
    ...(cwd ? { cwd } : {}),
    ...(status ? { status } : {}),
    ...(exitCode == null ? {} : { exitCode }),
    ...(durationMs == null ? {} : { durationMs })
  };
}

export function codexAppServerToolOutput(record: Record<string, unknown>): unknown {
  if (!isCodexAppServerToolLikeItem(record)) return undefined;
  const item = record;
  switch (item.type) {
    case 'commandExecution':
      return codexCommandExecutionOutput(item);
    case 'fileChange':
      return item.changes;
    case 'mcpToolCall':
      return item.result ?? item.error;
    case 'dynamicToolCall':
      return item.contentItems;
    case 'collabAgentToolCall':
      return item.agentsStates;
    case 'webSearch':
      return item.results;
    case 'imageView':
      return item.path;
    case 'imageGeneration':
      return item.savedPath ?? item.result ?? item.failure;
    case 'sleep':
      return undefined;
  }
}

export function codexAppServerToolCallObservation(args: {
  id: string;
  recordIndex: number;
  method: string;
  record: unknown;
  item: Record<string, unknown>;
  createdAt?: string;
}): MeshAgentObservationEvent[] {
  if (!isCodexAppServerToolLikeItem(args.item)) return [];
  const recordKey = args.item.id || String(args.recordIndex);
  const tool = codexAppServerToolName(args.item);
  const input = codexAppServerToolInput(args.item);
  const inputText = compactJson(input);
  return observation({
    id: `${args.id}:json:${recordKey}:tool-call`,
    role: 'tool',
    text: `Tool call ${tool}${inputText ? ` ${inputText}` : ''}`,
    source: 'codex-app-server',
    providerEventType: 'function_call',
    createdAt: args.createdAt,
    tool: { ...codexItemToolFields(args.item), ...(input === undefined ? {} : { input }) },
    raw: args.record
  });
}

export function codexAppServerToolResultObservation(args: {
  id: string;
  recordIndex: number;
  itemIndex?: number;
  method: string;
  record: unknown;
  item: Record<string, unknown>;
  createdAt?: string;
}): MeshAgentObservationEvent[] {
  if (!isCodexAppServerToolLikeItem(args.item)) return [];
  const recordKey = args.item.id || String(args.recordIndex);
  const structuredOutput = codexAppServerToolOutput(args.item);
  const output =
    (structuredOutput === null ? 'No output' : rawTextValue(structuredOutput)) ??
    (args.item.type === 'mcpToolCall' ? codexMcpContentText(args.item.result) : undefined) ??
    compactJson(structuredOutput);
  // The rendered `text` above is already flattened for display; the tool payload keeps the item's
  // structured value so a consumer can render it richly.
  const toolFields = codexItemToolFields(args.item);
  return observation({
    id: `${args.id}:json:${recordKey}${args.itemIndex === undefined ? '' : `:${args.itemIndex}`}:tool-result`,
    role: 'tool',
    text: output,
    source: 'codex-app-server',
    providerEventType: 'function_call_output',
    createdAt: args.createdAt,
    tool: {
      ...toolFields,
      ...(toolFields.status === undefined && args.method === 'item/completed' ? { status: 'completed' as const } : {}),
      ...(structuredOutput === undefined ? {} : { output: structuredOutput })
    },
    raw: args.record
  });
}
