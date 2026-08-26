import type {
  OpenWithDetectionStrategy,
  OpenWithPlatform,
  OpenWithTargetCapabilities,
  OpenWithTargetKind
} from '@monad/protocol';

export interface OpenWithTargetDefinition {
  id: string;
  label: string;
  kind: OpenWithTargetKind;
  icon: string;
  commands?: string[];
  applications?: string[];
  system?: boolean;
  capabilities: OpenWithTargetCapabilities;
}

const editorCapabilities = (remoteWorkspace = false): OpenWithTargetCapabilities => ({
  openFile: true,
  openDirectory: true,
  revealFile: false,
  gotoLocation: true,
  remoteWorkspace
});

const terminalCapabilities: OpenWithTargetCapabilities = {
  openFile: false,
  openDirectory: true,
  revealFile: false,
  gotoLocation: false,
  remoteWorkspace: false
};

const fileManagerCapabilities: OpenWithTargetCapabilities = {
  openFile: true,
  openDirectory: true,
  revealFile: true,
  gotoLocation: false,
  remoteWorkspace: false
};

const target = (
  id: string,
  label: string,
  kind: OpenWithTargetKind,
  options: Pick<OpenWithTargetDefinition, 'commands' | 'applications' | 'system'> & {
    icon?: string;
    capabilities?: OpenWithTargetCapabilities;
  }
): OpenWithTargetDefinition => ({
  id,
  label,
  kind,
  icon: options.icon ?? id,
  commands: options.commands,
  applications: options.applications,
  system: options.system,
  capabilities:
    options.capabilities ??
    (kind === 'editor' ? editorCapabilities() : kind === 'terminal' ? terminalCapabilities : fileManagerCapabilities)
});

