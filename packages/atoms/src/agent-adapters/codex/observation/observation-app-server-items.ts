import type { MeshAgentObservationEvent } from '@monad/protocol';
import type { CodexAppServerThreadItem, CodexAppServerTurn, CodexAppServerTurnsPage } from '../app-server/protocol.ts';

import {
  numberValue,
  observation,
  providerEpochMsTimestamp,
  recordValue,
  thinkingObservation,
  turnEndReasonFromStopValue
} from '../../shared/observation/observation-projection.ts';
import {
  codexAppServerToolCallObservation,
  codexAppServerToolResultObservation,
  hasCodexAppServerToolInput,
  hasCodexAppServerToolOutput,
  isCodexAppServerToolLikeItem
} from './observation-app-server-tool.ts';
import { codexItemSummary, codexItemText } from './observation-message-group.ts';
import { codexResponseItem, isCodexObservationResponseItem } from './observation-response-item.ts';

const CODEX_THREAD_ITEM_TYPES = new Set<CodexAppServerThreadItem['type']>([
  'userMessage',
  'hookPrompt',
  'agentMessage',
  'plan',
  'reasoning',
  'commandExecution',
  'fileChange',
  'mcpToolCall',
  'dynamicToolCall',
  'collabAgentToolCall',
  'subAgentActivity',
  'webSearch',
  'imageView',
  'sleep',
  'imageGeneration',
  'enteredReviewMode',
  'exitedReviewMode',
  'contextCompaction'
]);

function isCodexAppServerThreadItem(value: unknown): value is CodexAppServerThreadItem {
  const record = recordValue(value);
  return (
    typeof record?.type === 'string' && CODEX_THREAD_ITEM_TYPES.has(record.type as CodexAppServerThreadItem['type'])
  );
}

function codexAppServerItemEvents(args: {
  createdAt?: string;
  id: string;
  record: unknown;
  item: CodexAppServerThreadItem;
  itemIndex?: number;
  recordIndex: number;
}): MeshAgentObservationEvent[] {
  const type = args.item.type;
  const itemIndex = args.itemIndex === undefined ? '' : `:${args.itemIndex}`;
  const createdAt = args.createdAt;
  if (type === 'agentMessage' || type === 'userMessage') {
    return observation({
      id: `${args.id}:json:${args.recordIndex}${itemIndex}:${type}`,
      role: type === 'userMessage' ? 'user' : 'agent',
      text: codexItemText(args.item),
      source: 'codex-app-server',
      providerEventType: `item/${type}`,
      createdAt,
      rawEvents: [args.record, args.item]
    });
  }
  if (type === 'contextCompaction') {
    return observation({
      id: `${args.id}:json:${args.recordIndex}${itemIndex}:context-compaction`,
      role: 'system',
      text: 'Context compacted',
      source: 'codex-app-server',
      providerEventType: 'contextCompaction',
      createdAt,
      raw: args.item
    });
  }
  if (type === 'reasoning') {
    return thinkingObservation({
      id: `${args.id}:json:${args.recordIndex}${itemIndex}:reasoning`,
      text: codexItemText(args.item),
      summary: codexItemSummary(args.item),
      source: 'codex-app-server',
      providerEventType: 'reasoning',
      createdAt,
      raw: args.item
    });
  }
  if (isCodexObservationResponseItem(args.item)) {
    const responseItem = codexResponseItem(
      args.id,
      args.item,
      args.itemIndex ?? args.recordIndex,
      'codex-app-server',
      args.item,
      createdAt
    );
    if (responseItem.length > 0) return responseItem;
  }
  if (!isCodexAppServerToolLikeItem(args.item)) return [];
  const hasInput = hasCodexAppServerToolInput(args.item);
  const hasOutput = hasCodexAppServerToolOutput(args.item);
  if (hasOutput) {
    const result = codexAppServerToolResultObservation({
      id: args.id,
      recordIndex: args.recordIndex,
      itemIndex: args.itemIndex,
      method: 'item/completed',
      record: args.item,
      item: args.item,
      createdAt
    });
    return hasInput || type?.toLowerCase() === 'filechange'
      ? [
          ...codexAppServerToolCallObservation({
            id: args.id,
            recordIndex: args.recordIndex,
            method: 'item/completed',
            record: args.item,
            item: args.item,
            createdAt
          }),
          ...result
        ]
      : result;
  }
  return codexAppServerToolCallObservation({
    id: args.id,
    recordIndex: args.recordIndex,
    method: 'item/started',
    record: args.item,
    item: args.item,
    createdAt
  });
}

