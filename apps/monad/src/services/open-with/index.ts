import type { ListOpenWithTargetsResponse, OpenWithDetectionStrategy, OpenWithPlatform } from '@monad/protocol';

import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile } from 'node:fs/promises';
import { dirname, join, posix, win32 } from 'node:path';

import { detectionStrategies, openWithTargetDefinitions } from './registry.ts';

export interface OpenWithDiscoveryHost {
  platform: OpenWithPlatform;
  homeDirectory: string;
  env: Record<string, string | undefined>;
  exists(path: string): boolean;
  launch(command: string[], options?: { cwd?: string }): void;
}

export interface OpenWithDiscoveryOptions {
  host?: OpenWithDiscoveryHost;
  cacheDirectory?: string;
}

export interface OpenWithIcon {
  body: ArrayBuffer | string;
  contentType: string;
  source: 'application' | 'theme' | 'generated';
}

interface DetectionMatch {
  strategy: OpenWithDetectionStrategy;
  path: string | null;
}

function arrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return Uint8Array.from(bytes).buffer;
}

function currentPlatform(): OpenWithPlatform {
  if (process.platform === 'darwin' || process.platform === 'win32' || process.platform === 'linux') {
    return process.platform;
  }
  throw new Error(`unsupported open-with platform: ${process.platform}`);
}

function defaultHost(): OpenWithDiscoveryHost {
  return {
    platform: currentPlatform(),
    homeDirectory: process.env.HOME ?? process.env.USERPROFILE ?? '',
    env: process.env,
    exists: existsSync,
    launch: (command, options) => {
      const process = Bun.spawn(command, {
        cwd: options?.cwd,
        env: Bun.env,
        stdin: 'ignore',
        stdout: 'ignore',
        stderr: 'ignore'
      });
      process.unref();
    }
  };
}

function envValue(env: Record<string, string | undefined>, key: string): string | undefined {
  const entry = Object.entries(env).find(([candidate]) => candidate.toUpperCase() === key.toUpperCase());
  return entry?.[1];
}

function pathApi(host: OpenWithDiscoveryHost): typeof posix {
  return host.platform === 'win32' ? win32 : posix;
}

function expandPath(path: string, host: OpenWithDiscoveryHost): string | null {
  if (path.startsWith('$HOME/'))
    return host.homeDirectory ? pathApi(host).join(host.homeDirectory, path.slice(6)) : null;
  const match = /^\$([A-Z_]+)\/(.+)$/.exec(path);
  if (!match) return path;
  const root = envValue(host.env, match[1] as string);
  return root ? pathApi(host).join(root, match[2] as string) : null;
}

function commandPath(command: string, host: OpenWithDiscoveryHost): string | null {
  const paths = pathApi(host);
  if (paths.isAbsolute(command)) return host.exists(command) ? command : null;
  const path = envValue(host.env, 'PATH');
  if (!path) return null;
  for (const directory of path.split(paths.delimiter)) {
    const candidate = paths.join(directory, command);
    if (directory.length > 0 && host.exists(candidate)) return candidate;
  }
  return null;
}

function detectionMatch(
  definition: ReturnType<typeof openWithTargetDefinitions>[number],
  host: OpenWithDiscoveryHost
): DetectionMatch | null {
  for (const path of definition.applications ?? []) {
    const expanded = expandPath(path, host);
    if (expanded !== null && host.exists(expanded)) return { strategy: 'application', path: expanded };
  }
  for (const command of definition.commands ?? []) {
    const path = commandPath(command, host);
    if (path) return { strategy: 'command', path };
  }
  if (definition.system) return { strategy: 'system', path: null };
  return null;
}

