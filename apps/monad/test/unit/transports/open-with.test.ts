import type { createDaemonHandlers } from '#/handlers/daemon-handlers/index.ts';

import { expect, test } from 'bun:test';

import { createOpenWithController } from '#/transports/http/open-with.ts';

function controller() {
  const handlers = {
    openWith: {
      listTargets: async () => ({ platform: 'linux' as const, targets: [] }),
      getIcon: async (id: string) =>
        id === 'vscode'
          ? {
              body: '<svg>icon</svg>',
              contentType: 'image/svg+xml; charset=utf-8',
              source: 'generated' as const
            }
          : null
    }
  } as unknown as ReturnType<typeof createDaemonHandlers>;
  return createOpenWithController(handlers);
}

test('serves a renderable target icon with its source metadata', async () => {
  const response = await controller().handle(new Request('http://localhost/open-with/targets/vscode/icon'));

  expect({
    status: response.status,
    contentType: response.headers.get('content-type'),
    source: response.headers.get('x-monad-icon-source'),
    body: await response.text()
  }).toEqual({
    status: 200,
    contentType: 'image/svg+xml; charset=utf-8',
    source: 'generated',
    body: '<svg>icon</svg>'
  });
});

test('rejects icon ids outside the target registry', async () => {
  const response = await controller().handle(new Request('http://localhost/open-with/targets/not-supported/icon'));

  expect({ status: response.status, body: await response.text() }).toEqual({ status: 404, body: 'Not Found' });
});
