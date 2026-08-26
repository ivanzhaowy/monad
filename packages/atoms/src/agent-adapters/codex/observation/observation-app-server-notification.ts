import type { MeshAgentObservationEvent } from '@monad/protocol';
import type { CodexAppServerNotification, CodexAppServerServerRequest } from '../app-server/protocol.ts';
import type { CodexObservationNotification } from './index.ts';

import {
  observation,
  providerEpochMsTimestamp,
  providerEpochSecondsTimestamp,
  textValue,
  thinkingObservation
} from '../../shared/observation/observation-projection.ts';
import {
  codexAppServerToolCallObservation,
  codexAppServerToolResultObservation,
  hasCodexAppServerToolInput,
  hasCodexAppServerToolOutput,
  isCodexAppServerImageViewItem,
  isCodexAppServerToolLikeItem
} from './observation-app-server-tool.ts';
import { codexResponseItem, isCodexObservationResponseItem } from './observation-response-item.ts';

type Notification<M extends CodexAppServerNotification['method']> = Extract<CodexAppServerNotification, { method: M }>;
type ServerRequest<M extends CodexAppServerServerRequest['method']> = Extract<
  CodexAppServerServerRequest,
  { method: M }
>;

function isLegacyCodexAgentMessageItem(item: unknown): item is { type: 'agent_message'; text: string } {
  return (
    !!item &&
    typeof item === 'object' &&
    !Array.isArray(item) &&
    (item as { type?: unknown }).type === 'agent_message' &&
    typeof (item as { text?: unknown }).text === 'string'
  );
}

function notificationParams<M extends CodexAppServerNotification['method']>(
  record: CodexObservationNotification,
  method: M
): Notification<M>['params'] {
  if (record.method !== method) throw new Error(`Expected Codex notification ${method}`);
  return (record as unknown as Notification<M>).params as Notification<M>['params'];
}

function serverRequestParams<M extends CodexAppServerServerRequest['method']>(
  record: CodexObservationNotification,
  method: M
): ServerRequest<M>['params'] {
  if (record.method !== method) throw new Error(`Expected Codex server request ${method}`);
  return (record as unknown as ServerRequest<M>).params as ServerRequest<M>['params'];
}

