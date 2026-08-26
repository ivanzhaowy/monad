import type { MeshAgentObservationEvent } from '@monad/protocol';
import type { MeshAgentObservationProjector, ObservationRole } from '../shared/observation/observation-projection.ts';

import {
  classifyObservationActivity,
  compactJson,
  isStreamingObservationFragment,
  normalizedMcpToolOutput,
  observation,
  providerEpochSecondsTimestamp,
  providerIsoTimestamp,
  rawTextValue,
  toolCategoryByName,
  turnEndReasonFromStopValue
} from '../shared/observation/observation-projection.ts';
import {
  type HermesGatewayEvent,
  type HermesObservationRecord,
  type HermesTranscriptMessage,
  parseHermesObservationRecord
} from './observation-wire.ts';
import { hermesToolRuns } from './tool-runs.ts';

function roleFromHermesMessage(record: HermesTranscriptMessage): ObservationRole {
  if (record.role === 'user') return 'user';
  if (record.role === 'system') return 'system';
  if (record.role === 'tool') return 'tool';
  return 'agent';
}

function textFromContent(content: unknown): string | undefined {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return undefined;
  const text = content
    .map((part) => {
      if (!part || typeof part !== 'object' || Array.isArray(part)) return '';
      const item = part as Record<string, unknown>;
      if (item.type === 'text' && typeof item.text === 'string') return item.text;
      return '';
    })
    .join('');
  return text.trim() ? text : undefined;
}

function hermesCreatedAt(record: HermesObservationRecord): string | undefined {
  const timestamp = record.timestamp;
  return (
    (typeof timestamp === 'string' ? providerIsoTimestamp(timestamp) : undefined) ??
    (typeof timestamp === 'number' ? providerEpochSecondsTimestamp(timestamp) : undefined)
  );
}

function hermesRecordIdentity(record: HermesObservationRecord, recordIndex: number): string {
  return record.id === undefined ? `index-${recordIndex}` : String(record.id);
}

function toolCallEvents(
  id: string,
  record: HermesTranscriptMessage,
  recordIdentity: string,
  createdAt: string | undefined
): MeshAgentObservationEvent[] {
  const calls = Array.isArray(record.tool_calls) ? record.tool_calls : [];
  return calls.flatMap((call, callIndex) => {
    if (!call || typeof call !== 'object' || Array.isArray(call)) return [];
    const item = call;
    const name = item.function.name;
    const rawArgs = item.function.arguments;
    const args = rawArgs === '' ? undefined : rawArgs;
    const callId = item.id;
    const argsText = args === undefined ? '' : ` ${compactJson(args) ?? String(args)}`;
    return observation({
      id: `${id}:json:${recordIdentity}:tool-call:${callIndex}`,
      role: 'tool',
      text: `Tool call ${name}${argsText}`,
      source: 'unknown',
      providerEventType: 'tool_call',
      createdAt,
      tool: { name, ...(callId ? { callId } : {}), ...(args === undefined ? {} : { input: args }) },
      rawEvents: [item, record]
    });
  });
}

function gatewayToolEvent(
  id: string,
  params: Extract<HermesGatewayEvent['params'], { type: 'tool.start' | 'tool.complete' }>,
  raw: unknown,
  recordIdentity: string,
  eventType: 'tool.start' | 'tool.complete',
  createdAt: string | undefined
): MeshAgentObservationEvent[] {
  const payload = params.payload;
  const name = payload.name;
  const callId = payload.tool_id;
  const rawInput = payload.args ?? payload.context;
  // The gateway sends `args: ""` for a no-argument call; an empty string is not an input.
  const input = rawInput === '' ? undefined : rawInput;
  const output = normalizedMcpToolOutput(payload.result);
  const durationS = payload.duration_s;
  const detail = eventType === 'tool.start' ? input : output;
  return observation({
    id: `${id}:json:${recordIdentity}:${eventType}`,
    role: 'tool',
    text: `${eventType === 'tool.start' ? 'Tool call' : 'Tool result'} ${name}${
      detail === undefined ? '' : ` ${compactJson(detail) ?? String(detail)}`
    }`,
    source: 'unknown',
    providerEventType: eventType === 'tool.start' ? 'tool_call' : 'tool_result',
    createdAt,
    tool: {
      name,
      ...(callId ? { callId } : {}),
      ...(input === undefined ? {} : { input }),
      ...(output === undefined ? {} : { output }),
      ...(durationS === undefined ? {} : { durationMs: Math.round(durationS * 1000) }),
      status: eventType === 'tool.start' ? 'running' : 'completed'
    },
    rawEvents: [payload, raw]
  });
}

