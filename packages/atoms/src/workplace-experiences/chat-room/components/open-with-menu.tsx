'use client';

import type { FilePreviewTarget, OpenWithTarget } from '@monad/protocol';

import { ArrowDown01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useListOpenWithTargetsQuery, useOpenFilePreviewWithMutation } from '@monad/sdk-experience/react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@monad/ui';
import { useState } from 'react';

import { workplaceExperienceT } from '../../i18n.ts';

export function availableOpenWithTargets(targets: readonly OpenWithTarget[]): OpenWithTarget[] {
  return targets.filter(
    ({ available, capabilities }) => available && (capabilities.openFile || capabilities.openDirectory)
  );
}

export function OpenWithMenu({ target }: { target: FilePreviewTarget }): React.ReactElement | null {
  const t = workplaceExperienceT();
  const { data } = useListOpenWithTargetsQuery();
  const [openFile, openState] = useOpenFilePreviewWithMutation();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const targets = availableOpenWithTargets(data?.targets ?? []);
  const selected = targets.find(({ id }) => id === selectedId) ?? targets[0];
  if (!selected) return null;

  const open = async (openWithTarget: OpenWithTarget) => {
    setSelectedId(openWithTarget.id);
    await openFile({ target, targetId: openWithTarget.id })
      .unwrap()
      .catch(() => undefined);
  };
  const label = t('web.workplace.openWithTarget', { target: selected.label });

  return (
    <div className="inline-flex h-8 overflow-hidden rounded-lg border border-sidebar-border bg-background shadow-xs">
      <button
        aria-label={label}
        className="inline-flex min-w-9 items-center justify-center px-2 hover:bg-muted disabled:opacity-50"
        disabled={openState.isLoading}
        onClick={() => void open(selected)}
        title={openState.isError ? t('web.workplace.openWithError') : label}
        type="button"
      >
        {/* biome-ignore lint/performance/noImgElement: icons are daemon-local runtime resources. */}
        <img
          alt=""
          className="size-5 rounded-[4px] object-contain"
          src={selected.iconUrl}
        />
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            aria-label={t('web.workplace.openWith')}
            className="inline-flex w-8 items-center justify-center border-sidebar-border border-l hover:bg-muted disabled:opacity-50"
            disabled={openState.isLoading}
            type="button"
          >
            <HugeiconsIcon
              icon={ArrowDown01Icon}
              size={15}
            />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="max-h-[min(32rem,var(--radix-dropdown-menu-content-available-height))] w-64 overflow-y-auto p-1.5"
          sideOffset={6}
        >
          {targets.map((openWithTarget) => (
            <DropdownMenuItem
              className="gap-3 rounded-md px-2.5 py-2 text-sm"
              key={openWithTarget.id}
              onSelect={() => void open(openWithTarget)}
            >
              {/* biome-ignore lint/performance/noImgElement: icons are daemon-local runtime resources. */}
              <img
                alt=""
                className="size-6 rounded-[5px] object-contain"
                src={openWithTarget.iconUrl}
              />
              <span className="truncate">{openWithTarget.label}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {openState.isError ? (
        <span
          className="sr-only"
          role="alert"
        >
          {t('web.workplace.openWithError')}
        </span>
      ) : null}
    </div>
  );
}
