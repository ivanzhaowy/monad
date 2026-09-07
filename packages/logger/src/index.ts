// Platform-agnostic logging façade. The concrete sink (node/pino vs browser/console) is chosen at
// build time via the `#platform-sink` conditional import in package.json, so a browser bundle never
// pulls pino or node:* and a node bundle never carries the console shim — each tree-shakes the
// other out. Everything re-exported here is safe to import from mac/linux/win/browser alike.
//
// Log LEVEL and the default destination are controlled through ./level.ts and resolved by the sink;
// browser always uses the console. On-disk log lifecycle (rotation, retention) is NOT this package's
// responsibility — it belongs to whoever owns the log directory (the daemon).

import { createLogger } from '#platform-sink';

export type {
  CustomLogDestination,
  DeveloperLogDestination,
  DeveloperLogSubscriber,
  FileLogDestination,
  LogDestination,
  Logger,
  LoggerConfig,
  LoggerRecord,
  LogLevel,
  RawDeveloperLogRecord,
  SystemLogConfig
} from './types.ts';

export { createLogger, setDeveloperLogTransport } from '#platform-sink';
export { subscribeDeveloperLogRecords } from './developer.ts';
export { formatPrettyMessage, formatTransportCall, isLogColorEnabled, stripAnsi } from './format.ts';
export {
  configureLogger,
  type LogLevelOverride,
  setLogFile,
  setLogLevel,
  setLogStderr,
  setSystemLog
} from './level.ts';

export const logger = createLogger('monad');

// Node-only on-disk log-file descriptors (locations + filename matchers) are intentionally NOT
// re-exported here — they don't belong on the platform-agnostic surface. Import them from the
// `@monad/logger/log-files` subpath (node bundles only); see ./log-files.ts.
