import { expect, test } from 'bun:test';

import { createCodexAdapter, createCodexSessionRuntime, parseCodexSessionJsonl } from '../../src/index.ts';

test('Codex adapter detects the app binary and advertises approval proxy support', () => {
  const adapter = createCodexAdapter({ which: () => undefined, exists: (path) => path.endsWith('/codex') });
  expect(adapter.detect()).toMatchObject({ installed: true, command: 'codex' });
  expect(adapter.capabilities.approvalProxy).toBe(true);
});

test('Codex runtime owns app-server launch and explicit turn settlement', async () => {
  const definition = createCodexSessionRuntime(
    { command: 'codex', args: [] },
    { workingPath: '/tmp/project', skipProviderApprovals: true }
  );
  expect(definition.plan.processModel).toBe('resident');
  if (definition.plan.processModel !== 'resident') throw new Error('expected resident runtime');
  expect(definition.plan.launch.args).toContain('app-server');
  expect(definition.plan.launch.args).toContain('never');

  const handle = {};
  expect(parseCodexSessionJsonl('{"method":"turn/started","params":{"turn":{"id":"turn-1"}}}\n', handle)).toEqual([
    { type: 'turn_started', payload: { turnId: 'turn-1' } }
  ]);
  expect(
    parseCodexSessionJsonl(
      '{"method":"turn/completed","params":{"turn":{"id":"turn-1","status":"completed"}}}\n',
      handle
    )
  ).toEqual([{ type: 'turn_completed', payload: { turnId: 'turn-1', outcome: 'completed' } }]);
});
