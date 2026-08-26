import type { ShellCardView } from '@monad/ui';
import type { ObservationItem } from './types.ts';

import { ShellCardHeader } from '@monad/ui';

import { workplaceExperienceT } from '../../../i18n.ts';
import { commandToolView } from './command-card.tsx';

export { ShellCard as ShellToolCard } from '@monad/ui';

export function ShellToolHeader({ view }: { view: ShellCardView }) {
  const t = workplaceExperienceT();
  const headerView =
    view.provider === 'codex' || view.type.toLowerCase() === 'bash' ? { ...view, title: t('web.tools.shell') } : view;
  return (
    <ShellCardHeader
      labels={{
        completed: t('web.plan.statusCompleted'),
        exitCode: (code) => t('web.workplace.shell.exitCode', { code }),
        running: t('web.plan.statusInProgress'),
        toolCall: t('web.workplace.shell.toolCall')
      }}
      view={headerView}
    />
  );
}

export function shellToolView(
  call: ObservationItem,
  result: ObservationItem | undefined,
  provider: string
): ShellCardView | null {
  if (call.tool?.category !== 'shell') return null;
  const view = commandToolView(call, result ?? call, provider);
  if (!view?.command) return null;
  const t = workplaceExperienceT();
  const summary = claudeShellSummary(call, provider);
  const resultOutput = result?.tool?.output;
  const output =
    view.output ?? (resultOutput === '' || resultOutput === null ? t('web.workplace.shell.noOutput') : undefined);
  return {
    command: view.command,
    provider: view.provider,
    type: view.type,
    ...(summary ? { summary } : {}),
    ...(view.cwd === undefined ? {} : { cwd: view.cwd }),
    ...(view.durationMs === undefined ? {} : { durationMs: view.durationMs }),
    ...(view.exitCode === undefined ? {} : { exitCode: view.exitCode }),
    ...(output === undefined ? {} : { output }),
    ...(view.status === undefined ? {} : { status: view.status })
  };
}

export function shellToolFailed(view: ShellCardView): boolean {
  if (view.exitCode !== undefined) return false;
  const status = view.status?.trim().toLowerCase();
  return status === 'error' || status === 'failed';
}

export function shellToolVisualStatus(view: ShellCardView, completed: boolean): 'error' | 'running' | undefined {
  if (shellToolFailed(view)) return 'error';
  return completed ? undefined : 'running';
}

function claudeShellSummary(call: ObservationItem, provider: string): string | undefined {
  if (provider !== 'claude-code' || call.tool?.name.toLowerCase() !== 'bash') return undefined;
  const input = call.tool.input;
  if (!input || typeof input !== 'object' || Array.isArray(input)) return undefined;
  const description = (input as Record<string, unknown>).description;
  return typeof description === 'string' ? description.trim() || undefined : undefined;
}
