import { observationFixtureSchema } from '../../src/agent-adapters/fixtures/observation-fixture.ts';
import { recordValue, textValue } from '../../src/agent-adapters/shared/observation/observation-projection.ts';
import liveFixture from '../fixtures/mesh-agent-observation/codex-app-server-live.raw.json' with { type: 'json' };

const liveRecords = observationFixtureSchema.parse(liveFixture).page.records.map((record) => record.data);

function notificationParts(record: unknown) {
  const value = recordValue(record);
  const params = recordValue(value?.params);
  return { method: textValue(value?.method), params, item: recordValue(params?.item) };
}

function notificationItemId(record: unknown): string | undefined {
  const { method, params, item } = notificationParts(record);
  if (method === 'item/started' || method === 'item/completed') return textValue(item?.id);
  if (method === 'item/commandExecution/outputDelta') return textValue(params?.itemId);
  return undefined;
}

export function recordedCodexAppServerItemLifecycle(type: string, requiredMethod?: string) {
  for (const record of liveRecords) {
    const { method, item } = notificationParts(record);
    if (method !== 'item/started' || !item || textValue(item.type) !== type) continue;
    const itemId = textValue(item.id);
    const lifecycle = liveRecords.filter((candidate) => notificationItemId(candidate) === itemId);
    if (!requiredMethod || lifecycle.some((candidate) => notificationParts(candidate).method === requiredMethod)) {
      return lifecycle;
    }
  }
  throw new Error(`Missing recorded Codex ${type} lifecycle`);
}
