import type { MeshAgentObservationEvent } from '@monad/protocol';

import {
  observation,
  permissionDenialEvents,
  providerEpochSecondsTimestamp,
  turnEndReasonFromStopValue
} from '../../shared/observation/observation-projection.ts';
import { codexExecRecordSchema } from './observation-exec-wire.ts';
import { codexResponseItem, isCodexObservationResponseItem } from './observation-response-item.ts';

export function codexExecRecordEvents(
  id: string,
  record: Record<string, unknown>,
  recordIndex: number
): MeshAgentObservationEvent[] {
  const parsed = codexExecRecordSchema.safeParse(record);
  if (!parsed.success) return [];
  const execRecord = parsed.data;
  const type = execRecord.type;
  const base = recordIndex === 0 ? id : `${id}:json:${recordIndex}`;
  if (type === 'result') {
    return [
      ...observation({
        id: `${base}:result`,
        role: 'agent',
        text: execRecord.result,
        source: 'codex-exec',
        providerEventType: 'result',
        turnEndReason:
          execRecord.is_error === true ? 'error' : turnEndReasonFromStopValue(execRecord.subtype, execRecord.status),
        raw: record
      }),
      ...permissionDenialEvents(
        id,
        execRecord.permission_denials,
        'codex-exec',
        recordIndex === 0 ? undefined : recordIndex
      )
    ];
  }
  if (type === 'item.completed' || type === 'item.started') {
    const item = execRecord.item;
    if (isCodexObservationResponseItem(item)) {
      return codexResponseItem(id, item, recordIndex, 'codex-exec', record);
    }
  }
  if (type === 'event_msg') {
    const payload = execRecord.payload;
    {
      const eventType = payload.type;
      if (eventType === 'task_started' || eventType === 'task_complete') {
        const started = eventType === 'task_started';
        return observation({
          id: `${base}:${started ? 'turn-start' : 'turn-end'}`,
          role: 'system',
          text: started ? 'Turn started' : 'Turn completed',
          source: 'codex-exec',
          providerEventType: started ? 'turn-start' : 'turn-end',
          createdAt: providerEpochSecondsTimestamp(started ? payload.started_at : payload.completed_at),
          raw: record
        });
      }
      const text = payload.type === 'agent_message' ? payload.message : undefined;
      return observation({
        id: `${id}:json:${recordIndex}:event-message`,
        role: 'agent',
        text,
        source: 'codex-exec',
        providerEventType: 'event_msg',
        raw: record
      });
    }
  }
  if (type === 'response_item') {
    const payload = execRecord.payload;
    if (isCodexObservationResponseItem(payload)) {
      return codexResponseItem(id, payload, recordIndex, 'codex-exec', record);
    }
  }
  return [];
}
