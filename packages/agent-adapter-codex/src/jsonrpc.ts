export type JsonRpcId = string | number;

export function jsonRpcRequest(method: string, id: JsonRpcId, params: Record<string, unknown>): string {
  return `${JSON.stringify({ method, id, params })}\n`;
}

export function jsonRpcNotification(method: string, params: Record<string, unknown> = {}): string {
  return `${JSON.stringify({ method, params })}\n`;
}

export function jsonRpcResponse(id: JsonRpcId, result: Record<string, unknown>): string {
  return `${JSON.stringify({ id, result })}\n`;
}

export function jsonRpcResponseId(raw: unknown, fallback: JsonRpcId): JsonRpcId {
  if (typeof raw === 'number') return raw;
  if (typeof raw === 'string' && raw.length > 0) return raw;
  return fallback;
}
