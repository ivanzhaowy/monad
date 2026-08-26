import type { MeshAgentObservationEvent } from '@monad/protocol';
import type {
  MeshAgentObservationJsonRecordEntry,
  MeshAgentObservationProjector
} from '../shared/observation/observation-projection.ts';

import {
  classifyObservationActivity,
  isStreamingObservationFragment,
  observation,
  providerIsoTimestamp,
  toolCategoryByName,
  turnEndReasonFromStopValue
} from '../shared/observation/observation-projection.ts';
import { type GeminiStreamJsonEvent, geminiStreamJsonEventSchema } from './stream-json.ts';
import { geminiToolRuns } from './tool-runs.ts';

export function geminiRecordEvents(
  id: string,
  record: Record<string, unknown>,
  recordIndex: number
): MeshAgentObservationEvent[] {
  const parsed = geminiStreamJsonEventSchema.safeParse(record);
  if (!parsed.success) return [];
  const event: GeminiStreamJsonEvent = parsed.data;
  const createdAt = providerIsoTimestamp(event.timestamp);
  if (event.type === 'message') {
    return observation({
      id: `${id}:json:${recordIndex}:message`,
      role: event.role === 'user' ? 'user' : 'agent',
      text: event.content,
      source: 'gemini-cli',
      providerEventType: 'message',
      createdAt,
      raw: record
    });
  }
  if (event.type === 'tool_use') {
    const tool = event.tool_name ?? 'tool';
    const input = event.parameters;
    const inputText = input === undefined ? '' : ` ${typeof input === 'string' ? input : JSON.stringify(input)}`;
    return observation({
      id: `${id}:json:${recordIndex}:tool-use`,
      role: 'tool',
      text: `Tool call ${tool}${inputText}`,
      source: 'gemini-cli',
      providerEventType: 'tool_use',
      createdAt,
      tool: {
        name: tool,
        ...(event.tool_id === undefined ? {} : { callId: String(event.tool_id) }),
        ...(input === undefined ? {} : { input }),
        status: 'running'
      },
      raw: record
    });
  }
  if (event.type === 'tool_result') {
    const output = event.output ?? event.error?.message;
    return observation({
      id: `${id}:json:${recordIndex}:tool-result`,
      role: 'tool',
      text: output,
      source: 'gemini-cli',
      providerEventType: 'tool_result',
      createdAt,
      tool: {
        ...(event.tool_id === undefined ? {} : { callId: String(event.tool_id) }),
        ...(output === undefined ? {} : { output }),
        status: event.status === 'error' ? 'failed' : 'completed'
      },
      raw: record
    });
  }
  if (event.type === 'error') {
    return observation({
      id: `${id}:json:${recordIndex}:error`,
      role: 'system',
      text: event.message,
      source: 'gemini-cli',
      providerEventType: 'error',
      createdAt,
      turnEndReason: 'error',
      raw: record
    });
  }
  if (event.type === 'result') {
    return observation({
      id: `${id}:json:${recordIndex}:result`,
      role: event.status === 'error' ? 'system' : 'agent',
      text: event.error?.message,
      source: 'gemini-cli',
      providerEventType: 'result',
      createdAt,
      turnEndReason: turnEndReasonFromStopValue(event.status),
      raw: record
    });
  }
  return [];
}

function assistantMessageText(record: Record<string, unknown>): string | undefined {
  const parsed = geminiStreamJsonEventSchema.safeParse(record);
  return parsed.success && parsed.data.type === 'message' && parsed.data.role === 'assistant'
    ? parsed.data.content
    : undefined;
}

function geminiHistoryEntryFromAssistant(
  entry: MeshAgentObservationJsonRecordEntry,
  text: string
): MeshAgentObservationJsonRecordEntry {
  const { delta: _delta, ...record } = entry.record;
  const foldedRecord = { ...record, content: text };
  return { ...entry, record: foldedRecord, raw: JSON.stringify(foldedRecord) };
}

function geminiHistoryEntries(entries: MeshAgentObservationJsonRecordEntry[]): MeshAgentObservationJsonRecordEntry[] {
  const folded: MeshAgentObservationJsonRecordEntry[] = [];
  let pendingEntry: MeshAgentObservationJsonRecordEntry | undefined;
  let pendingText = '';

  const flushAssistant = () => {
    if (!pendingEntry || pendingText.length === 0) return;
    folded.push(geminiHistoryEntryFromAssistant(pendingEntry, pendingText));
    pendingEntry = undefined;
    pendingText = '';
  };

  for (const entry of entries) {
    const assistantText = assistantMessageText(entry.record);
    if (assistantText !== undefined) {
      pendingEntry = entry;
      pendingText += assistantText;
      continue;
    }

    if (entry.record.type === 'message' && entry.record.role === 'user') {
      flushAssistant();
      continue;
    }

    if (entry.record.type === 'init') continue;
    if (entry.record.type === 'result') {
      flushAssistant();
      continue;
    }

    flushAssistant();
    folded.push(entry);
  }
  flushAssistant();
  return folded;
}

export const geminiObservationProjection = {
  eventEntries: geminiHistoryEntries,
  classifyActivity: classifyObservationActivity,
  toolCategory: toolCategoryByName('shell', ['run_shell_command', 'shell']),
  toolRuns: geminiToolRuns,
  isStreamingFragment: isStreamingObservationFragment,
  recordProjectors: [{ parse: ({ id, record, recordIndex }) => geminiRecordEvents(id, record, recordIndex) }]
} satisfies MeshAgentObservationProjector;
