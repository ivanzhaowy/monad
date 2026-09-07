import { expect, test } from 'bun:test';

import { flushAndShutdownObservability, resolveObservabilityEndpoint } from '#/infra/observability.ts';

test('resolveObservabilityEndpoint keeps an explicit endpoint', () => {
  expect(resolveObservabilityEndpoint({ endpoint: 'http://collector.local:4318', developerMode: true })).toBe(
    'http://collector.local:4318'
  );
});

test('resolveObservabilityEndpoint enables local OTel export in Developer Mode', () => {
  expect(resolveObservabilityEndpoint({ endpoint: '', developerMode: true })).toBe('http://localhost:6006');
});

test('resolveObservabilityEndpoint stays disabled when Developer Mode is off', () => {
  expect(resolveObservabilityEndpoint({ endpoint: '', developerMode: false })).toBe('');
});

test('observability shutdown bounds both flushes before releasing providers', async () => {
  const calls: Array<{ operation: string; options?: { timeoutMillis?: number } }> = [];
  await flushAndShutdownObservability(
    {
      tracer: {
        forceFlush: async (options) => void calls.push({ operation: 'trace.flush', options }),
        shutdown: async () => void calls.push({ operation: 'trace.shutdown' })
      },
      meter: {
        forceFlush: async (options) => void calls.push({ operation: 'metric.flush', options }),
        shutdown: async (options) => void calls.push({ operation: 'metric.shutdown', options })
      }
    },
    2_500.9
  );

  expect(calls).toEqual([
    { operation: 'trace.flush', options: { timeoutMillis: 2_500 } },
    { operation: 'metric.flush', options: { timeoutMillis: 2_500 } },
    { operation: 'trace.shutdown' },
    { operation: 'metric.shutdown', options: { timeoutMillis: 2_500 } }
  ]);
});
