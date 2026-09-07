import type { MonadPaths } from '@monad/environment';

import { join } from 'node:path';
import { MONAD_SYSTEM_LOG_IDENTIFIER, systemLogReaderArgv } from '@monad/logger/system-log';

interface SystemLogReaderProcess {
  stdout: ReadableStream<Uint8Array>;
  exited: Promise<number>;
}

export interface ReadSystemLogsOptions {
  follow: boolean;
  lines: number;
  platform?: NodeJS.Platform;
  resolveCommand?: (name: string) => string | null;
  spawn?: (argv: string[]) => SystemLogReaderProcess;
  write?: (value: Uint8Array | string) => void;
}

export async function configuredLogBackend(paths: Pick<MonadPaths, 'runtime'>): Promise<'file' | 'system'> {
  const marker = await Bun.file(join(paths.runtime, 'log-backend'))
    .text()
    .catch(() => '');
  return marker.trim() === 'system' ? 'system' : 'file';
}

export async function readSystemLogs(options: ReadSystemLogsOptions): Promise<boolean> {
  const platform = options.platform ?? process.platform;
  if (options.follow) {
    const historyRead = await readSystemLogs({ ...options, follow: false, platform });
    if (!historyRead) return false;
  }
  const readOptions = options.follow ? { ...options, lines: 0 } : options;
  const argv = systemLogReaderArgv(platform, MONAD_SYSTEM_LOG_IDENTIFIER, readOptions, options.resolveCommand);
  if (!argv) return false;
  const spawn =
    options.spawn ??
    ((command: string[]) =>
      Bun.spawn(command, { stdin: 'ignore', stdout: 'pipe', stderr: 'ignore' }) as SystemLogReaderProcess);
  const write = options.write ?? ((value: Uint8Array | string) => process.stdout.write(value));
  let proc: SystemLogReaderProcess;
  try {
    proc = spawn(argv);
  } catch {
    return false;
  }
  if (!options.follow) {
    const [exitCode, output] = await Promise.all([proc.exited, new Response(proc.stdout).text()]);
    if (exitCode !== 0) return false;
    const records = output.split('\n').filter(Boolean).slice(-options.lines);
    if (records.length > 0) write(`${records.join('\n')}\n`);
    return records.length > 0;
  }
  const reader = proc.stdout.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.length > 0) write(value);
    }
  } finally {
    reader.releaseLock();
  }
  return (await proc.exited) === 0;
}
