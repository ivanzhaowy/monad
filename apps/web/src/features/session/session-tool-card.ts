import type { ToolCallCardView } from '@monad/ui';
import type { ToolItem } from './chat-view-items';

const SHELL_TOOLS = new Set(['bash', 'command', 'exec_command', 'process_control', 'shell', 'shell_exec']);

export function sessionToolCallCardView(tool: ToolItem): ToolCallCardView {
  const shell = shellView(tool);
  if (shell) return { kind: 'shell', shell };
  const file = fileReadView(tool);
  if (file) return { kind: 'file-read', file };
  return {
    kind: 'generic',
    input: tool.input,
    output: tool.output,
    provider: 'monad',
    tool: tool.tool
  };
}

function shellView(tool: ToolItem): Extract<ToolCallCardView, { kind: 'shell' }>['shell'] | null {
  if (!SHELL_TOOLS.has(tool.tool.toLowerCase())) return null;
  const result = parsedRecord(tool.output);
  const command =
    stringField(tool.input, ['command', 'cmd']) ?? stringField(result, ['command']) ?? display(tool.input);
  const stdout = stringField(result, ['stdout']);
  const stderr = stringField(result, ['stderr']);
  const output = [stdout, stderr].filter(Boolean).join('\n') || (result ? undefined : display(tool.output));
  const cwd = stringField(tool.input, ['cwd']) ?? stringField(result, ['cwd']);
  const exitCode = numberField(result, ['exitCode', 'exit_code']);
  return {
    command,
    provider: 'monad',
    type: tool.tool,
    status: stringField(result, ['status']) ?? tool.status,
    ...(cwd ? { cwd } : {}),
    ...(exitCode === undefined ? {} : { exitCode }),
    ...(output ? { output } : {})
  };
}

function fileReadView(tool: ToolItem): Extract<ToolCallCardView, { kind: 'file-read' }>['file'] | null {
  if (!/(?:read|open|cat)/i.test(tool.tool)) return null;
  const path = stringField(tool.input, ['path', 'filePath', 'file_path']);
  if (!path) return null;
  return {
    content: tool.output ?? '',
    path,
    provider: 'monad',
    type: tool.tool
  };
}

function parsedRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== 'string')
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

function stringField(value: unknown, keys: string[]): string | undefined {
  const record = parsedRecord(value);
  for (const key of keys) if (typeof record?.[key] === 'string' && record[key]) return record[key] as string;
  return undefined;
}

function numberField(value: unknown, keys: string[]): number | undefined {
  const record = parsedRecord(value);
  for (const key of keys) if (typeof record?.[key] === 'number') return record[key] as number;
  return undefined;
}

function display(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === undefined) return '';
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}