const darwinTargets: OpenWithTargetDefinition[] = [
  target('vscode', 'VS Code', 'editor', {
    commands: ['code'],
    applications: ['/Applications/Visual Studio Code.app', '$HOME/Applications/Visual Studio Code.app'],
    capabilities: editorCapabilities(true)
  }),
  target('cursor', 'Cursor', 'editor', {
    commands: ['cursor'],
    applications: ['/Applications/Cursor.app', '$HOME/Applications/Cursor.app'],
    capabilities: editorCapabilities(true)
  }),
  target('vscode-insiders', 'VS Code Insiders', 'editor', {
    commands: ['code-insiders'],
    applications: [
      '/Applications/Visual Studio Code - Insiders.app',
      '$HOME/Applications/Visual Studio Code - Insiders.app'
    ],
    capabilities: editorCapabilities(true)
  }),
  target('vscodium', 'VSCodium', 'editor', {
    commands: ['codium'],
    applications: ['/Applications/VSCodium.app', '$HOME/Applications/VSCodium.app'],
    capabilities: editorCapabilities(true)
  }),
  target('zed', 'Zed', 'editor', {
    commands: ['zed'],
    applications: ['/Applications/Zed.app', '$HOME/Applications/Zed.app'],
    capabilities: editorCapabilities(true)
  }),
  target('windsurf', 'Windsurf', 'editor', {
    commands: ['windsurf'],
    applications: ['/Applications/Windsurf.app', '$HOME/Applications/Windsurf.app'],
    capabilities: editorCapabilities(true)
  }),
  target('kiro', 'Kiro', 'editor', {
    commands: ['kiro'],
    applications: ['/Applications/Kiro.app', '$HOME/Applications/Kiro.app'],
    capabilities: editorCapabilities(true)
  }),
  target('sublime-text', 'Sublime Text', 'editor', {
    commands: ['subl'],
    applications: ['/Applications/Sublime Text.app', '$HOME/Applications/Sublime Text.app']
  }),
  target('nova', 'Nova', 'editor', { applications: ['/Applications/Nova.app', '$HOME/Applications/Nova.app'] }),
  target('bbedit', 'BBEdit', 'editor', {
    commands: ['bbedit'],
    applications: ['/Applications/BBEdit.app', '$HOME/Applications/BBEdit.app']
  }),
  target('textmate', 'TextMate', 'editor', {
    commands: ['mate'],
    applications: ['/Applications/TextMate.app', '$HOME/Applications/TextMate.app']
  }),
  target('intellij-idea', 'IntelliJ IDEA', 'editor', {
    commands: ['idea'],
    applications: ['/Applications/IntelliJ IDEA.app', '/Applications/IntelliJ IDEA Ultimate.app']
  }),
  target('webstorm', 'WebStorm', 'editor', { commands: ['webstorm'], applications: ['/Applications/WebStorm.app'] }),
  target('pycharm', 'PyCharm', 'editor', { commands: ['pycharm'], applications: ['/Applications/PyCharm.app'] }),
  target('goland', 'GoLand', 'editor', { commands: ['goland'], applications: ['/Applications/GoLand.app'] }),
  target('rustrover', 'RustRover', 'editor', {
    commands: ['rustrover'],
    applications: ['/Applications/RustRover.app']
  }),
  target('clion', 'CLion', 'editor', { commands: ['clion'], applications: ['/Applications/CLion.app'] }),
  target('rider', 'Rider', 'editor', { commands: ['rider'], applications: ['/Applications/Rider.app'] }),
  target('datagrip', 'DataGrip', 'editor', { commands: ['datagrip'], applications: ['/Applications/DataGrip.app'] }),
  target('dataspell', 'DataSpell', 'editor', {
    commands: ['dataspell'],
    applications: ['/Applications/DataSpell.app']
  }),
  target('phpstorm', 'PhpStorm', 'editor', { commands: ['phpstorm'], applications: ['/Applications/PhpStorm.app'] }),
  target('rubymine', 'RubyMine', 'editor', { commands: ['rubymine'], applications: ['/Applications/RubyMine.app'] }),
  target('android-studio', 'Android Studio', 'editor', {
    commands: ['studio'],
    applications: ['/Applications/Android Studio.app']
  }),
  target('fleet', 'Fleet', 'editor', { commands: ['fleet'], applications: ['/Applications/Fleet.app'] }),
  target('eclipse', 'Eclipse', 'editor', { applications: ['/Applications/Eclipse.app'] }),
  target('emacs', 'Emacs', 'editor', { commands: ['emacsclient'], applications: ['/Applications/Emacs.app'] }),
  target('macvim', 'MacVim', 'editor', { commands: ['mvim'], applications: ['/Applications/MacVim.app'] }),
  target('finder', 'Finder', 'file-manager', {
    applications: ['/System/Library/CoreServices/Finder.app'],
    system: true
  }),
  target('forklift', 'ForkLift', 'file-manager', { applications: ['/Applications/ForkLift.app'] }),
  target('path-finder', 'Path Finder', 'file-manager', { applications: ['/Applications/Path Finder.app'] }),
  target('terminal', 'Terminal', 'terminal', {
    applications: ['/System/Applications/Utilities/Terminal.app'],
    system: true
  }),
  target('ghostty', 'Ghostty', 'terminal', {
    commands: ['ghostty'],
    applications: ['/Applications/Ghostty.app', '$HOME/Applications/Ghostty.app']
  }),
  target('warp', 'Warp', 'terminal', {
    commands: ['warp'],
    applications: ['/Applications/Warp.app', '$HOME/Applications/Warp.app']
  }),
  target('iterm2', 'iTerm2', 'terminal', {
    applications: ['/Applications/iTerm.app', '$HOME/Applications/iTerm.app']
  }),
  target('kitty', 'Kitty', 'terminal', { commands: ['kitty'], applications: ['/Applications/kitty.app'] }),
  target('wezterm', 'WezTerm', 'terminal', { commands: ['wezterm'], applications: ['/Applications/WezTerm.app'] }),
  target('alacritty', 'Alacritty', 'terminal', {
    commands: ['alacritty'],
    applications: ['/Applications/Alacritty.app']
  }),
  target('hyper', 'Hyper', 'terminal', { commands: ['hyper'], applications: ['/Applications/Hyper.app'] }),
  target('tabby', 'Tabby', 'terminal', { applications: ['/Applications/Tabby.app'] }),
  target('xcode', 'Xcode', 'editor', {
    commands: ['xed'],
    applications: ['/Applications/Xcode.app']
  })
];

