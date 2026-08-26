import type { OpenWithPlatform } from '@monad/protocol';

import { describe, expect, test } from 'bun:test';

import { createOpenWithDiscovery, type OpenWithDiscoveryHost } from '#/services/open-with/index.ts';

function host(
  platform: OpenWithPlatform,
  paths: string[],
  env: Record<string, string | undefined> = {},
  launches: Array<{ command: string[]; cwd?: string }> = []
): OpenWithDiscoveryHost {
  const existing = new Set(paths);
  return {
    platform,
    homeDirectory: platform === 'win32' ? 'C:\\Users\\zeke' : '/Users/zeke',
    env,
    exists: (path) => existing.has(path),
    launch: (command, options) => launches.push({ command, ...(options?.cwd ? { cwd: options.cwd } : {}) })
  };
}

describe('Open With target discovery', () => {
  test('lists every macOS target and reports installed, command, and system matches', async () => {
    const discovery = createOpenWithDiscovery({
      host: host('darwin', ['/usr/local/bin/code', '/Applications/Xcode.app'], {
        PATH: '/usr/local/bin:/usr/bin'
      })
    });
    const result = await discovery.listTargets();

    expect(result.platform).toBe('darwin');
    expect(result.targets.map(({ id }) => id)).toEqual([
      'vscode',
      'cursor',
      'vscode-insiders',
      'vscodium',
      'zed',
      'windsurf',
      'kiro',
      'sublime-text',
      'nova',
      'bbedit',
      'textmate',
      'intellij-idea',
      'webstorm',
      'pycharm',
      'goland',
      'rustrover',
      'clion',
      'rider',
      'datagrip',
      'dataspell',
      'phpstorm',
      'rubymine',
      'android-studio',
      'fleet',
      'eclipse',
      'emacs',
      'macvim',
      'finder',
      'forklift',
      'path-finder',
      'terminal',
      'ghostty',
      'warp',
      'iterm2',
      'kitty',
      'wezterm',
      'alacritty',
      'hyper',
      'tabby',
      'xcode'
    ]);
    expect(result.targets.find(({ id }) => id === 'vscode')).toEqual({
      id: 'vscode',
      label: 'VS Code',
      kind: 'editor',
      icon: 'vscode',
      iconUrl: '/v1/open-with/targets/vscode/icon',
      source: 'built-in',
      available: true,
      detection: { strategies: ['application', 'command'], matchedStrategy: 'command' },
      capabilities: {
        openFile: true,
        openDirectory: true,
        revealFile: false,
        gotoLocation: true,
        remoteWorkspace: true
      }
    });
    expect(result.targets.find(({ id }) => id === 'finder')?.detection.matchedStrategy).toBe('system');
    expect(result.targets.find(({ id }) => id === 'cursor')?.available).toBe(false);
    expect(result.targets.find(({ id }) => id === 'xcode')?.detection.matchedStrategy).toBe('application');
    expect(await discovery.getIcon('missing')).toBeNull();
    expect(await discovery.getIcon('vscode')).toEqual({
      body: expect.stringContaining('<svg'),
      contentType: 'image/svg+xml; charset=utf-8',
      source: 'generated'
    });
  });

  test('uses Windows path semantics when discovery is injected from another host OS', async () => {
    const result = await createOpenWithDiscovery({
      host: host('win32', ['C:\\Tools\\cursor.cmd'], { Path: 'C:\\Tools;C:\\Windows' })
    }).listTargets();

    expect(
      result.targets.filter(({ available }) => available).map(({ id, detection }) => [id, detection.matchedStrategy])
    ).toEqual([
      ['cursor', 'command'],
      ['explorer', 'system'],
      ['powershell', 'system'],
      ['cmd', 'system']
    ]);
  });

  test('does not assume a Linux desktop and detects available commands from PATH', async () => {
    const result = await createOpenWithDiscovery({
      host: host('linux', ['/usr/bin/xdg-open', '/opt/bin/kitty'], { PATH: '/usr/bin:/opt/bin' })
    }).listTargets();

    expect(result.targets.filter(({ available }) => available).map(({ id }) => id)).toEqual(['files', 'kitty']);
    expect(result.targets.find(({ id }) => id === 'terminal')?.available).toBe(false);
  });

  test('launches only registered and available targets without a shell', () => {
    const launches: Array<{ command: string[]; cwd?: string }> = [];
    const discovery = createOpenWithDiscovery({
      host: host('darwin', ['/Applications/Visual Studio Code.app', '/workspace/report.ts'], {}, launches)
    });

    expect([
      discovery.openTarget('vscode', '/workspace/report.ts'),
      discovery.openTarget('missing', '/workspace/report.ts'),
      discovery.openTarget('cursor', '/workspace/report.ts'),
      discovery.openTarget('vscode', 'relative/report.ts')
    ]).toEqual(['opened', 'unknown', 'unavailable', 'invalid-path']);
    expect(launches).toEqual([
      {
        command: ['/usr/bin/open', '-a', '/Applications/Visual Studio Code.app', '/workspace/report.ts']
      }
    ]);
  });

  test('uses Windows working-directory semantics when launching a terminal', () => {
    const launches: Array<{ command: string[]; cwd?: string }> = [];
    const discovery = createOpenWithDiscovery({
      host: host('win32', ['C:\\Tools\\wt.exe', 'C:\\workspace\\report.ts'], { Path: 'C:\\Tools' }, launches)
    });

    expect(discovery.openTarget('windows-terminal', 'C:\\workspace\\report.ts')).toBe('opened');
    expect(launches).toEqual([{ command: ['C:\\Tools\\wt.exe'], cwd: 'C:\\workspace' }]);
  });

  test('uses each platform file manager command contract', () => {
    const macLaunches: Array<{ command: string[]; cwd?: string }> = [];
    const linuxLaunches: Array<{ command: string[]; cwd?: string }> = [];
    const windowsLaunches: Array<{ command: string[]; cwd?: string }> = [];

    const mac = createOpenWithDiscovery({
      host: host('darwin', ['/Applications/ForkLift.app', '/workspace/report.ts'], {}, macLaunches)
    });
    const linux = createOpenWithDiscovery({
      host: host('linux', ['/usr/bin/gio', '/workspace/report.ts'], { PATH: '/usr/bin' }, linuxLaunches)
    });
    const windows = createOpenWithDiscovery({
      host: host(
        'win32',
        ['C:\\Tools\\TOTALCMD64.EXE', 'C:\\workspace\\report.ts'],
        { Path: 'C:\\Tools' },
        windowsLaunches
      )
    });

    expect([
      mac.openTarget('forklift', '/workspace/report.ts'),
      linux.openTarget('files', '/workspace/report.ts'),
      windows.openTarget('total-commander', 'C:\\workspace\\report.ts')
    ]).toEqual(['opened', 'opened', 'opened']);
    expect(macLaunches).toEqual([{ command: ['/usr/bin/open', '-a', '/Applications/ForkLift.app', '/workspace'] }]);
    expect(linuxLaunches).toEqual([{ command: ['/usr/bin/gio', 'open', '/workspace'] }]);
    expect(windowsLaunches).toEqual([{ command: ['C:\\Tools\\TOTALCMD64.EXE', 'C:\\workspace'] }]);
  });
});
