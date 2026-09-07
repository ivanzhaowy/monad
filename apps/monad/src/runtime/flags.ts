import type { LogLevelOverride } from '@monad/logger';

import { setLogFile, setLogLevel, setLogStderr, setSystemLog } from '@monad/logger';
import { MONAD_SYSTEM_LOG_IDENTIFIER } from '@monad/logger/system-log';

export type DaemonLogBackend = 'console' | 'file' | 'system';

export interface DaemonRuntimeFlags {
  stdioMode: boolean;
  stdoutRpc: boolean;
  useMock: boolean;
  devMode: boolean;
  devSilent: boolean;
}

export function configureDaemonLogging(): void {
  const systemLog = process.argv.includes('--system-log');
  const stdoutDetachable =
    process.argv.includes('--stdio') ||
    process.argv.includes('--acp') ||
    process.argv.includes('--start-relay') ||
    systemLog;

  if (stdoutDetachable) {
    setLogStderr(true);
    process.stdout.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EPIPE' || err.code === 'ERR_STREAM_DESTROYED') return;
      throw err;
    });
    process.on('SIGPIPE', () => {});
  }

  // Installed release daemons request the native system sink and retain --log-file only as a
  // best-effort fallback. Source, stdio, and ACP modes keep their existing console/file contracts.
  const logFileIdx = process.argv.indexOf('--log-file');
  const logFile = logFileIdx !== -1 ? process.argv[logFileIdx + 1] : undefined;
  if (systemLog) {
    setSystemLog({ identifier: MONAD_SYSTEM_LOG_IDENTIFIER, fallbackPath: logFile });
  } else if (logFile && process.argv.includes('--start-relay')) {
    setLogFile(logFile);
  }

  const logIdx = process.argv.indexOf('--log');
  const logOverride = logIdx !== -1 ? (process.argv[logIdx + 1] as LogLevelOverride) : undefined;
  if (logOverride) setLogLevel(logOverride);
  else if (process.argv.includes('--debug')) setLogLevel('debug');
}

export function daemonLogBackendFromArgv(argv: readonly string[] = process.argv): DaemonLogBackend {
  if (argv.includes('--system-log')) return 'system';
  if (argv.includes('--log-file')) return 'file';
  return 'console';
}

export function readDaemonRuntimeFlags(): DaemonRuntimeFlags {
  const stdioMode = process.argv.includes('--stdio');
  const acpMode = process.argv.includes('--acp');
  return {
    stdioMode,
    stdoutRpc: stdioMode || acpMode,
    useMock: Bun.env.NODE_ENV !== 'production' && process.argv.includes('--mock-model'),
    devMode: Bun.env.NODE_ENV !== 'production' && process.argv.includes('--dev'),
    devSilent: Bun.env.NODE_ENV === 'development'
  };
}
