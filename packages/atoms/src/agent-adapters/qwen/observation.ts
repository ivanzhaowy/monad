import type { MeshAgentObservationEvent } from '@monad/protocol';
import type {
  MeshAgentObservationJsonRecordEntry,
  MeshAgentObservationProjector,
  ObservationRole
} from '../shared/observation/observation-projection.ts';

import {
  classifyObservationActivity,
  isStreamingObservationFragment,
  observation,
  permissionDenialEvents,
  rawTextValue,
  recordValue,
  resultMarkerText,
  textValue,
  thinkingObservation,
  toolCategoryByName,
  turnEndReasonFromStopValue
} from '../shared/observation/observation-projection.ts';
import {
  type QwenStreamJsonContentBlock,
  type QwenStreamJsonLine,
  type QwenStreamJsonResult,
  qwenStreamJsonLineSchema
} from './stream-json.ts';
import { qwenTranscriptTool } from './tool-fields.ts';
import { qwenToolRuns } from './tool-runs.ts';

export type QwenObservationMessage = QwenStreamJsonLine;
type QwenTranscriptMessage = Extract<QwenObservationMessage, { type: 'assistant' | 'user' }>;
type QwenResultMessage = QwenStreamJsonResult;
type QwenStreamEventMessage = Extract<QwenObservationMessage, { type: 'stream_event' }>;
type QwenSystemMessage = Extract<QwenObservationMessage, { type: 'system' }>;

export function isQwenObservationMessage(record: Record<string, unknown>): record is QwenObservationMessage {
  return qwenStreamJsonLineSchema.safeParse(record).success;
}

function isQwenResultMessage(record: QwenObservationMessage): record is QwenResultMessage {
  return record.type === 'result';
}

function isQwenTranscriptMessage(record: QwenObservationMessage): record is QwenTranscriptMessage {
  return record.type === 'assistant' || record.type === 'user';
}

function isQwenStreamEventMessage(record: QwenObservationMessage): record is QwenStreamEventMessage {
  return record.type === 'stream_event';
}

function isQwenSystemMessage(record: QwenObservationMessage): record is QwenSystemMessage {
  return record.type === 'system';
}

function qwenResultText(record: QwenResultMessage): string {
  return record.result ?? record.error?.message ?? resultMarkerText(record);
}

function qwenContentEvents(args: {
  id: string;
  content: string | QwenStreamJsonContentBlock[];
  recordIndex: number;
  providerEventType: string;
  raw: unknown;
  textRole: Extract<ObservationRole, 'agent' | 'user'>;
}): MeshAgentObservationEvent[] {
  if (typeof args.content === 'string') {
    return observation({
      id: `${args.id}:json:${args.recordIndex}:message`,
      role: args.textRole,
      text: args.content,
      source: 'qwen-code-sdk',
      providerEventType: args.providerEventType,
      raw: args.raw
    });
  }
  if (!Array.isArray(args.content)) return [];
  return args.content.flatMap((part, partIndex) => {
    if (!part || typeof part !== 'object' || Array.isArray(part)) return [];
    const item = part;
    if (item.type === 'text') {
      return observation({
        id: `${args.id}:json:${args.recordIndex}:message:${partIndex}`,
        role: args.textRole,
        text: item.text,
        source: 'qwen-code-sdk',
        providerEventType: args.providerEventType,
        raw: args.raw
      });
    }
    if (item.type === 'thinking') {
      return thinkingObservation({
        id: `${args.id}:json:${args.recordIndex}:thinking:${partIndex}`,
        text: item.thinking,
        source: 'qwen-code-sdk',
        providerEventType: String(item.type),
        raw: args.raw
      });
    }
    if (item.type === 'tool_use') {
      const tool = item.name;
      const input = item.input;
      const inputText = input === undefined ? '' : ` ${typeof input === 'string' ? input : JSON.stringify(input)}`;
      return observation({
        id: `${args.id}:json:${args.recordIndex}:tool:${partIndex}`,
        role: 'tool',
        text: `Tool call ${tool}${inputText}`,
        source: 'qwen-code-sdk',
        providerEventType: args.providerEventType,
        tool: {
          name: tool,
          callId: item.id,
          ...(input === undefined ? {} : { input })
        },
        raw: args.raw
      });
    }
    if (item.type === 'tool_result') {
      return observation({
        id: `${args.id}:json:${args.recordIndex}:tool-result:${partIndex}`,
        role: 'tool',
        text: rawTextValue(item.content) ?? JSON.stringify(item.content ?? item),
        source: 'qwen-code-sdk',
        providerEventType: args.providerEventType,
        tool: {
          callId: item.tool_use_id,
          status: item.is_error === true ? 'failed' : 'completed'
        },
        raw: args.raw
      });
    }
    return [];
  });
}