export function codexAppServerBatchRecordEvents(
  id: string,
  record: Record<string, unknown>,
  recordIndex: number
): MeshAgentObservationEvent[] {
  if (!Array.isArray(record.items)) {
    return isCodexAppServerThreadItem(record)
      ? codexAppServerItemEvents({ id, record, item: record, recordIndex })
      : [];
  }
  if (isCodexAppServerTurn(record)) return codexAppServerTurnEvents(id, record, recordIndex);
  return record.items.flatMap((item, itemIndex) => {
    if (!isCodexAppServerThreadItem(item)) return [];
    return codexAppServerItemEvents({
      id,
      record,
      item,
      itemIndex,
      recordIndex
    });
  });
}

export function codexAppServerTurnsPageRecordEvents(
  id: string,
  record: Record<string, unknown>,
  recordIndex: number
): MeshAgentObservationEvent[] {
  const result = recordValue(record.result);
  if (!result || !Array.isArray(result.data)) return [];
  const page = result as CodexAppServerTurnsPage;
  let itemOffset = 0;
  return page.data.flatMap((turn, turnIndex) => {
    if (!isCodexAppServerTurn(turn)) return [];
    const events = codexAppServerTurnEvents(id, turn, recordIndex, itemOffset, String(turnIndex));
    itemOffset += turn.items.length;
    return events;
  });
}

function isCodexAppServerTurn(record: unknown): record is CodexAppServerTurn {
  const value = recordValue(record);
  return (
    typeof value?.id === 'string' &&
    typeof value.itemsView === 'string' &&
    typeof value.status === 'string' &&
    Array.isArray(value.items)
  );
}

function codexAppServerTurnEvents(
  id: string,
  turnRecord: CodexAppServerTurn,
  recordIndex: number,
  itemOffset = 0,
  fallbackTurnKey = String(recordIndex)
): MeshAgentObservationEvent[] {
  const items = turnRecord.items;
  const turnKey = turnRecord.id || fallbackTurnKey;
  const startedAt = codexTurnTimestamp(turnRecord, 'started');
  const completedAt = codexTurnTimestamp(turnRecord, 'completed');
  return [
    ...observation({
      id: `${id}:json:${recordIndex}:turn:${turnKey}:start`,
      role: 'system',
      text: 'Turn started',
      source: 'codex-app-server',
      providerEventType: 'turn-start',
      createdAt: startedAt,
      raw: turnRecord
    }),
    ...items.flatMap((item, itemIndex) => {
      if (!isCodexAppServerThreadItem(item)) return [];
      return codexAppServerItemEvents({
        createdAt:
          item.type === 'userMessage'
            ? startedAt
            : item.type === 'agentMessage'
              ? (completedAt ?? startedAt)
              : undefined,
        id,
        record: turnRecord,
        item,
        itemIndex: itemOffset + itemIndex,
        recordIndex
      });
    }),
    ...observation({
      id: `${id}:json:${recordIndex}:turn:${turnKey}:end`,
      role: 'system',
      text: 'Turn completed',
      source: 'codex-app-server',
      providerEventType: 'turn-end',
      createdAt: completedAt,
      turnEndReason: turnEndReasonFromStopValue(turnRecord.error ? 'error' : undefined, turnRecord.status),
      raw: turnRecord
    })
  ];
}

function codexTurnTimestamp(record: CodexAppServerTurn, boundary: 'started' | 'completed'): string | undefined {
  const seconds = numberValue(boundary === 'started' ? record.startedAt : record.completedAt);
  return seconds === undefined ? undefined : providerEpochMsTimestamp(seconds * 1000);
}
