import type { MeshAgentObservationEvent } from '@monad/protocol';
import type { MeshAgentObservationProjector } from '../shared/observation/observation-projection.ts';

import {
  classifyObservationActivity,
  isStreamingObservationFragment,
  observation,
  turnEndReasonFromStopValue
} from '../shared/observation/observation-projection.ts';
import { antigravityStreamJsonEventSchema } from './stream-json.ts';

export function antigravityRecordEvents(
  id: string,
  record: Record<string, unknown>,
  recordIndex: number
): MeshAgentObservationEvent[] {
  const parsed = antigravityStreamJsonEventSchema.safeParse(record);
  if (!parsed.success) return [];
  const event = parsed.data;
  if (event.event === 'step_update') {
    const step = event.step_update;
    const stepType = step.step_type;
    const text =
      typeof step.text_delta === 'string'
        ? step.text_delta
        : step.tool_output === undefined
          ? undefined
          : typeof step.tool_output === 'string'
            ? step.tool_output
            : JSON.stringify(step.tool_output);
    return observation({
      id: `${id}:json:${recordIndex}:step`,
      role: stepType.includes('tool') ? 'tool' : stepType === 'user_input' ? 'user' : 'agent',
      text,
      source: 'antigravity-cli',
      providerEventType: stepType,
      raw: record,
      preserveWhitespace: stepType === 'agent_response'
    });
  }
  if (event.event === 'result') {
    const result = event.result;
    const text =
      typeof result?.response === 'string' && result.response
        ? result.response
        : typeof result?.error === 'string'
          ? result.error
          : undefined;
    return observation({
      id: `${id}:json:${recordIndex}:result`,
      role: result.status === 'SUCCESS' ? 'agent' : 'system',
      text,
      source: 'antigravity-cli',
      providerEventType: 'result',
      turnEndReason: turnEndReasonFromStopValue(result.status),
      raw: record
    });
  }
  return [];
}

export const antigravityObservationProjection = {
  classifyActivity: classifyObservationActivity,
  isStreamingFragment: isStreamingObservationFragment,
  recordProjectors: [{ parse: ({ id, record, recordIndex }) => antigravityRecordEvents(id, record, recordIndex) }]
} satisfies MeshAgentObservationProjector;
