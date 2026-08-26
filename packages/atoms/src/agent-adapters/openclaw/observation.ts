import type { AgentObservationEvent, MeshAgentObservationEvent } from '@monad/protocol';
import type {
  MeshAgentObservationJsonRecordEntry,
  MeshAgentObservationProjector,
  MeshAgentObservationToolRun,
  ObservationRole
} from '../shared/observation/observation-projection.ts';

import {
  classifyObservationActivity,
  isStreamingObservationFragment,
  normalizedMcpToolOutput,
  observation,
  providerEpochMsTimestamp,
  providerIsoTimestamp,
  rawTextValue,
  toolCategoryByName,
  turnEndReasonFromStopValue
} from '../shared/observation/observation-projection.ts';
import {
  type OpenClawContent,
  type OpenClawTranscriptMessage,
  parseOpenClawObservationRecord
} from './observation-wire.ts';
import { pairOpenClawToolRuns } from './tool-runs.ts';

type OpenClawMessageGroup = {
  key: string;
  deltas: string[];
  assistantText?: string;
  finalText?: string;
  finalContent?: OpenClawContent[];
  createdAt?: string;
  raw: Record<string, unknown>[];
};

function openClawCreatedAt(timestamp: string | number | undefined): string | undefined {
  return (
    (typeof timestamp === 'string' ? providerIsoTimestamp(timestamp) : undefined) ??
    (typeof timestamp === 'number' ? providerEpochMsTimestamp(timestamp) : undefined)
  );
}

function textFromContent(content: unknown): string | undefined {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return undefined;
  const text = content
    .map((part) => {
      if (!part || typeof part !== 'object' || Array.isArray(part)) return '';
      const item = part as Record<string, unknown>;
      return item.type === 'text' && typeof item.text === 'string' ? item.text : '';
    })
    .join('');
  return text.trim() ? text : undefined;
}

function recordContent(content: OpenClawTranscriptMessage['content']): OpenClawContent[] {
  return Array.isArray(content) ? content : [];
}

function roleFromOpenClawMessage(record: OpenClawTranscriptMessage): ObservationRole {
  if (record.role === 'user') return 'user';
  if (record.role === 'system') return 'system';
  if (record.role === 'toolResult') return 'tool';
  return 'agent';
}

