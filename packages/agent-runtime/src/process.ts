type AgentKillFn = (pid: number, signal: NodeJS.Signals) => void;
type AgentTreeKillFn = (pid: number) => void;

function taskkillTree(pid: number): void {
  const result = Bun.spawnSync(['taskkill', '/T', '/F', '/PID', String(pid)]);
  if (result.exitCode !== 0) throw new Error(`taskkill failed with code ${result.exitCode}`);
}

function isMissingProcessError(error: unknown): boolean {
  return error instanceof Error && 'code' in error && (error as NodeJS.ErrnoException).code === 'ESRCH';
}

function killIfPresent(pid: number, signal: NodeJS.Signals, kill: AgentKillFn): void {
  try {
    kill(pid, signal);
  } catch (error) {
    if (!isMissingProcessError(error)) throw error;
  }
}

export function killAgentProcess(
  pid: number | undefined,
  signal: NodeJS.Signals = 'SIGTERM',
  kill: AgentKillFn = process.kill,
  platform: NodeJS.Platform = process.platform,
  treeKill: AgentTreeKillFn = taskkillTree
): void {
  if (pid === undefined || pid <= 0) return;
  if (platform === 'win32') {
    try {
      treeKill(pid);
      return;
    } catch {
      // taskkill unavailable: fall back to terminating the process leader.
    }
    killIfPresent(pid, signal, kill);
    return;
  }
  try {
    kill(-pid, signal);
    return;
  } catch (error) {
    if (isMissingProcessError(error)) return;
  }
  killIfPresent(pid, signal, kill);
}
