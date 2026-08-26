import type { MeshAgentObservationEvent } from '@monad/protocol';
import type { ObservationSource } from '../../shared/observation/observation-projection.ts';
import type { CodexAppServerResponseItem } from '../app-server/protocol.ts';

import {
  observation,
  rawTextValue,
  textValue,
  thinkingObservation
} from '../../shared/observation/observation-projection.ts';

export type CodexObservationResponseItem = CodexAppServerResponseItem;

const CODEX_RESPONSE_ITEM_TYPES = new Set<CodexObservationResponseItem['type']>([
  'message',
  'agent_message',
  'reasoning',
  'local_shell_call',
  'function_call',
  'tool_search_call',
  'function_call_output',
  'custom_tool_call',
  'custom_tool_call_output',
  'tool_search_output',
  'web_search_call',
  'image_generation_call',
  'compaction',
  'compaction_trigger',
  'context_compaction',
  'other'
]);

export function isCodexObservationResponseItem(item: unknown): item is CodexObservationResponseItem {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
  const record = item as Record<string, unknown>;
  if (
    typeof record.type !== 'string' ||
    !CODEX_RESPONSE_ITEM_TYPES.has(record.type as CodexObservationResponseItem['type'])
  ) {
    return false;
  }
  if (record.type === 'message' || record.type === 'agent_message') return Array.isArray(record.content);
  if (record.type === 'reasoning') return Array.isArray(record.summary) && Object.hasOwn(record, 'encrypted_content');
  return true;
}

function codexReasoningItemEvents(args: {
  id: string;
  item: Extract<CodexObservationResponseItem, { type: 'reasoning' }>;
  source: ObservationSource;
  providerEventType: string;
  createdAt?: string;
  raw: unknown;
}): MeshAgentObservationEvent[] {
  const summary = args.item.summary.map((part) => part.text).join('\n\n');
  const text = args.item.content?.map((part) => part.text).join('\n\n') || summary;
  return thinkingObservation({
    id: args.id,
    text,
    summary: summary || undefined,
    source: args.source,
    providerEventType: args.providerEventType,
    createdAt: args.createdAt,
    raw: args.raw
  });
}

function codexResponseMessageContentEvents(args: {
  id: string;
  content: Extract<CodexObservationResponseItem, { type: 'message' }>['content'];
  recordIndex: number;
  source: ObservationSource;
  providerEventType: string;
  createdAt?: string;
  raw: unknown;
}): MeshAgentObservationEvent[] {
  return args.content.flatMap((part, partIndex) => {
    if (part.type === 'output_text') {
      return observation({
        id: `${args.id}:json:${args.recordIndex}:message:${partIndex}`,
        role: 'agent',
        text: part.text,
        source: args.source,
        providerEventType: args.providerEventType,
        createdAt: args.createdAt,
        raw: args.raw
      });
    }
    return [];
  });
}

export function codexResponseItem(
  id: string,
  item: CodexObservationResponseItem,
  recordIndex: number,
  source: ObservationSource,
  raw: unknown,
  createdAt?: string
): MeshAgentObservationEvent[] {
  if (item.type === 'agent_message') {
    const text = item.content
      .filter((part) => part.type === 'input_text')
      .map((part) => part.text)
      .join('');
    return observation({
      id: `${id}:json:${recordIndex}:agent-message`,
      role: 'agent',
      text,
      source,
      providerEventType: String(item.type),
      createdAt,
      raw
    });
  }
  if (item.type === 'reasoning') {
    return codexReasoningItemEvents({
      id: `${id}:json:${recordIndex}:thinking`,
      item,
      source,
      providerEventType: String(item.type),
      createdAt,
      raw
    });
  }
  if (item.type === 'message' && item.role === 'assistant') {
    return codexResponseMessageContentEvents({
      id,
      content: item.content,
      recordIndex,
      source,
      providerEventType: String(item.type),
      createdAt,
      raw
    });
  }
  if (item.type === 'function_call' || item.type === 'custom_tool_call') {
    const tool = item.name;
    const input = item.type === 'custom_tool_call' ? item.input : item.arguments;
    const args = typeof input === 'string' ? input : JSON.stringify(input ?? {});
    return observation({
      id: `${id}:json:${recordIndex}:function-call`,
      role: 'tool',
      text: `Tool call ${tool} ${args}`,
      source,
      providerEventType: String(item.type),
      createdAt,
      tool: {
        name: tool,
        callId: item.call_id,
        ...(input === undefined ? {} : { input })
      },
      raw
    });
  }
  if (item.type === 'function_call_output' || item.type === 'custom_tool_call_output') {
    return observation({
      id: `${id}:json:${recordIndex}:function-output`,
      role: 'tool',
      text: rawTextValue(item.output) ?? JSON.stringify(item.output ?? item),
      source,
      providerEventType: String(item.type),
      createdAt,
      tool: {
        callId: item.call_id,
        output: item.output,
        status: 'completed'
      },
      raw
    });
  }
  if (item.type === 'web_search_call') {
    return observation({
      id: `${id}:json:${recordIndex}:web-search`,
      role: 'tool',
      text: `Web search ${textValue(item.status) ?? ''}`.trim(),
      source,
      providerEventType: String(item.type),
      createdAt,
      tool: {
        name: 'Search',
        ...(item.id ? { callId: item.id } : {}),
        ...(item.status ? { status: item.status } : {})
      },
      raw
    });
  }
  return [];
}
