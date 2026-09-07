import { afterEach, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { logBackendMarkerPath, recordLogBackend } from '#/services/log-backend.ts';

let root: string | undefined;

afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
  root = undefined;
});

test('recording a log backend creates the runtime marker consumed by local CLI readers', async () => {
  root = await mkdtemp(join(tmpdir(), 'monad-log-backend-'));
  const runtime = join(root, 'nested', 'runtime');

  const recorded = await recordLogBackend({ runtime }, 'system');

  expect({ recorded, marker: await Bun.file(logBackendMarkerPath({ runtime })).text() }).toEqual({
    recorded: true,
    marker: 'system\n'
  });
});
