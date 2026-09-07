import { expect, test } from 'bun:test';

import { daemonCommandFromArgv } from '#/handlers/settings/startup/index.ts';
import { startupPlatformModule as darwin } from '#/handlers/settings/startup/startup-platform.darwin.ts';
import { startupPlatformModule as linux } from '#/handlers/settings/startup/startup-platform.linux.ts';
import { startupPlatformModule as windows } from '#/handlers/settings/startup/startup-platform.windows.ts';
import { systemLoggedDaemonCommand } from '#/handlers/settings/startup/startup-platform-common.ts';

test('target startup modules expose only their native platform', () => {
  expect(darwin.current.platform).toBe('darwin');
  expect(linux.current.platform).toBe('linux');
  expect(windows.current.platform).toBe('win32');
  expect(darwin.forPlatform('linux')).toBeNull();
  expect(linux.forPlatform('win32')).toBeNull();
  expect(windows.forPlatform('darwin')).toBeNull();
});

test('installed startup commands use system logs while source development keeps its redirected output', () => {
  expect(systemLoggedDaemonCommand(['/opt/monad/bin/monad', 'daemon'], '/tmp/startup.log')).toEqual([
    '/opt/monad/bin/monad',
    'daemon',
    '--system-log',
    '--log-file',
    '/tmp/startup.log'
  ]);
  expect(
    systemLoggedDaemonCommand(['/opt/homebrew/bin/bun', '/repo/apps/monad/src/main.ts'], '/tmp/startup.log')
  ).toEqual(['/opt/homebrew/bin/bun', '/repo/apps/monad/src/main.ts']);
});

test('startup command normalization removes transient logging arguments from a running daemon', () => {
  expect(
    daemonCommandFromArgv([
      '/opt/monad/bin/monad',
      'daemon',
      '--start-relay',
      '--system-log',
      '--log-file',
      '/tmp/daemon.log'
    ])
  ).toEqual(['/opt/monad/bin/monad', 'daemon']);
});