export function openClawRecordEvents(
  id: string,
  record: Record<string, unknown>,
  recordIndex: number
): MeshAgentObservationEvent[] {
  const parsed = parseOpenClawObservationRecord(record);
  if (!parsed) return [];
  if (parsed.source === 'agent') {
    const payload = parsed.record.payload;
    const data = payload.data;
    const createdAt = openClawCreatedAt(payload.ts);
    const stream = payload.stream;
    const phase = data.phase;
    if (stream === 'lifecycle' && phase === 'start') {
      return observation({
        id: `${id}:json:${recordIndex}:turn-start`,
        role: 'system',
        text: 'Message started',
        source: 'unknown',
        providerEventType: 'turn-start',
        createdAt,
        raw: record
      });
    }
    if (stream === 'lifecycle' && (phase === 'end' || phase === 'error' || phase === 'aborted')) {
      return observation({
        id: `${id}:json:${recordIndex}:turn-end`,
        role: 'system',
        text: data.error ?? (phase === 'end' ? 'complete' : phase),
        source: 'unknown',
        providerEventType: 'turn-end',
        createdAt,
        turnEndReason: turnEndReasonFromStopValue(data.status, phase),
        raw: record
      });
    }
    // Tool activity travels on the `item` stream (`kind:'tool'`, phase start/end) with the SAME
    // toolCallId the transcript's toolCall blocks carry — this is the only live tool signal the
    // gateway emits; `chat final` content strips its toolCall blocks.
    if (stream === 'item' && data.kind === 'tool') {
      const phase = data.phase;
      const name = data.name ?? 'tool';
      const callId = data.toolCallId;
      const title = data.title ?? name;
      const startedAt = data.startedAt;
      const endedAt = data.endedAt;
      if (phase === 'start') {
        return observation({
          id: `${id}:json:${recordIndex}:tool-call`,
          role: 'tool',
          text: `Tool call ${title}`,
          source: 'unknown',
          providerEventType: 'tool_call',
          createdAt: providerEpochMsTimestamp(startedAt) ?? createdAt,
          hasContent: false,
          tool: {
            name,
            ...(callId ? { callId } : {}),
            status: data.status ?? 'running'
          },
          raw: record
        });
      }
      if (phase === 'end') {
        const error = data.error;
        return observation({
          id: `${id}:json:${recordIndex}:tool-result`,
          role: 'tool',
          text: error ?? title,
          source: 'unknown',
          providerEventType: 'tool_result',
          createdAt: providerEpochMsTimestamp(endedAt ?? startedAt) ?? createdAt,
          hasContent: error !== undefined,
          tool: {
            name,
            ...(callId ? { callId } : {}),
            status: data.status ?? (error ? 'failed' : 'completed'),
            ...(error === undefined ? {} : { output: error }),
            ...(startedAt !== undefined && endedAt !== undefined && endedAt >= startedAt
              ? { durationMs: endedAt - startedAt }
              : {})
          },
          raw: record
        });
      }
      return [];
    }
    if (stream === 'reasoning' || stream === 'thinking') {
      return observation({
        id: `${id}:json:${recordIndex}:reasoning`,
        role: 'agent',
        text: data.delta ?? data.text,
        source: 'unknown',
        providerEventType: `${stream}.delta`,
        createdAt,
        raw: record,
        preserveWhitespace: true
      });
    }
    return [];
  }
  if (parsed.source === 'chat') return [];
  const providerMessage = parsed.source === 'transcript-envelope' ? parsed.record.message : parsed.record;
  const recordTimestamp = parsed.source === 'transcript-envelope' ? parsed.record.timestamp : undefined;
  const messageCreatedAt = openClawCreatedAt(recordTimestamp ?? providerMessage.timestamp);
  const content = recordContent(providerMessage.content);
  if (providerMessage.role === 'toolResult') {
    return observation({
      id: `${id}:json:${recordIndex}:tool-result`,
      role: 'tool',
      text: textFromContent(providerMessage.content) ?? rawTextValue(providerMessage.text),
      source: 'unknown',
      providerEventType: 'tool_result',
      createdAt: messageCreatedAt,
      tool: {
        ...(providerMessage.toolName ? { name: providerMessage.toolName } : {}),
        ...(providerMessage.toolCallId ? { callId: providerMessage.toolCallId } : {}),
        ...(providerMessage.content === undefined
          ? {}
          : { output: normalizedMcpToolOutput(textFromContent(providerMessage.content) ?? providerMessage.content) }),
        status: providerMessage.isError === true ? 'failed' : 'completed'
      },
      raw: providerMessage
    });
  }
  const reasoningText = content
    .map((item) => (item.type === 'reasoning' ? item.text : item.type === 'thinking' ? item.thinking : ''))
    .join('');
  const toolCalls = content.flatMap((item, partIndex) => {
    if (item.type !== 'toolCall') return [];
    const name = item.name;
    const input = item.arguments;
    const callId =
      typeof item.id === 'string' ? item.id : typeof item.toolCallId === 'string' ? item.toolCallId : undefined;
    return observation({
      id: `${id}:json:${recordIndex}:tool-call:${partIndex}`,
      role: 'tool',
      text: `Tool call ${name}${input === undefined ? '' : ` ${JSON.stringify(input)}`}`,
      source: 'unknown',
      providerEventType: 'tool_call',
      createdAt: messageCreatedAt,
      tool: {
        name,
        callId,
        ...(input === undefined ? {} : { input })
      },
      raw: item
    });
  });
  const reasoning = observation({
    id: `${id}:json:${recordIndex}:reasoning`,
    role: 'agent',
    text: reasoningText,
    source: 'unknown',
    providerEventType: 'reasoning',
    createdAt: messageCreatedAt,
    raw: record
  });
  const message = observation({
    id: `${id}:json:${recordIndex}:message`,
    role: roleFromOpenClawMessage(providerMessage),
    text: textFromContent(providerMessage.content) ?? providerMessage.text,
    source: 'unknown',
    providerEventType: 'message',
    createdAt: messageCreatedAt,
    raw: record
  });
  return [...reasoning, ...toolCalls, ...message];
}