const win32Targets: OpenWithTargetDefinition[] = [
  target('vscode', 'VS Code', 'editor', {
    commands: ['code.cmd', 'code.exe'],
    applications: ['$LOCALAPPDATA/Programs/Microsoft VS Code/Code.exe', '$PROGRAMFILES/Microsoft VS Code/Code.exe'],
    capabilities: editorCapabilities(true)
  }),
  target('cursor', 'Cursor', 'editor', {
    commands: ['cursor.cmd', 'cursor.exe'],
    applications: ['$LOCALAPPDATA/Programs/Cursor/Cursor.exe', '$PROGRAMFILES/Cursor/Cursor.exe'],
    capabilities: editorCapabilities(true)
  }),
  target('vscode-insiders', 'VS Code Insiders', 'editor', {
    commands: ['code-insiders.cmd', 'code-insiders.exe'],
    applications: ['$LOCALAPPDATA/Programs/Microsoft VS Code Insiders/Code - Insiders.exe'],
    capabilities: editorCapabilities(true)
  }),
  target('vscodium', 'VSCodium', 'editor', {
    commands: ['codium.cmd', 'codium.exe'],
    applications: ['$LOCALAPPDATA/Programs/VSCodium/VSCodium.exe', '$PROGRAMFILES/VSCodium/VSCodium.exe'],
    capabilities: editorCapabilities(true)
  }),
  target('zed', 'Zed', 'editor', {
    commands: ['zed.exe'],
    applications: ['$LOCALAPPDATA/Programs/Zed/Zed.exe'],
    capabilities: editorCapabilities(true)
  }),
  target('windsurf', 'Windsurf', 'editor', {
    commands: ['windsurf.cmd', 'windsurf.exe'],
    applications: ['$LOCALAPPDATA/Programs/Windsurf/Windsurf.exe'],
    capabilities: editorCapabilities(true)
  }),
  target('kiro', 'Kiro', 'editor', {
    commands: ['kiro.cmd', 'kiro.exe'],
    applications: ['$LOCALAPPDATA/Programs/Kiro/Kiro.exe'],
    capabilities: editorCapabilities(true)
  }),
  target('sublime-text', 'Sublime Text', 'editor', {
    commands: ['subl.exe'],
    applications: ['$PROGRAMFILES/Sublime Text/sublime_text.exe']
  }),
  target('notepad-plus-plus', 'Notepad++', 'editor', {
    commands: ['notepad++.exe'],
    applications: ['$PROGRAMFILES/Notepad++/notepad++.exe']
  }),
  target('intellij-idea', 'IntelliJ IDEA', 'editor', { commands: ['idea.cmd', 'idea64.exe'] }),
  target('webstorm', 'WebStorm', 'editor', { commands: ['webstorm.cmd', 'webstorm64.exe'] }),
  target('pycharm', 'PyCharm', 'editor', { commands: ['pycharm.cmd', 'pycharm64.exe'] }),
  target('goland', 'GoLand', 'editor', { commands: ['goland.cmd', 'goland64.exe'] }),
  target('rustrover', 'RustRover', 'editor', { commands: ['rustrover.cmd', 'rustrover64.exe'] }),
  target('clion', 'CLion', 'editor', { commands: ['clion.cmd', 'clion64.exe'] }),
  target('rider', 'Rider', 'editor', { commands: ['rider.cmd', 'rider64.exe'] }),
  target('datagrip', 'DataGrip', 'editor', { commands: ['datagrip.cmd', 'datagrip64.exe'] }),
  target('dataspell', 'DataSpell', 'editor', { commands: ['dataspell.cmd', 'dataspell64.exe'] }),
  target('phpstorm', 'PhpStorm', 'editor', { commands: ['phpstorm.cmd', 'phpstorm64.exe'] }),
  target('rubymine', 'RubyMine', 'editor', { commands: ['rubymine.cmd', 'rubymine64.exe'] }),
  target('android-studio', 'Android Studio', 'editor', { commands: ['studio64.exe'] }),
  target('eclipse', 'Eclipse', 'editor', { commands: ['eclipse.exe'] }),
  target('azure-data-studio', 'Azure Data Studio', 'editor', {
    commands: ['azuredatastudio.cmd', 'azuredatastudio.exe']
  }),
  target('neovim', 'Neovim', 'editor', { commands: ['nvim.exe'] }),
  target('explorer', 'File Explorer', 'file-manager', { commands: ['explorer.exe'], system: true }),
  target('directory-opus', 'Directory Opus', 'file-manager', {
    commands: ['dopus.exe'],
    applications: ['$PROGRAMFILES/GPSoftware/Directory Opus/dopus.exe']
  }),
  target('total-commander', 'Total Commander', 'file-manager', {
    commands: ['TOTALCMD64.EXE', 'TOTALCMD.EXE'],
    applications: ['$PROGRAMFILES/totalcmd/TOTALCMD64.EXE']
  }),
  target('windows-terminal', 'Windows Terminal', 'terminal', {
    commands: ['wt.exe'],
    applications: ['$LOCALAPPDATA/Microsoft/WindowsApps/wt.exe']
  }),
  target('powershell', 'PowerShell', 'terminal', { commands: ['pwsh.exe', 'powershell.exe'], system: true }),
  target('git-bash', 'Git Bash', 'terminal', {
    commands: ['git-bash.exe'],
    applications: ['$PROGRAMFILES/Git/git-bash.exe']
  }),
  target('cmd', 'Command Prompt', 'terminal', { commands: ['cmd.exe'], system: true }),
  target('wsl', 'WSL', 'terminal', { commands: ['wsl.exe'] }),
  target('warp', 'Warp', 'terminal', {
    commands: ['warp.exe'],
    applications: ['$LOCALAPPDATA/Programs/Warp/Warp.exe']
  }),
  target('wezterm', 'WezTerm', 'terminal', { commands: ['wezterm.exe'] }),
  target('alacritty', 'Alacritty', 'terminal', { commands: ['alacritty.exe'] }),
  target('kitty', 'Kitty', 'terminal', { commands: ['kitty.exe'] }),
  target('hyper', 'Hyper', 'terminal', { commands: ['hyper.cmd', 'Hyper.exe'] }),
  target('tabby', 'Tabby', 'terminal', { commands: ['Tabby.exe'] }),
  target('cmder', 'Cmder', 'terminal', { commands: ['Cmder.exe'] }),
  target('conemu', 'ConEmu', 'terminal', { commands: ['ConEmu64.exe', 'ConEmu.exe'] }),
  target('visual-studio', 'Visual Studio', 'editor', {
    applications: [
      '$PROGRAMFILES/Microsoft Visual Studio/2022/Community/Common7/IDE/devenv.exe',
      '$PROGRAMFILES/Microsoft Visual Studio/2022/Professional/Common7/IDE/devenv.exe'
    ]
  })
];