export function codexAppServerRecordEvents(
  id: string,
  record: CodexObservationNotification,
  recordIndex: number
): MeshAgentObservationEvent[] {
  const method = record.method;
  if (!method) return [];
  if (method === 'thread/started') {
    const { thread } = notificationParams(record, method);
    const cwd = thread?.cwd;
    return observation({
      id: `${id}:json:${recordIndex}:thread-started`,
      role: 'system',
      text: cwd ? `Thread started in ${cwd}` : 'Thread started',
      source: 'codex-app-server',
      providerEventType: method,
      raw: record
    });
  }
  if (method === 'mcpServer/startupStatus/updated') {
    const params = notificationParams(record, method);
    const { name, status } = params;
    const detail = params.error ?? params.failureReason;
    return observation({
      id: `${id}:json:${recordIndex}:mcp-status`,
      projection: 'unknown',
      role: 'system',
      text: detail ? `${name} ${status}: ${detail}` : `${name} ${status}`,
      source: 'codex-app-server',
      providerEventType: method,
      progress: {
        kind: 'mcp-startup',
        servers: [
          {
            name,
            status,
            ...(params.error ? { error: params.error } : {}),
            ...(params.failureReason ? { failureReason: params.failureReason } : {})
          }
        ],
        ...(params.threadId ? { scopeId: params.threadId } : {})
      },
      raw: record
    });
  }
  if (method === 'turn/plan/updated') {
    const params = notificationParams(record, method);
    const steps = params.plan;
    if (steps.length === 0) return [];
    const done = steps.filter((step) => step.status === 'completed').length;
    const active = steps.find((step) => step.status === 'inProgress')?.step;
    return observation({
      id: `${id}:json:${recordIndex}:plan`,
      projection: 'unknown',
      role: 'system',
      text: active ? `Plan ${done}/${steps.length}: ${active}` : `Plan ${done}/${steps.length}`,
      source: 'codex-app-server',
      providerEventType: method,
      progress: {
        kind: 'plan',
        steps: steps as [(typeof steps)[number], ...(typeof steps)[number][]],
        scopeId: params.turnId
      },
      raw: record
    });
  }
  if (method === 'error') {
    const params = notificationParams(record, method);
    const message = params.error.message;
    const detail = params.error.additionalDetails;
    return observation({
      id: `${id}:json:${recordIndex}:error`,
      role: 'system',
      text: message,
      diagnostic: {
        severity: params.willRetry ? 'warning' : 'error',
        message,
        ...(detail ? { detail } : {})
      },
      source: 'codex-app-server',
      providerEventType: method,
      raw: record
    });
  }
  if (method === 'hook/completed') {
    // Hooks run on every turn and almost always succeed; only a failed run is worth a card.
    const { run } = notificationParams(record, method);
    if (run.status === 'completed') return [];
    const name = run.eventName;
    const detail = run.statusMessage ?? `Source: ${run.sourcePath}`;
    return observation({
      id: `${id}:json:${recordIndex}:hook`,
      role: 'system',
      text: `Hook ${name} ${run.status}`,
      diagnostic: {
        severity: 'warning',
        message: `Hook ${name} ${run.status}`,
        ...(detail ? { detail } : {})
      },
      source: 'codex-app-server',
      providerEventType: method,
      raw: record
    });
  }
  if (method === 'rawResponseItem/completed') {
    const { item } = notificationParams(record, method);
    return isCodexObservationResponseItem(item)
      ? codexResponseItem(id, item, recordIndex, 'codex-app-server', record)
      : [];
  }
  if (method === 'account/rateLimits/updated') {
    return observation({
      id: `${id}:json:${recordIndex}:rate-limits`,
      role: 'system',
      text: 'Usage limits updated',
      source: 'codex-app-server',
      providerEventType: method,
      raw: record
    });
  }
  if (method === 'thread/tokenUsage/updated') {
    return observation({
      id: `${id}:json:${recordIndex}:token-usage`,
      role: 'system',
      text: 'Token usage updated',
      source: 'codex-app-server',
      providerEventType: method,
      raw: record
    });
  }
  if (method === 'item/started') {
    const params = notificationParams(record, method);
    const item = params.item as unknown as Record<string, unknown>;
    if (!isCodexAppServerToolLikeItem(item)) return [];
    return codexAppServerToolCallObservation({
      id,
      recordIndex,
      method,
      record,
      item,
      createdAt: providerEpochMsTimestamp(params.startedAtMs)
    });
  }
  if (method === 'item/completed') {
    const params = notificationParams(record, method);
    const item = params.item as unknown as Record<string, unknown>;
    const createdAt = providerEpochMsTimestamp(params.completedAtMs);
    const itemType = textValue(item.type);
    if (itemType === 'contextCompaction') {
      return observation({
        id: `${id}:json:${recordIndex}:context-compaction`,
        role: 'system',
        text: 'Context compacted',
        source: 'codex-app-server',
        providerEventType: 'contextCompaction',
        createdAt,
        raw: record
      });
    }
    if (isLegacyCodexAgentMessageItem(item)) {
      return observation({
        id: `${id}:json:${recordIndex}:agent-message`,
        role: 'agent',
        text: item.text,
        source: 'codex-app-server',
        providerEventType: 'item/agentMessage',
        createdAt,
        raw: record
      });
    }
    if (isCodexObservationResponseItem(item)) {
      const responseItem = codexResponseItem(id, item, recordIndex, 'codex-app-server', record, createdAt);
      if (responseItem.length > 0) return responseItem;
    }
    if (!isCodexAppServerToolLikeItem(item)) return [];
    if (!hasCodexAppServerToolOutput(item) && !isCodexAppServerImageViewItem(item)) {
      return codexAppServerToolCallObservation({ id, recordIndex, method, record, item, createdAt });
    }
    const result = codexAppServerToolResultObservation({ id, recordIndex, method, record, item, createdAt });
    return hasCodexAppServerToolInput(item)
      ? [...codexAppServerToolCallObservation({ id, recordIndex, method, record, item, createdAt }), ...result]
      : result;
  }
  if (method === 'item/commandExecution/outputDelta' || method === 'item/fileChange/outputDelta') {
    const params = notificationParams(record, method);
    return observation({
      id: `${id}:json:${recordIndex}:tool-delta`,
      role: 'tool',
      text: params.delta,
      source: 'codex-app-server',
      providerEventType: method,
      tool: { callId: params.itemId, status: 'running' as const },
      raw: record,
      preserveWhitespace: true
    });
  }
  if (method === 'item/mcpToolCall/progress') {
    const params = notificationParams(record, method);
    return observation({
      id: `${id}:json:${recordIndex}:tool-delta`,
      role: 'tool',
      text: params.message,
      source: 'codex-app-server',
      providerEventType: method,
      tool: { callId: params.itemId, status: 'running' },
      raw: record,
      preserveWhitespace: true
    });
  }
  if (method === 'command/exec/outputDelta') {
    const params = notificationParams(record, method);
    return observation({
      id: `${id}:json:${recordIndex}:tool-delta`,
      role: 'tool',
      text: Buffer.from(params.deltaBase64, 'base64').toString(),
      source: 'codex-app-server',
      providerEventType: method,
      tool: { callId: params.processId, status: 'running' },
      raw: record,
      preserveWhitespace: true
    });
  }
  if (method === 'process/outputDelta') {
    const params = notificationParams(record, method);
    return observation({
      id: `${id}:json:${recordIndex}:tool-delta`,
      role: 'tool',
      text: Buffer.from(params.deltaBase64, 'base64').toString(),
      source: 'codex-app-server',
      providerEventType: method,
      tool: { callId: params.processHandle, status: 'running' },
      raw: record,
      preserveWhitespace: true
    });
  }
  if (method === 'item/agentMessage/delta') {
    const params = notificationParams(record, method);
    return observation({
      id: `${id}:json:${recordIndex}:agent-delta`,
      role: 'agent',
      text: params.delta,
      source: 'codex-app-server',
      providerEventType: method,
      raw: record,
      preserveWhitespace: true
    });
  }
  if (
    method === 'item/reasoning/summaryTextDelta' ||
    method === 'item/reasoning/textDelta' ||
    method === 'item/plan/delta'
  ) {
    const params = notificationParams(record, method);
    return thinkingObservation({
      id: `${id}:json:${recordIndex}:reasoning-delta`,
      text: params.delta,
      source: 'codex-app-server',
      providerEventType: method,
      raw: record,
      preserveWhitespace: true
    });
  }
  if (method === 'turn/diff/updated') {
    // Turn diffs are cumulative snapshots retained by the raw view; item/fileChange owns public edit cards.
    return [];
  }
  if (method === 'turn/started') {
    const { turn } = notificationParams(record, method);
    return observation({
      id: `${id}:json:${recordIndex}:status`,
      role: 'system',
      text: 'Turn started',
      source: 'codex-app-server',
      providerEventType: method,
      createdAt: providerEpochSecondsTimestamp(turn?.startedAt ?? undefined),
      raw: record
    });
  }
  if (method === 'turn/completed') {
    const { turn } = notificationParams(record, method);
    return observation({
      id: `${id}:json:${recordIndex}:status`,
      role: 'system',
      text: 'Turn completed',
      source: 'codex-app-server',
      providerEventType: method,
      createdAt: providerEpochSecondsTimestamp(turn?.completedAt ?? undefined),
      turnEndReason:
        turn?.error || turn?.status === 'failed' ? 'error' : turn?.status === 'interrupted' ? 'aborted' : 'completed',
      raw: record
    });
  }
  if (method === 'thread/status/changed') {
    const { status } = notificationParams(record, method);
    return observation({
      id: `${id}:json:${recordIndex}:status`,
      role: 'system',
      text: status.type,
      source: 'codex-app-server',
      providerEventType: method,
      turnEndReason: status.type === 'idle' ? 'completed' : undefined,
      raw: record
    });
  }
  if (method === 'item/commandExecution/requestApproval') {
    const params = serverRequestParams(record, method);
    return observation({
      id: `${id}:json:${recordIndex}:approval`,
      role: 'tool',
      text: `Approval requested: ${params.command ?? params.reason ?? method}`,
      source: 'codex-app-server',
      providerEventType: method,
      raw: record
    });
  }
  if (method === 'item/fileChange/requestApproval') {
    const params = serverRequestParams(record, method);
    return observation({
      id: `${id}:json:${recordIndex}:approval`,
      role: 'tool',
      text: `Approval requested: ${params.reason ?? params.grantRoot ?? method}`,
      source: 'codex-app-server',
      providerEventType: method,
      raw: record
    });
  }
  return [];
}