function openClawMessageGroup(
  record: Record<string, unknown>
): { key: string; state: OpenClawMessageGroup } | undefined {
  const parsed = parseOpenClawObservationRecord(record);
  if (!parsed || (parsed.source !== 'agent' && parsed.source !== 'chat')) return undefined;
  if (parsed.source === 'agent' && parsed.record.payload.stream !== 'assistant') {
    return undefined;
  }
  const key = parsed.record.payload.runId;
  return { key, state: { key, deltas: [], raw: [] } };
}

function openClawToolRuns(events: readonly AgentObservationEvent[]): MeshAgentObservationToolRun[] {
  return pairOpenClawToolRuns(events).map((run) => {
    const result = run.result;
    if (!result?.tool || result.tool.durationMs !== undefined || run.call.tool?.durationMs !== undefined) return run;
    const startedAt = run.call.at ? Date.parse(run.call.at) : Number.NaN;
    const completedAt = result.at ? Date.parse(result.at) : Number.NaN;
    if (!Number.isFinite(startedAt) || !Number.isFinite(completedAt) || completedAt < startedAt) return run;
    return {
      ...run,
      result: { ...result, tool: { ...result.tool, durationMs: completedAt - startedAt } }
    };
  });
}

export const openClawObservationProjection = {
  classifyActivity: classifyObservationActivity,
  toolCategory: toolCategoryByName('shell', ['exec', 'shell']),
  toolRuns: openClawToolRuns,
  eventEntries: (entries: MeshAgentObservationJsonRecordEntry[], context?: { providerSessionRef?: string }) =>
    entries.filter(({ record }) => {
      const parsed = parseOpenClawObservationRecord(record);
      if (!parsed) return true;
      if (parsed.source === 'transcript' || parsed.source === 'transcript-envelope') return true;
      const sessionKey = parsed.record.payload.sessionKey;
      if (context?.providerSessionRef && sessionKey && sessionKey !== context.providerSessionRef) return false;
      if (parsed.source === 'chat') {
        const payload = parsed.record.payload;
        return payload.state === 'delta' || payload.state === 'final' || payload.state === 'error';
      }
      const payload = parsed.record.payload;
      const stream = payload.stream;
      const phase = payload.data.phase;
      if (
        (stream === 'lifecycle' &&
          (phase === 'start' || phase === 'end' || phase === 'error' || phase === 'aborted')) ||
        stream === 'reasoning' ||
        stream === 'thinking' ||
        stream === 'assistant'
      )
        return true;
      if (stream === 'item') return payload.data.kind === 'tool';
      return false;
    }),
  isStreamingFragment: isStreamingObservationFragment,
  mergeStreamingRun: (events: MeshAgentObservationEvent[]) => {
    const first = events[0];
    const latest = events.at(-1);
    if (
      !first ||
      !latest ||
      (first.providerEventType !== 'reasoning.delta' && first.providerEventType !== 'thinking.delta')
    )
      return undefined;
    const startedAt = first.createdAt ? Date.parse(first.createdAt) : Number.NaN;
    const endedAt = latest.createdAt ? Date.parse(latest.createdAt) : Number.NaN;
    return {
      ...first,
      text: events.map((event) => event.text).join(''),
      ...(Number.isFinite(startedAt) && Number.isFinite(endedAt) && endedAt >= startedAt
        ? { durationMs: endedAt - startedAt }
        : {}),
      provenance: { rawEvents: events.flatMap((event) => event.provenance.rawEvents) }
    };
  },
  messageGroup: {
    append(group, entry) {
      const state = group as OpenClawMessageGroup;
      const parsed = parseOpenClawObservationRecord(entry.record);
      if (!parsed || (parsed.source !== 'agent' && parsed.source !== 'chat')) return;
      state.raw.push(entry.record);
      if (parsed.source === 'agent') {
        const payload = parsed.record.payload;
        state.createdAt = openClawCreatedAt(payload.ts) ?? state.createdAt;
        if (payload.stream !== 'assistant') return;
        if (payload.data.text) state.assistantText = payload.data.text;
        else if (payload.data.delta) state.deltas.push(payload.data.delta);
        return;
      }
      const payload = parsed.record.payload;
      state.createdAt = openClawCreatedAt(payload.message?.timestamp ?? payload.ts) ?? state.createdAt;
      if (payload.state === 'delta' && payload.deltaText) state.deltas.push(payload.deltaText);
      if (payload.state === 'final' || payload.state === 'error') {
        state.finalText = textFromContent(payload.message?.content) ?? payload.errorMessage;
        state.finalContent = recordContent(payload.message?.content);
      }
    },
    create(record) {
      return openClawMessageGroup(record);
    },
    render(id, group) {
      const state = group as OpenClawMessageGroup;
      // The gateway's `chat final` message carries the same Anthropic-style content-block array the
      // transcript stores — thinking and toolCall blocks included. Emitting only the text here left
      // the live plane without tool cards entirely; they appeared only when the transcript page was
      // folded in, i.e. "loading earlier events" back-filled the NEWEST turn's cards.
      const content = state.finalContent ?? [];
      const thinkingText = content
        .map((item) => (item.type === 'reasoning' ? item.text : item.type === 'thinking' ? item.thinking : ''))
        .join('');
      const reasoning = thinkingText
        ? observation({
            id: `${id}:chat:${state.key}:reasoning`,
            role: 'agent' as const,
            text: thinkingText,
            source: 'unknown' as const,
            providerEventType: 'reasoning',
            createdAt: state.createdAt,
            rawEvents: state.raw,
            preserveWhitespace: true
          })
        : [];
      const toolCalls = content.flatMap((item, partIndex) => {
        if (item.type !== 'toolCall') return [];
        const name = item.name;
        const input = item.arguments;
        const callId =
          typeof item.id === 'string' ? item.id : typeof item.toolCallId === 'string' ? item.toolCallId : undefined;
        return observation({
          id: `${id}:chat:${state.key}:tool-call:${partIndex}`,
          role: 'tool' as const,
          text: `Tool call ${name}${input === undefined ? '' : ` ${JSON.stringify(input)}`}`,
          source: 'unknown' as const,
          providerEventType: 'tool_call',
          createdAt: state.createdAt,
          tool: {
            name,
            callId,
            ...(input === undefined ? {} : { input })
          },
          raw: item
        });
      });
      const message = observation({
        id: `${id}:chat:${state.key}:message`,
        role: 'agent',
        text: state.finalText ?? state.assistantText ?? state.deltas.join(''),
        source: 'unknown',
        providerEventType: state.finalText === undefined ? 'message.delta' : 'message',
        createdAt: state.createdAt,
        rawEvents: state.raw,
        preserveWhitespace: true
      });
      return [...reasoning, ...toolCalls, ...message];
    }
  },
  recordProjectors: [
    {
      supports: (record) => parseOpenClawObservationRecord(record) !== undefined,
      parse: ({ id, record, recordIndex }) => openClawRecordEvents(id, record, recordIndex)
    }
  ]
} satisfies MeshAgentObservationProjector;
