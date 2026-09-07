import { expect, test } from 'bun:test';

import { formatSystemLogLine, systemLogReaderArgv, systemLogWriterArgv } from '../../src/system-log.ts';

const commands =
  (available: Record<string, string>) =>
  (name: string): string | null =>
    available[name] ?? null;

test('system log writers select the native platform transport with a stable identifier', () => {
  const identifier = 'ai.monad.daemon';
  expect(
    systemLogWriterArgv('darwin', identifier, commands({ log: '/usr/bin/log', logger: '/usr/bin/logger' }))
  ).toEqual(['/usr/bin/logger', '-t', identifier]);
  expect(
    systemLogWriterArgv(
      'linux',
      identifier,
      commands({ 'systemd-cat': '/usr/bin/systemd-cat', journalctl: '/usr/bin/journalctl' })
    )
  ).toEqual(['/usr/bin/systemd-cat', `--identifier=${identifier}`]);
  expect(systemLogWriterArgv('freebsd', identifier, commands({ logger: '/usr/bin/logger' }))).toBeNull();
  expect(formatSystemLogLine('darwin', identifier, '{"msg":"ready"}\n')).toBe('[ai.monad.daemon] {"msg":"ready"}\n');
  expect(formatSystemLogLine('linux', identifier, '{"msg":"ready"}\n')).toBe('{"msg":"ready"}\n');
});

test('system log readers preserve bounded tail and follow behavior per platform', () => {
  const identifier = 'ai.monad.daemon';
  expect(
    systemLogReaderArgv('linux', identifier, { follow: true, lines: 42 }, commands({ journalctl: '/bin/journalctl' }))
  ).toEqual(['/bin/journalctl', '-t', identifier, '-n', '42', '--output=cat', '-f']);

  const mac = systemLogReaderArgv(
    'darwin',
    identifier,
    { follow: false, lines: 42 },
    commands({ log: '/usr/bin/log' })
  );
  expect(mac).toEqual([
    '/usr/bin/log',
    'show',
    '--style',
    'compact',
    '--predicate',
    'process == "logger" AND eventMessage BEGINSWITH "[ai.monad.daemon]"',
    '--last',
    '30d',
    '--info',
    '--debug'
  ]);
});

test('Windows system log commands use the Monad provider and preserve requested limits', () => {
  const resolve = commands({ 'powershell.exe': 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe' });
  const writer = systemLogWriterArgv('win32', "Monad O'Brien", resolve);
  const reader = systemLogReaderArgv('win32', "Monad O'Brien", { follow: false, lines: 17 }, resolve);

  expect({ writerExecutable: writer?.[0], writerScript: writer?.at(-1) }).toEqual({
    writerExecutable: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    writerScript: expect.stringContaining("$source='Monad O''Brien'")
  });
  expect({ readerExecutable: reader?.[0], readerScript: reader?.at(-1) }).toEqual({
    readerExecutable: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    readerScript:
      "Get-WinEvent -FilterHashtable @{LogName='Application';ProviderName='Monad O''Brien'} -MaxEvents 17 -ErrorAction Stop | Sort-Object TimeCreated | ForEach-Object { $_.Message }"
  });
});
