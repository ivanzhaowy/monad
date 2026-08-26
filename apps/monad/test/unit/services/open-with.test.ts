import type { OpenWithPlatform } from '@monad/protocol';

import { describe, expect, test } from 'bun:test';

import { createOpenWithDiscovery, type OpenWithDiscoveryHost } from '#/services/open-with/index.ts';

function host(
  platform: OpenWithPlatform,
  paths: string[],
  env: Record<string, string | undefined> = {}
): OpenWithDiscoveryHost {
  const existing = new Set(paths);
  return {
    platform,
    homeDirectory: platform === 'win32' ? 'C:\\Users\\zeke' : '/Users/zeke',
    env,
    exists: (path) => existing.has(path)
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
});
