import { expect, test } from 'bun:test';

import { daemonLogBackendFromArgv } from '#/runtime/flags.ts';

test('daemon log backend selection keeps protocol and development modes off the system sink', () => {
  expect({
    system: daemonLogBackendFromArgv(['monad', 'daemon', '--system-log', '--log-file', '/tmp/daemon.log']),
    file: daemonLogBackendFromArgv(['monad', 'daemon', '--start-relay', '--log-file', '/tmp/daemon.log']),
    console: daemonLogBackendFromArgv(['bun', 'apps/monad/src/main.ts', '--stdio'])
  }).toEqual({ system: 'system', file: 'file', console: 'console' });
});