function escapeSvgText(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function generatedIcon(label: string, kind: 'editor' | 'terminal' | 'file-manager'): OpenWithIcon {
  const glyph = kind === 'terminal' ? '>_' : kind === 'file-manager' ? '▰' : label.slice(0, 2).toUpperCase();
  const hue = Array.from(label).reduce((value, character) => (value * 31 + character.charCodeAt(0)) % 360, 0);
  const body = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="hsl(${hue} 55% 42%)"/><text x="32" y="39" text-anchor="middle" font-family="system-ui,sans-serif" font-size="22" font-weight="700" fill="white">${escapeSvgText(glyph)}</text></svg>`;
  return { body, contentType: 'image/svg+xml; charset=utf-8', source: 'generated' };
}

async function macApplicationIcon(applicationPath: string, cachePath: string): Promise<OpenWithIcon | null> {
  const resources = join(applicationPath, 'Contents', 'Resources');
  const entries = await readdir(resources).catch(() => []);
  let bundleIconName: string | null = null;
  if (existsSync('/usr/bin/plutil')) {
    try {
      const process = Bun.spawn(
        [
          '/usr/bin/plutil',
          '-extract',
          'CFBundleIconFile',
          'raw',
          '-o',
          '-',
          join(applicationPath, 'Contents', 'Info.plist')
        ],
        { stdout: 'pipe', stderr: 'ignore' }
      );
      const [exitCode, output] = await Promise.all([process.exited, new Response(process.stdout).text()]);
      if (exitCode === 0 && output.trim()) {
        bundleIconName = output.trim().toLowerCase().endsWith('.icns') ? output.trim() : `${output.trim()}.icns`;
      }
    } catch {
      bundleIconName = null;
    }
  }
  const iconName =
    entries.find((entry) => entry.toLowerCase() === bundleIconName?.toLowerCase()) ??
    entries.find((entry) => entry.toLowerCase().endsWith('.icns'));
  if (!iconName || !existsSync('/usr/bin/sips')) return null;
  await mkdir(dirname(cachePath), { recursive: true });
  try {
    const process = Bun.spawn(['/usr/bin/sips', '-s', 'format', 'png', join(resources, iconName), '--out', cachePath], {
      stdout: 'ignore',
      stderr: 'ignore'
    });
    if ((await process.exited) !== 0) return null;
  } catch {
    return null;
  }
  const body = await readFile(cachePath).catch(() => null);
  return body ? { body: arrayBuffer(body), contentType: 'image/png', source: 'application' } : null;
}

async function windowsApplicationIcon(applicationPath: string, cachePath: string): Promise<OpenWithIcon | null> {
  await mkdir(dirname(cachePath), { recursive: true });
  const script = [
    'Add-Type -AssemblyName System.Drawing;',
    '$icon=[System.Drawing.Icon]::ExtractAssociatedIcon($args[0]);',
    'if($null -eq $icon){exit 2};',
    '$bitmap=$icon.ToBitmap();',
    '$bitmap.Save($args[1],[System.Drawing.Imaging.ImageFormat]::Png);',
    '$bitmap.Dispose();$icon.Dispose();'
  ].join('');
  try {
    const process = Bun.spawn(
      ['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', script, applicationPath, cachePath],
      { stdout: 'ignore', stderr: 'ignore' }
    );
    if ((await process.exited) !== 0) return null;
  } catch {
    return null;
  }
  const body = await readFile(cachePath).catch(() => null);
  return body ? { body: arrayBuffer(body), contentType: 'image/png', source: 'application' } : null;
}

const linuxIconRoots = (homeDirectory: string) => [
  join(homeDirectory, '.local', 'share', 'icons', 'hicolor'),
  '/usr/local/share/icons/hicolor',
  '/usr/share/icons/hicolor'
];

async function linuxThemeIcon(icon: string, homeDirectory: string): Promise<OpenWithIcon | null> {
  const names = [icon, `com.${icon}`, `org.${icon}`];
  const sizes = ['scalable', '512x512', '256x256', '128x128', '64x64', '48x48'];
  for (const root of linuxIconRoots(homeDirectory)) {
    for (const size of sizes) {
      for (const name of names) {
        for (const extension of ['svg', 'png']) {
          const path = join(root, size, 'apps', `${name}.${extension}`);
          const body = await readFile(path).catch(() => null);
          if (body) {
            return {
              body: arrayBuffer(body),
              contentType: extension === 'svg' ? 'image/svg+xml; charset=utf-8' : 'image/png',
              source: 'theme'
            };
          }
        }
      }
    }
  }
  for (const extension of ['svg', 'png', 'xpm']) {
    const body = await readFile(`/usr/share/pixmaps/${icon}.${extension}`).catch(() => null);
    if (body) {
      return {
        body: arrayBuffer(body),
        contentType: extension === 'svg' ? 'image/svg+xml; charset=utf-8' : `image/${extension}`,
        source: 'theme'
      };
    }
  }
  return null;
}

export function createOpenWithDiscovery(options: OpenWithDiscoveryOptions = {}) {
  const host = options.host ?? defaultHost();
  const cacheDirectory = options.cacheDirectory;
  return {
    async listTargets(): Promise<ListOpenWithTargetsResponse> {
      return {
        platform: host.platform,
        targets: openWithTargetDefinitions(host.platform).map((definition) => {
          const matched = detectionMatch(definition, host);
          return {
            id: definition.id,
            label: definition.label,
            kind: definition.kind,
            icon: definition.icon,
            iconUrl: `/v1/open-with/targets/${encodeURIComponent(definition.id)}/icon`,
            source: 'built-in' as const,
            available: matched !== null,
            detection: {
              strategies: detectionStrategies(definition),
              matchedStrategy: matched?.strategy ?? null
            },
            capabilities: definition.capabilities
          };
        })
      };
    },
    async getIcon(targetId: string): Promise<OpenWithIcon | null> {
      const definition = openWithTargetDefinitions(host.platform).find(({ id }) => id === targetId);
      if (!definition) return null;
      const cachedPath = cacheDirectory ? join(cacheDirectory, `${definition.id}.png`) : null;
      if (cachedPath) {
        const cached = await readFile(cachedPath).catch(() => null);
        if (cached) return { body: arrayBuffer(cached), contentType: 'image/png', source: 'application' };
      }
      const matched = detectionMatch(definition, host);
      if (matched?.path && cachedPath && host.platform === 'darwin' && matched.path.endsWith('.app')) {
        const icon = await macApplicationIcon(matched.path, cachedPath);
        if (icon) return icon;
      }
      if (matched?.path && cachedPath && host.platform === 'win32' && matched.path.toLowerCase().endsWith('.exe')) {
        const icon = await windowsApplicationIcon(matched.path, cachedPath);
        if (icon) return icon;
      }
      if (host.platform === 'linux') {
        const icon = await linuxThemeIcon(definition.icon, host.homeDirectory);
        if (icon) return icon;
      }
      return generatedIcon(definition.label, definition.kind);
    },
    openTarget(targetId: string, targetPath: string): 'opened' | 'invalid-path' | 'unknown' | 'unavailable' | 'failed' {
      const definition = openWithTargetDefinitions(host.platform).find(({ id }) => id === targetId);
      if (!definition) return 'unknown';
      const paths = pathApi(host);
      if (!paths.isAbsolute(targetPath) || !host.exists(targetPath)) return 'invalid-path';
      const matched = detectionMatch(definition, host);
      if (!matched) return 'unavailable';
      const workingDirectory = paths.dirname(targetPath);
      try {
        if (host.platform === 'darwin') {
          if (definition.id === 'finder') {
            host.launch(['/usr/bin/open', '-R', targetPath]);
          } else if (matched.strategy === 'application' && matched.path) {
            host.launch([
              '/usr/bin/open',
              '-a',
              matched.path,
              definition.kind === 'terminal' || definition.kind === 'file-manager' ? workingDirectory : targetPath
            ]);
          } else if (matched.path) {
            host.launch([matched.path, definition.kind === 'terminal' ? workingDirectory : targetPath], {
              cwd: workingDirectory
            });
          } else {
            return 'unavailable';
          }
        } else if (host.platform === 'win32') {
          const executable = matched.path ?? definition.commands?.[0];
          if (!executable) return 'unavailable';
          if (definition.id === 'explorer') host.launch([executable, `/select,${targetPath}`]);
          else if (definition.kind === 'file-manager') host.launch([executable, workingDirectory]);
          else if (definition.kind === 'terminal') host.launch([executable], { cwd: workingDirectory });
          else host.launch([executable, targetPath], { cwd: workingDirectory });
        } else {
          const executable = matched.path ?? definition.commands?.[0];
          if (!executable) return 'unavailable';
          if (definition.kind === 'file-manager') {
            host.launch(
              executable.endsWith('/gio') ? [executable, 'open', workingDirectory] : [executable, workingDirectory]
            );
          } else if (definition.kind === 'terminal') host.launch([executable], { cwd: workingDirectory });
          else host.launch([executable, targetPath], { cwd: workingDirectory });
        }
        return 'opened';
      } catch {
        return 'failed';
      }
    }
  };
}