const linuxTargets: OpenWithTargetDefinition[] = [
  target('vscode', 'VS Code', 'editor', { commands: ['code'], capabilities: editorCapabilities(true) }),
  target('cursor', 'Cursor', 'editor', { commands: ['cursor'], capabilities: editorCapabilities(true) }),
  target('vscode-insiders', 'VS Code Insiders', 'editor', {
    commands: ['code-insiders'],
    capabilities: editorCapabilities(true)
  }),
  target('vscodium', 'VSCodium', 'editor', { commands: ['codium'], capabilities: editorCapabilities(true) }),
  target('zed', 'Zed', 'editor', { commands: ['zed'], capabilities: editorCapabilities(true) }),
  target('windsurf', 'Windsurf', 'editor', { commands: ['windsurf'], capabilities: editorCapabilities(true) }),
  target('kiro', 'Kiro', 'editor', { commands: ['kiro'], capabilities: editorCapabilities(true) }),
  target('sublime-text', 'Sublime Text', 'editor', { commands: ['subl'] }),
  target('intellij-idea', 'IntelliJ IDEA', 'editor', { commands: ['idea'] }),
  target('webstorm', 'WebStorm', 'editor', { commands: ['webstorm'] }),
  target('pycharm', 'PyCharm', 'editor', { commands: ['pycharm'] }),
  target('goland', 'GoLand', 'editor', { commands: ['goland'] }),
  target('rustrover', 'RustRover', 'editor', { commands: ['rustrover'] }),
  target('clion', 'CLion', 'editor', { commands: ['clion'] }),
  target('rider', 'Rider', 'editor', { commands: ['rider'] }),
  target('datagrip', 'DataGrip', 'editor', { commands: ['datagrip'] }),
  target('dataspell', 'DataSpell', 'editor', { commands: ['dataspell'] }),
  target('phpstorm', 'PhpStorm', 'editor', { commands: ['phpstorm'] }),
  target('rubymine', 'RubyMine', 'editor', { commands: ['rubymine'] }),
  target('android-studio', 'Android Studio', 'editor', { commands: ['studio', 'android-studio'] }),
  target('fleet', 'Fleet', 'editor', { commands: ['fleet'] }),
  target('eclipse', 'Eclipse', 'editor', { commands: ['eclipse'] }),
  target('emacs', 'Emacs', 'editor', { commands: ['emacsclient', 'emacs'] }),
  target('neovim', 'Neovim', 'editor', { commands: ['nvim'] }),
  target('vim', 'Vim', 'editor', { commands: ['gvim', 'vim'] }),
  target('files', 'Files', 'file-manager', { commands: ['gio', 'xdg-open'] }),
  target('nautilus', 'Nautilus', 'file-manager', { commands: ['nautilus'] }),
  target('dolphin', 'Dolphin', 'file-manager', { commands: ['dolphin'] }),
  target('thunar', 'Thunar', 'file-manager', { commands: ['thunar'] }),
  target('nemo', 'Nemo', 'file-manager', { commands: ['nemo'] }),
  target('pcmanfm', 'PCManFM', 'file-manager', { commands: ['pcmanfm'] }),
  target('terminal', 'Terminal', 'terminal', {
    commands: ['gnome-terminal', 'konsole', 'xfce4-terminal'],
    system: false
  }),
  target('ghostty', 'Ghostty', 'terminal', { commands: ['ghostty'] }),
  target('kitty', 'Kitty', 'terminal', { commands: ['kitty'] }),
  target('alacritty', 'Alacritty', 'terminal', { commands: ['alacritty'] }),
  target('wezterm', 'WezTerm', 'terminal', { commands: ['wezterm'] }),
  target('warp', 'Warp', 'terminal', { commands: ['warp-terminal', 'warp'] }),
  target('konsole', 'Konsole', 'terminal', { commands: ['konsole'] }),
  target('gnome-terminal', 'GNOME Terminal', 'terminal', { commands: ['gnome-terminal'] }),
  target('xfce-terminal', 'Xfce Terminal', 'terminal', { commands: ['xfce4-terminal'] }),
  target('tilix', 'Tilix', 'terminal', { commands: ['tilix'] }),
  target('terminator', 'Terminator', 'terminal', { commands: ['terminator'] }),
  target('hyper', 'Hyper', 'terminal', { commands: ['hyper'] }),
  target('tabby', 'Tabby', 'terminal', { commands: ['tabby'] })
];

export function openWithTargetDefinitions(platform: OpenWithPlatform): OpenWithTargetDefinition[] {
  if (platform === 'darwin') return darwinTargets;
  if (platform === 'win32') return win32Targets;
  return linuxTargets;
}

export function detectionStrategies(definition: OpenWithTargetDefinition): OpenWithDetectionStrategy[] {
  return [
    ...(definition.applications?.length ? (['application'] as const) : []),
    ...(definition.commands?.length ? (['command'] as const) : []),
    ...(definition.system ? (['system'] as const) : [])
  ];
}
