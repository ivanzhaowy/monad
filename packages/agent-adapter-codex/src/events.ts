import type { AgentOutputEvent } from '@monad/agent-protocol';

import { codexRuntimeState } from './state.ts';

export interface CodexAppServerEventContext {
  appServer?: {
    send(frame: string): void;
    close(): void;
  };
  providerSessionRef?: string | null;
  nextRequestId?(): number;
  pendingRequests?: Map<string | number, string>;
}

export function recordValue(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

function turnId(value: unknown): string | undefined {
  const record = recordValue(value);
  return typeof record?.id === 'string' ? record.id : undefined;
}

function itemText(item: Record<string, unknown>): string | undefined {
  if (typeof item.text === 'string') return item.text;
  if (typeof item.message === 'string') return item.message;
  const content = Array.isArray(item.content) ? item.content : [];
  const text = content
    .map((part) => (typeof recordValue(part)?.text === 'string' ? String(recordValue(part)?.text) : ''))
    .join('');
  return text || undefined;
}

function parseRecord(message: Record<string, unknown>, handle: CodexAppServerEventContext): AgentOutputEvent[] {
  const method = typeof message.method === 'string' ? message.method : '';
  const params = recordValue(message.params) ?? {};
  const state = codexRuntimeState(handle);
  if (method === 'turn/started') {
    const id = turnId(params.turn) ?? (typeof params.turnId === 'string' ? params.turnId : undefined);
    if (!id) return [];
    state.currentTurnId = id;
    return [{ type: 'turn_started', payload: { turnId: id } }];
  }
  if (method === 'turn/completed') {
    const turn = recordValue(params.turn);
    const id = turnId(turn) ?? state.currentTurnId;
    if (!id) return [];
    state.lastCompletedTurnId = id;
    state.currentTurnId = undefined;
    const status = typeof turn?.status === 'string' ? turn.status : 'completed';
    const outcome = status === 'failed' ? 'failed' : status === 'interrupted' ? 'interrupted' : 'completed';
    return [{ type: 'turn_completed', payload: { turnId: id, outcome } }];
  }
  if (method === 'item/agentMessage/delta') {
    const text = typeof params.delta === 'string' ? params.delta : typeof params.text === 'string' ? params.text : '';
    return text ? [{ type: 'agent_message', payload: { text } }] : [];
  }
  if (method === 'item/completed') {
    const item = recordValue(params.item);
    if (!item) return [];
    if (item.type === 'agentMessage' || (item.type === 'message' && item.role === 'assistant')) {
      const text = itemText(item);
      return text ? [{ type: 'agent_message', payload: { text } }] : [];
    }
    if (item.type === 'commandExecution' || item.type === 'fileChange' || item.type === 'mcpToolCall') {
      return [
        {
          type: 'tool_result',
          payload: {
            callId: typeof item.id === 'string' ? item.id : undefined,
            output: item.output ?? item.result ?? item.changes
          }
        }
      ];
    }
  }
  if (method === 'item/started') {
    const item = recordValue(params.item);
    if (!item) return [];
    if (item.type === 'commandExecution' || item.type === 'fileChange' || item.type === 'mcpToolCall') {
      return [
        {
          type: 'tool_call',
          payload: {
            callId: typeof item.id === 'string' ? item.id : undefined,
            tool: String(item.type),
            input: item.command ?? item.changes ?? item.arguments
          }
        }
      ];
    }
  }
  if (method.endsWith('/requestApproval') || method === 'execCommandApproval' || method === 'applyPatchApproval') {
    if (typeof message.id !== 'string' && typeof message.id !== 'number') return [];
    return [{ type: 'approval_requested', payload: { requestId: message.id, kind: method, ...params } }];
  }
  if (method === 'thread/tokenUsage/updated') {
    return [{ type: 'session_usage_updated', payload: params }];
  }
  return [];
}

export function parseCodexSessionJsonl(chunk: string, handle: CodexAppServerEventContext): AgentOutputEvent[] {
  const events: AgentOutputEvent[] = [];
  for (const rawLine of chunk.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith('{')) continue;
    try {
      const message = recordValue(JSON.parse(line));
      if (message) events.push(...parseRecord(message, handle));
    } catch {}
  }
  return events;
}
