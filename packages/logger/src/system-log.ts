export const MONAD_SYSTEM_LOG_IDENTIFIER = 'ai.monad.daemon';

export type SupportedSystemLogPlatform = 'darwin' | 'linux' | 'win32';

export type SystemLogCommandResolver = (name: string) => string | null;

export interface SystemLogReadOptions {
  follow: boolean;
  lines: number;
}

export function formatSystemLogLine(platform: NodeJS.Platform, identifier: string, line: string): string {
  return platform === 'darwin' ? `[${identifier}] ${line}` : line;
}

export function systemLogWriterArgv(
  platform: NodeJS.Platform,
  identifier: string,
  resolveCommand: SystemLogCommandResolver = (name) => Bun.which(name)
): string[] | null {
  if (platform === 'darwin') {
    const logger = resolveCommand('logger');
    return logger && resolveCommand('log') ? [logger, '-t', identifier] : null;
  }
  if (platform === 'linux') {
    const systemdCat = resolveCommand('systemd-cat');
    return systemdCat && resolveCommand('journalctl') ? [systemdCat, `--identifier=${identifier}`] : null;
  }
  if (platform === 'win32') {
    const powershell = resolveCommand('powershell.exe') ?? resolveCommand('powershell');
    return powershell
      ? [powershell, '-NoProfile', '-NonInteractive', '-Command', windowsWriterScript(identifier)]
      : null;
  }
  return null;
}

export function systemLogReaderArgv(
  platform: NodeJS.Platform,
  identifier: string,
  options: SystemLogReadOptions,
  resolveCommand: SystemLogCommandResolver = (name) => Bun.which(name)
): string[] | null {
  const lines = Math.max(options.follow ? 0 : 1, Math.trunc(options.lines));
  if (platform === 'darwin') {
    const log = resolveCommand('log');
    if (!log) return null;
    const argv = [
      log,
      options.follow ? 'stream' : 'show',
      '--style',
      'compact',
      '--predicate',
      `process == "logger" AND eventMessage BEGINSWITH ${predicateString(`[${identifier}]`)}`
    ];
    if (!options.follow) argv.push('--last', '30d', '--info', '--debug');
    return argv;
  }
  if (platform === 'linux') {
    const journalctl = resolveCommand('journalctl');
    if (!journalctl) return null;
    return [journalctl, '-t', identifier, '-n', String(lines), '--output=cat', ...(options.follow ? ['-f'] : [])];
  }
  if (platform === 'win32') {
    const powershell = resolveCommand('powershell.exe') ?? resolveCommand('powershell');
    return powershell
      ? [
          powershell,
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          windowsReaderScript(identifier, { ...options, lines })
        ]
      : null;
  }
  return null;
}

function predicateString(value: string): string {
  return `"${value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
}

function powerShellString(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

function windowsWriterScript(identifier: string): string {
  const source = powerShellString(identifier);
  return `$source=${source}; if (-not [System.Diagnostics.EventLog]::SourceExists($source)) { try { [System.Diagnostics.EventLog]::CreateEventSource($source, 'Application') } catch { exit 78 } }; while (($line=[Console]::In.ReadLine()) -ne $null) { try { $record=$line | ConvertFrom-Json; $kind=if ($record.level -ge 50) { 'Error' } elseif ($record.level -ge 40) { 'Warning' } else { 'Information' }; Write-EventLog -LogName Application -Source $source -EventId 1000 -EntryType $kind -Message $line } catch {} }`;
}

function windowsReaderScript(identifier: string, options: SystemLogReadOptions): string {
  const source = powerShellString(identifier);
  const query = `Get-WinEvent -FilterHashtable @{LogName='Application';ProviderName=${source}} -MaxEvents ${options.lines} -ErrorAction Stop | Sort-Object TimeCreated | ForEach-Object { $_.Message }`;
  if (!options.follow) return query;
  return `$last=(Get-WinEvent -FilterHashtable @{LogName='Application';ProviderName=${source}} -MaxEvents 1 -ErrorAction Stop).RecordId; if ($null -eq $last) { $last=0 }; while ($true) { $events=Get-WinEvent -FilterHashtable @{LogName='Application';ProviderName=${source}} -MaxEvents 4096 -ErrorAction Stop | Sort-Object RecordId; foreach ($event in $events) { if ($event.RecordId -gt $last) { $event.Message; $last=$event.RecordId } }; Start-Sleep -Milliseconds 500 }`;
}