export function qwenRecordEvents(
  id: string,
  record: QwenObservationMessage,
  recordIndex: number
): MeshAgentObservationEvent[] {
  const base = recordIndex === 0 ? id : `${id}:json:${recordIndex}`;
  if (isQwenResultMessage(record)) {
    const subtype = record.subtype;
    return [
      ...observation({
        id: `${base}:result`,
        role: record.is_error ? 'system' : 'agent',
        text: qwenResultText(record),
        source: 'qwen-code-sdk',
        providerEventType: record.is_error && subtype ? subtype : 'result',
        turnEndReason: record.is_error ? 'error' : turnEndReasonFromStopValue(subtype),
        raw: record
      }),
      ...permissionDenialEvents(
        id,
        record.permission_denials,
        'qwen-code-sdk',
        recordIndex === 0 ? undefined : recordIndex
      )
    ];
  }
  if (isQwenTranscriptMessage(record)) {
    const content = record.message.content;
    return qwenContentEvents({
      id,
      content,
      recordIndex,
      providerEventType: record.type,
      raw: record,
      textRole: record.type === 'user' ? 'user' : 'agent'
    });
  }
  if (isQwenStreamEventMessage(record)) {
    const event = record.event;
    if (!event || typeof event !== 'object' || Array.isArray(event)) return [];
    const e = event;
    const delta = e.delta;
    if (e.type === 'content_block_delta' && delta && typeof delta === 'object' && !Array.isArray(delta)) {
      const d = delta as Record<string, unknown>;
      if (d.type === 'thinking_delta') {
        return thinkingObservation({
          id: `${id}:json:${recordIndex}:thinking-delta`,
          text: rawTextValue(d.thinking),
          source: 'qwen-code-sdk',
          providerEventType: 'thinking_delta',
          raw: record,
          preserveWhitespace: true
        });
      }
      const text = d.type === 'input_json_delta' ? rawTextValue(d.partial_json) : rawTextValue(d.text);
      const role = d.type === 'input_json_delta' ? 'tool' : 'agent';
      return observation({
        id: `${id}:json:${recordIndex}:delta`,
        role,
        text,
        source: 'qwen-code-sdk',
        providerEventType: String(e.type),
        raw: record,
        preserveWhitespace: true
      });
    }
    if (e.type === 'content_block_start') {
      const block = e.content_block;
      if (block && typeof block === 'object' && !Array.isArray(block)) {
        const b = block as Record<string, unknown>;
        if (b.type === 'tool_use') {
          return observation({
            id: `${id}:json:${recordIndex}:tool-start`,
            role: 'tool',
            text: `Tool call ${textValue(b.name) ?? 'tool'}`,
            source: 'qwen-code-sdk',
            providerEventType: String(e.type),
            tool: {
              name: textValue(b.name) ?? 'tool',
              ...(textValue(b.id) ? { callId: textValue(b.id) } : {})
            },
            raw: record
          });
        }
      }
    }
  }
  if (isQwenSystemMessage(record)) {
    return observation({
      id: `${id}:json:${recordIndex}:system`,
      role: 'system',
      text: record.subtype,
      source: 'qwen-code-sdk',
      providerEventType: 'system',
      raw: record
    });
  }
  return [];
}

function qwenHistoryEntries(entries: MeshAgentObservationJsonRecordEntry[]): MeshAgentObservationJsonRecordEntry[] {
  return entries.filter((entry) => entry.record.type !== 'stream_event');
}

export const qwenObservationProjection = {
  checkpoint: (event: MeshAgentObservationEvent) => textValue(recordValue(event.provenance.rawEvents[0])?.uuid),
  identity: (event: MeshAgentObservationEvent) => textValue(recordValue(event.provenance.rawEvents[0])?.uuid),
  eventEntries: qwenHistoryEntries,
  classifyActivity: classifyObservationActivity,
  toolCategory: toolCategoryByName('shell', ['Bash', 'run_shell_command', 'shell']),
  toolFields: qwenTranscriptTool,
  toolRuns: qwenToolRuns,
  isStreamingFragment: isStreamingObservationFragment,
  recordProjectors: [
    {
      supports: isQwenObservationMessage,
      parse: ({ id, record, recordIndex }) =>
        isQwenObservationMessage(record) ? qwenRecordEvents(id, record, recordIndex) : []
    }
  ]
} satisfies MeshAgentObservationProjector;
