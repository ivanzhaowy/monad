import type { MonadPaths } from '@monad/environment';
import type { DaemonLogBackend } from '#/runtime/flags.ts';

import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

export function logBackendMarkerPath(paths: Pick<MonadPaths, 'runtime'>): string {
  return join(paths.runtime, 'log-backend');
}

export async function recordLogBackend(
  paths: Pick<MonadPaths, 'runtime'>,
  backend: DaemonLogBackend
): Promise<boolean> {
  try {
    await mkdir(paths.runtime, { recursive: true });
    await Bun.write(logBackendMarkerPath(paths), `${backend}\n`);
    return true;
  } catch {
    return false;
  }
}
