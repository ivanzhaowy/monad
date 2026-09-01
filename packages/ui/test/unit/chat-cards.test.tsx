import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

import { rawEventRecordsText } from '../../src/components/RawInspectableCard';
import { ToolCallCard } from '../../src/components/ToolCallCard';

const toolLabels = {
  completed: 'Completed',
  copyCode: 'Copy code',
  copyCommand: 'Copy command',
  copyOutput: 'Copy output',
  copyPath: 'Copy path',
  exitCode: (code: number) => `Exit ${code}`,
  fileRead: 'Read',
  fileReading: 'Reading',
  running: 'Running',
  toolCall: 'Tool call'
};

test('rawEventRecordsText preserves provider record order and exact text', () => {
  expect(
    rawEventRecordsText([
      { id: '1', text: '{"type":"call"}' },
      { id: '2', text: ' {"type":"result"} ' }
    ])
  ).toBe('{"type":"call"}\n {"type":"result"} ');
});

test('ToolCallCard maps a session shell result into the shared shell presentation', () => {
  const markup = renderToStaticMarkup(
    <ToolCallCard
      labels={toolLabels}
      status="success"
      view={{
        kind: 'shell',
        shell: {
          command: 'bun run typecheck',
          exitCode: 0,
          output: 'Typecheck passed',
          provider: 'monad',
          status: 'success',
          type: 'shell_exec'
        }
      }}
    />
  );

  expect({
    command: markup.includes('bun run typecheck'),
    shellPresentation: markup.includes('data-slot="shell-tool-card"'),
    toolKind: markup.includes('data-tool-kind="command"'),
    output: markup.includes('Typecheck passed')
  }).toEqual({ command: true, shellPresentation: true, toolKind: true, output: true });
});
