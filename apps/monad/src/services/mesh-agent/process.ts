import { mkdir, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { killAgentProcess } from '@monad/agent-runtime';
import { z } from 'zod';

type MeshAgentKillFn = (pid: number, signal: NodeJS.Signals) => void;
type MeshAgentTreeKillFn = (pid: number) => void;

// Windows has no process groups, so a single kill only signals the leader and leaves the CLI's own
// child processes orphaned. taskkill /T /F terminates the whole tree.
function taskkillTree(pid: number): void {
  const result = Bun.spawnSync(['taskkill', '/T', '/F', '/PID', String(pid)]);
  if (result.exitCode !== 0) throw new Error(`taskkill failed with code ${result.exitCode}`);
}

export function killMeshAgentProcess(
  pid: number | undefined,
  signal: NodeJS.Signals = 'SIGTERM',
  kill: MeshAgentKillFn = process.kill,
  platform: NodeJS.Platform = process.platform,
  treeKill: MeshAgentTreeKillFn = taskkillTree
): void {
  killAgentProcess(pid, signal, kill, platform, treeKill);
}

/** Reconciliation registry of detached MeshAgent pids, persisted so a crashed daemon can reap the
 *  children it orphaned. Missing/corrupt file → empty list (best-effort cleanup, never throws).
 *  Async (not sync fs) since this runs on every session spawn/exit and must not block the daemon's
 *  event loop for the duration of every other in-flight session's request handling. */
export async function readProcessRegistry(path: string | undefined): Promise<number[]> {
  if (!path) return [];
  try {
    const parsed = z.array(z.object({ pid: z.number() }).passthrough()).parse(JSON.parse(await readFile(path, 'utf8')));
    return parsed.map((entry) => entry.pid);
  } catch {
    return [];
  }
}

export async function writeProcessRegistry(path: string | undefined, pids: number[]): Promise<void> {
  if (!path) return;
  if (pids.length === 0) {
    try {
      await unlink(path);
    } catch {
      /* registry already absent */
    }
    return;
  }
  const parent = dirname(path);
  try {
    if (!(await stat(parent)).isDirectory()) return;
  } catch {
    // parent doesn't exist yet — created below
  }
  await mkdir(parent, { recursive: true });
  await writeFile(path, JSON.stringify(pids.map((pid) => ({ pid }))));
}
