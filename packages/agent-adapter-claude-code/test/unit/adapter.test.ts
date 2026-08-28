import { expect, test } from 'bun:test';

import { createClaudeCodeAdapter, createClaudeCodeSessionRuntime, parseClaudeCodeStreamJson } from '../../src/index.ts';

test('Claude Code adapter reports its current approval boundary', () => {
  const adapter = createClaudeCodeAdapter({ which: () => '/usr/local/bin/claude', exists: () => false });
  expect(adapter.detect()).toMatchObject({ installed: true, resolvedBinPath: '/usr/local/bin/claude' });
  expect(adapter.capabilities.approvalProxy).toBe(false);
});

test('Claude Code runtime owns stream-json launch and normalizes session completion', () => {
  const definition = createClaudeCodeSessionRuntime({ command: 'claude' }, { workingPath: '/tmp/project' });
  expect(definition.plan.processModel).toBe('resident');
  if (definition.plan.processModel !== 'resident') throw new Error('expected resident runtime');
  expect(definition.plan.launch.args).toContain('stream-json');

  const events = parseClaudeCodeStreamJson(
    [
      JSON.stringify({ type: 'system', subtype: 'init', session_id: 'session-1', cwd: '/tmp/project' }),
      JSON.stringify({ type: 'result', subtype: 'success', result: 'Done' })
    ].join('\n')
  );
  expect(events).toEqual([
    { type: 'session_ref', payload: { providerSessionRef: 'session-1', cwd: '/tmp/project' } },
    { type: 'agent_message', payload: { text: 'Done', final: true } }
  ]);
});
