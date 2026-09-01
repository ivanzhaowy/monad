import type { MeshAgentObservationEvent } from '@monad/protocol';
import type {
  MeshAgentObservationJsonRecordEntry,
  MeshAgentObservationProjector
} from '../../shared/observation/observation-projection.ts';

import { contentHash } from '@monad/sdk-atom/agent-observation';

import {
  classifyObservationActivity,
  isStreamingObservationFragment,
  recordValue,
  textValue,
  toolCategoryByName
} from '../../shared/observation/observation-projection.ts';
import {
  codexAppServerBatchRecordEvents,
  codexAppServerTurnsPageRecordEvents
} from './observation-app-server-items.ts';
import {
  codexAppServerRecordEvents,
  codexLiveAppServerRecordEvents,
  isCodexLiveAppServerRecord
} from './observation-app-server-notification.ts';
import { codexExecRecordEvents } from './observation-exec.ts';
import { codexLogRecordEvents, isCodexLogRecord } from './observation-log.ts';
import { codexObservationMessageGroupAdapter } from './observation-message-group.ts';
import { codexUsageRecordsFromRecord } from './observation-usage.ts';
import { codexObservationToolFields } from './tool-fields.ts';
import { codexToolRuns } from './tool-runs.ts';

export type CodexObservationNotification = Record<string, unknown> & { method: string };

export function isCodexObservationNotification(
  record: Record<string, unknown>
): record is CodexObservationNotification {
  return typeof record.method === 'string';
}

function codexHistoryItemId(record: Record<string, unknown>): string | undefined {
  const method = textValue(record.method);
  const params = recordValue(record.params);
  if (method === 'item/started' || method === 'item/completed') {
    return textValue(recordValue(params?.item)?.id);
  }
  if (method?.startsWith('item/')) return textValue(params?.itemId);
  return undefined;
}

function codexCompletedHistoryItemIds(entries: MeshAgentObservationJsonRecordEntry[]): Set<string> {
  const completed = new Set<string>();
  for (const entry of entries) {
    if (textValue(entry.record.method) !== 'item/completed') continue;
    const itemId = codexHistoryItemId(entry.record);
    if (itemId) completed.add(itemId);
  }
  return completed;
}

function isCodexIntermediateHistoryRecord(record: Record<string, unknown>, completedItemIds: Set<string>): boolean {
  const method = textValue(record.method);
  if (!method) return false;
  const itemId = codexHistoryItemId(record);
  if (!itemId || !completedItemIds.has(itemId)) return false;
  const params = recordValue(record.params);
  const item = recordValue(params?.item);
  if (textValue(item?.type) === 'reasoning' || method.includes('/reasoning/')) return false;
  return (
    method === 'item/started' || method.endsWith('/delta') || method.endsWith('Delta') || method.endsWith('/progress')
  );
}

function codexHistoryEntries(entries: MeshAgentObservationJsonRecordEntry[]): MeshAgentObservationJsonRecordEntry[] {
  const completedItemIds = codexCompletedHistoryItemIds(entries);
  return entries.filter(
    (entry) =>
      !codexComposerInteractionRecord(entry.record) && !isCodexIntermediateHistoryRecord(entry.record, completedItemIds)
  );
}

const CODEX_COMPOSER_INTERACTION_METHODS = new Set([
  'applyPatchApproval',
  'execCommandApproval',
  'item/commandExecution/requestApproval',
  'item/fileChange/requestApproval',
  'item/permissions/requestApproval',
  'tool/requestUserInput'
]);

function codexComposerInteractionRecord(record: Record<string, unknown>): boolean {
  return CODEX_COMPOSER_INTERACTION_METHODS.has(textValue(record.method) ?? '');
}

function codexObservationIdentity(event: MeshAgentObservationEvent): string | undefined {
  const raw = recordValue(event.provenance.rawEvents[0]);
  const method = textValue(raw?.method);
  const params = recordValue(raw?.params);
  if (method === 'turn/started' || method === 'turn/completed') return textValue(recordValue(params?.turn)?.id);
  if (method?.startsWith('item/') || method === 'turn/plan/updated' || method === 'turn/diff/updated') {
    return textValue(params?.turnId);
  }
  if (raw?.itemsView && raw.status) return textValue(raw.id);
  return undefined;
}

function codexObservationCheckpoint(event: MeshAgentObservationEvent): string | undefined {
  const raw = recordValue(event.provenance.rawEvents[0]);
  return textValue(raw?.method) === 'turn/completed' ? codexObservationIdentity(event) : undefined;
}

function codexObservationDedupeIdentity(event: MeshAgentObservationEvent): string | undefined {
  if (event.providerEventType !== 'item/agentMessage' && event.providerEventType !== 'item/userMessage') {
    return undefined;
  }
  for (const rawEvent of event.provenance.rawEvents) {
    const raw = recordValue(rawEvent);
    const params = recordValue(raw?.params);
    const method = textValue(raw?.method);
    const turnId =
      method === 'turn/started' || method === 'turn/completed'
        ? textValue(recordValue(params?.turn)?.id)
        : method?.startsWith('item/')
          ? textValue(params?.turnId)
          : raw?.itemsView && raw.status
            ? textValue(raw.id)
            : undefined;
    if (turnId) return `turn:${turnId}:message:${event.role}:${contentHash(event.text)}`;
  }
  return undefined;
}

export const codexObservationProjection = {
  checkpoint: codexObservationCheckpoint,
  dedupeIdentity: codexObservationDedupeIdentity,
  toolFields: codexObservationToolFields,
  toolRuns: codexToolRuns,
  identity: codexObservationIdentity,
  eventEntries: codexHistoryEntries,
  usageRecords: codexUsageRecordsFromRecord,
  messageGroup: codexObservationMessageGroupAdapter,
  classifyActivity: classifyObservationActivity,
  toolCategory: toolCategoryByName('shell', [
    'commandExecution',
    'command_execution',
    'execCommand',
    'exec_command',
    'shell',
    'shell_exec',
    'bash'
  ]),
  isStreamingFragment: isStreamingObservationFragment,
  recordProjectors: [
    {
      supports: isCodexLogRecord,
      parse: ({ id, record, recordIndex }) => codexLogRecordEvents(id, record, recordIndex)
    },
    {
      supports: isCodexObservationNotification,
      parse: ({ id, record, recordIndex }) =>
        isCodexObservationNotification(record) ? codexAppServerRecordEvents(id, record, recordIndex) : []
    },
    {
      supports: isCodexLiveAppServerRecord,
      parse: ({ id, record, recordIndex }) =>
        isCodexLiveAppServerRecord(record) ? codexLiveAppServerRecordEvents(id, record, recordIndex) : []
    },
    { parse: ({ id, record, recordIndex }) => codexAppServerBatchRecordEvents(id, record, recordIndex) },
    { parse: ({ id, record, recordIndex }) => codexAppServerTurnsPageRecordEvents(id, record, recordIndex) },
    { parse: ({ id, record, recordIndex }) => codexExecRecordEvents(id, record, recordIndex) }
  ]
} satisfies MeshAgentObservationProjector;
