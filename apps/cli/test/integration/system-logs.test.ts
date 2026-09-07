import { afterEach, expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { configuredLogBackend, readSystemLogs } from '../../src/lib/system-logs.ts';

const dirs: string[] = [];

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

test('configured log backend follows the daemon marker and defaults safely to files', async () => {
  const root = await mkdtemp(join(tmpdir(), 'monad-system-log-marker-'));
  dirs.push(root);
  const runtime = join(root, 'runtime');
  await mkdir(runtime);

  expect(await configuredLogBackend({ runtime })).toBe('file');
  await Bun.write(join(runtime, 'log-backend'), 'system\n');
  expect(await configuredLogBackend({ runtime })).toBe('system');
  await Bun.write(join(runtime, 'log-backend'), 'console\n');
  expect(await configuredLogBackend({ runtime })).toBe('file');
});

test('system log reader returns a bounded chronological tail', async () => {
  const writes: Array<string | Uint8Array> = [];
  const read = await readSystemLogs({
    follow: false,
    lines: 2,
    platform: 'linux',
    resolveCommand: () => '/usr/bin/journalctl',
    spawn: () => ({
      stdout: new Response('one\ntwo\nthree\n').body as ReadableStream<Uint8Array>,
      exited: Promise.resolve(0)
    }),
    write: (value) => writes.push(value)
  });

  expect({ read, output: writes.join('') }).toEqual({ read: true, output: 'two\nthree\n' });
});

test('system log reader reports native command failure so the CLI can use its file fallback', async () => {
  const read = await readSystemLogs({
    follow: false,
    lines: 20,
    platform: 'linux',
    resolveCommand: () => '/usr/bin/journalctl',
    spawn: () => ({
      stdout: new Response('').body as ReadableStream<Uint8Array>,
      exited: Promise.resolve(1)
    })
  });

  expect(read).toBe(false);
});

test('system log reader reports an empty native log so the CLI can use its file fallback', async () => {
  const read = await readSystemLogs({
    follow: false,
    lines: 20,
    platform: 'linux',
    resolveCommand: () => '/usr/bin/journalctl',
    spawn: () => ({
      stdout: new Response('').body as ReadableStream<Uint8Array>,
      exited: Promise.resolve(0)
    })
  });

  expect(read).toBe(false);
});

test('follow emits the requested history before streaming only new records', async () => {
  const commands: string[][] = [];
  const writes: Array<string | Uint8Array> = [];
  const outputs = ['old-one\nold-two\n', 'new-three\n'];
  const read = await readSystemLogs({
    follow: true,
    lines: 1,
    platform: 'linux',
    resolveCommand: (name) => `/usr/bin/${name}`,
    spawn: (argv) => {
      const output = outputs[commands.length] ?? '';
      commands.push(argv);
      return {
        stdout: new Response(output).body as ReadableStream<Uint8Array>,
        exited: Promise.resolve(0)
      };
    },
    write: (value) => writes.push(value)
  });

  expect({
    read,
    historyCounts: commands.map((command) => command[command.indexOf('-n') + 1]),
    output: writes.map((value) => (typeof value === 'string' ? value : new TextDecoder().decode(value))).join('')
  }).toEqual({ read: true, historyCounts: ['1', '0'], output: 'old-two\nnew-three\n' });
});