const CODEX_LIVE_APP_SERVER_EVENT_METHODS = new Map([
  ['thread.started', 'thread/started'],
  ['turn.started', 'turn/started'],
  ['turn.completed', 'turn/completed'],
  ['thread.status.changed', 'thread/status/changed'],
  ['item.started', 'item/started'],
  ['item.completed', 'item/completed'],
  ['item.agentMessage.delta', 'item/agentMessage/delta'],
  ['item.reasoning.summaryTextDelta', 'item/reasoning/summaryTextDelta'],
  ['item.reasoning.textDelta', 'item/reasoning/textDelta'],
  ['item.plan.delta', 'item/plan/delta'],
  ['item.commandExecution.outputDelta', 'item/commandExecution/outputDelta'],
  ['command.exec.outputDelta', 'command/exec/outputDelta'],
  ['process.outputDelta', 'process/outputDelta'],
  ['item.fileChange.outputDelta', 'item/fileChange/outputDelta'],
  ['item.mcpToolCall.progress', 'item/mcpToolCall/progress'],
  ['turn.diff.updated', 'turn/diff/updated']
]);

export function isCodexLiveAppServerRecord(record: Record<string, unknown>): boolean {
  const type = textValue(record.type);
  return type ? CODEX_LIVE_APP_SERVER_EVENT_METHODS.has(type) : false;
}

export function codexLiveAppServerRecordEvents(
  id: string,
  record: Record<string, unknown>,
  recordIndex: number
): MeshAgentObservationEvent[] {
  const type = textValue(record.type);
  const method = type ? CODEX_LIVE_APP_SERVER_EVENT_METHODS.get(type) : undefined;
  if (!method) return [];
  const { type: _type, ...params } = record;
  return codexAppServerRecordEvents(id, { method, params }, recordIndex);
}
