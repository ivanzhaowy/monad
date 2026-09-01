import { ArrowDown01Icon, FileCodeIcon, TerminalIcon, Wrench01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { FileReadCard, FileReadCardHeader, type FileReadCardView } from './FileReadCard';
import { DefaultObservationToolPair, ObservationMeta } from './ObservationCard';
import { ShellCard, ShellCardHeader, type ShellCardHeaderLabels, type ShellCardView } from './ShellCard';

export interface ToolCallCardLabels extends ShellCardHeaderLabels {
  copyCode: string;
  copyCommand: string;
  copyOutput: string;
  copyPath: string;
  fileRead: string;
  fileReading: string;
}

export interface ToolCallCardProps {
  labels: ToolCallCardLabels;
  status: 'error' | 'running' | 'success';
  timestamp?: string;
  view: ToolCallCardView;
}

export type ToolCallCardView =
  | { kind: 'file-read'; file: FileReadCardView }
  | { kind: 'generic'; input?: unknown; output?: unknown; provider: string; tool: string }
  | { kind: 'shell'; shell: ShellCardView };

export function ToolCallCard({ labels, status, timestamp, view }: ToolCallCardProps) {
  const shell = view.kind === 'shell' ? view.shell : null;
  const file = view.kind === 'file-read' ? view.file : null;
  const generic = view.kind === 'generic' ? view : null;
  return (
    <details
      className="group/tool rounded-md open:bg-secondary/15"
      data-slot="observation-tool-card"
      data-tool-kind={shell ? 'command' : file ? 'file' : 'tool'}
      data-visual-role={status === 'error' ? 'error' : 'tool'}
    >
      <summary className="group/tool-trigger flex min-h-6 w-full min-w-0 cursor-pointer list-none items-center gap-2 rounded-md px-0 py-0 text-left font-ui text-muted-foreground text-sm leading-5 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring/35 [&::-webkit-details-marker]:hidden">
        <HugeiconsIcon
          aria-hidden="true"
          className="shrink-0 text-muted-foreground/80 transition-colors group-hover/tool-trigger:text-foreground"
          icon={shell ? TerminalIcon : file ? FileCodeIcon : Wrench01Icon}
          size={16}
        />
        <div className="min-w-0 flex-[0_1_auto]">
          {shell ? (
            <ShellCardHeader
              labels={labels}
              view={shell}
            />
          ) : file ? (
            <FileReadCardHeader
              quiet
              title={status === 'running' ? labels.fileReading : labels.fileRead}
              view={file}
            />
          ) : (
            <ObservationMeta
              compact
              label={labels.toolCall}
              preserveTitle
              quiet
              showSource={false}
              source={generic?.provider ?? ''}
              title={generic?.tool ?? ''}
            />
          )}
        </div>
        {status === 'running' ? (
          <span
            aria-hidden="true"
            className="size-1.5 shrink-0 rounded-full bg-accent-blue motion-safe:animate-pulse"
          />
        ) : status === 'error' ? (
          <span
            aria-hidden="true"
            className="size-1.5 shrink-0 rounded-full bg-destructive"
          />
        ) : null}
        <HugeiconsIcon
          aria-hidden="true"
          className="shrink-0 -rotate-90 transition-transform duration-150 group-open/tool:rotate-0"
          icon={ArrowDown01Icon}
          size={14}
        />
        {timestamp ? (
          <time className="ml-auto shrink-0 font-ui text-[10px] text-muted-foreground/70">{timestamp}</time>
        ) : null}
      </summary>
      <div className="py-2">
        {shell ? (
          <ShellCard
            copyCommandLabel={labels.copyCommand}
            copyOutputLabel={labels.copyOutput}
            view={shell}
          />
        ) : file ? (
          <FileReadCard
            copyCodeLabel={labels.copyCode}
            copyPathLabel={labels.copyPath}
            view={file}
          />
        ) : (
          <DefaultObservationToolPair
            callText={displayToolValue(generic?.input)}
            callTool={generic?.tool}
            provider={generic?.provider ?? ''}
            resultText={generic?.output === undefined ? '' : displayToolValue(generic.output)}
            resultTool={generic?.tool}
          />
        )}
      </div>
    </details>
  );
}

function displayToolValue(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === undefined) return '';
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}