export function hermesRecordEvents(
  id: string,
  record: Record<string, unknown>,
  recordIndex: number
): MeshAgentObservationEvent[] {
  const parsed = parseHermesObservationRecord(record);
  if (!parsed) return [];
  const observationRecord = parsed.record;
  const createdAt = hermesCreatedAt(observationRecord);
  const recordIdentity = hermesRecordIdentity(observationRecord, recordIndex);
  if (parsed.source === 'gateway') {
    const gateway = parsed.record;
    switch (gateway.params.type) {
      case 'message.start':
        return observation({
          id: `${id}:json:${recordIdentity}:turn-start`,
          role: 'system',
          text: 'Message started',
          source: 'unknown',
          providerEventType: 'turn-start',
          createdAt,
          raw: record
        });
      case 'reasoning.delta':
        return observation({
          id: `${id}:json:${recordIdentity}:reasoning`,
          role: 'agent',
          text: gateway.params.payload.text,
          source: 'unknown',
          providerEventType: 'reasoning.delta',
          createdAt,
          raw: record,
          preserveWhitespace: true
        });
      case 'message.delta':
        return observation({
          id: `${id}:json:${recordIdentity}:message`,
          role: 'agent',
          text: gateway.params.payload.text,
          source: 'unknown',
          providerEventType: 'message.delta',
          createdAt,
          raw: record,
          preserveWhitespace: true
        });
      case 'tool.start':
      case 'tool.complete':
        return gatewayToolEvent(id, gateway.params, record, recordIdentity, gateway.params.type, createdAt);
      case 'message.complete':
        return observation({
          id: `${id}:json:${recordIdentity}:turn-end`,
          role: 'system',
          text: gateway.params.payload.status ?? 'complete',
          source: 'unknown',
          providerEventType: 'turn-end',
          createdAt,
          turnEndReason: turnEndReasonFromStopValue(gateway.params.payload.status),
          raw: record
        });
      default:
        return [];
    }
  }
  const transcript = parsed.record;

  const reasoningText = transcript.reasoning_content ?? undefined;
  const reasoning = observation({
    id: `${id}:json:${recordIdentity}:reasoning`,
    role: 'agent',
    text: reasoningText,
    source: 'unknown',
    providerEventType: 'reasoning',
    createdAt,
    raw: record
  });
  const contentRole = roleFromHermesMessage(transcript);
  const contentText =
    textFromContent(transcript.content) ?? (contentRole === 'tool' ? rawTextValue(transcript.content) : undefined);
  const content = observation({
    id: `${id}:json:${recordIdentity}:message`,
    role: contentRole,
    text: contentText,
    source: 'unknown',
    providerEventType: transcript.role === 'tool' ? 'tool_result' : 'message',
    createdAt,
    ...(contentRole === 'tool'
      ? {
          tool: {
            ...(transcript.tool_name ? { name: transcript.tool_name } : {}),
            ...(transcript.tool_call_id ? { callId: transcript.tool_call_id } : {}),
            // The transcript stores the result payload as the row's content; surface the
            // de-enveloped payload as the tool output so consumers never parse transport wrappers.
            ...(contentText === undefined ? {} : { output: normalizedMcpToolOutput(contentText) })
          }
        }
      : {}),
    raw: record
  });
  return [...reasoning, ...content, ...toolCallEvents(id, transcript, recordIdentity, createdAt)];
}

export const hermesObservationProjection = {
  classifyActivity: classifyObservationActivity,
  dedupeIdentity: (event) => {
    const parsedRecords = event.provenance.rawEvents.flatMap((raw) => {
      const parsed = parseHermesObservationRecord(raw);
      return parsed ? [parsed] : [];
    });
    const callId = parsedRecords
      .map((parsed) =>
        parsed.source === 'gateway'
          ? parsed.record.params.type === 'tool.start' || parsed.record.params.type === 'tool.complete'
            ? parsed.record.params.payload.tool_id
            : undefined
          : parsed.record.tool_call_id
      )
      .find(Boolean);
    if (callId) return callId;
    return parsedRecords.some((parsed) => parsed.source === 'gateway') ? event.id : undefined;
  },
  toolCategory: toolCategoryByName('shell', ['terminal', 'shell', 'bash', 'exec']),
  toolRuns: hermesToolRuns,
  eventEntries: (entries) =>
    entries.filter(({ record }) => {
      const parsed = parseHermesObservationRecord(record);
      if (!parsed || parsed.source === 'transcript') return true;
      return !['thinking.delta', 'reasoning.available', 'sessions.changed', 'session.usage'].includes(
        parsed.record.params.type
      );
    }),
  isStreamingFragment: isStreamingObservationFragment,
  recordProjectors: [
    {
      supports: (record) => parseHermesObservationRecord(record) !== undefined,
      parse: ({ id, record, recordIndex }) => hermesRecordEvents(id, record, recordIndex)
    }
  ]
} satisfies MeshAgentObservationProjector;
