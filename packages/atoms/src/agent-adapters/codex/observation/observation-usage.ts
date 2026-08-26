import type { MeshAgentUsageRecord } from '@monad/protocol';
import type { CodexAppServerNotification } from '../app-server/protocol.ts';

import { numberValue } from '../../shared/observation/observation-projection.ts';

type TokenUsageNotification = Extract<CodexAppServerNotification, { method: 'thread/tokenUsage/updated' }>;
type RateLimitsNotification = Extract<CodexAppServerNotification, { method: 'account/rateLimits/updated' }>;

function tokenUsageRow(id: string, tokens: unknown, contextWindow: unknown): MeshAgentUsageRecord | undefined {
  const totalTokens = numberValue(tokens);
  const window = numberValue(contextWindow);
  if (totalTokens === undefined || window === undefined || window <= 0) return undefined;
  return {
    name: id,
    current: totalTokens,
    max: window
  };
}

function resetIso(value: unknown): string | undefined {
  const ms = numberValue(value);
  if (ms === undefined) return undefined;
  const timestampMs = ms < 10_000_000_000 ? ms * 1000 : ms;
  return new Date(timestampMs).toISOString();
}

function usageRecord(
  id: string,
  window: RateLimitsNotification['params']['rateLimits']['primary']
): MeshAgentUsageRecord | undefined {
  if (!window) return undefined;
  return {
    name: id,
    current: Math.max(0, Math.min(100, 100 - window.usedPercent)),
    max: 100,
    resetAt: resetIso(window.resetsAt)
  };
}

export function codexUsageRecordsFromRecord(record: Record<string, unknown>): MeshAgentUsageRecord[] {
  if (record.method === 'thread/tokenUsage/updated') {
    const notification = record as TokenUsageNotification;
    const tokenUsage = notification.params.tokenUsage;
    const contextWindow = tokenUsage.modelContextWindow;
    return [
      tokenUsageRow('last_turn', tokenUsage.last.totalTokens, contextWindow),
      tokenUsageRow('thread_total', tokenUsage.total.totalTokens, contextWindow)
    ].filter((row): row is MeshAgentUsageRecord => !!row);
  }
  if (record.method === 'account/rateLimits/updated') {
    const notification = record as RateLimitsNotification;
    const limits = notification.params.rateLimits;
    const prefix = limits.limitName ?? limits.limitId ?? 'codex';
    return [
      usageRecord(`${prefix}:primary`, limits.primary),
      usageRecord(`${prefix}:secondary`, limits.secondary)
    ].filter((row): row is MeshAgentUsageRecord => !!row);
  }
  return [];
}
