import type { createDaemonHandlers } from '#/handlers/daemon-handlers/index.ts';

import { daemonHttpContract } from '@monad/protocol';
import { Elysia } from 'elysia';

export function createOpenWithController(handlers: ReturnType<typeof createDaemonHandlers>) {
  return new Elysia()
    .get('/open-with/targets', () => handlers.openWith.listTargets(), {
      response: daemonHttpContract.openWith.targets.response,
      detail: {
        summary: 'List Open With targets',
        description: 'All built-in targets for this host, including unavailable targets and discovery metadata.'
      }
    })
    .get(
      '/open-with/targets/:id/icon',
      async ({ params }) => {
        const icon = await handlers.openWith.getIcon(params.id);
        if (!icon) return new Response('Not Found', { status: 404 });
        return new Response(icon.body, {
          headers: {
            'cache-control': 'public, max-age=86400',
            'content-type': icon.contentType,
            'x-content-type-options': 'nosniff',
            'x-monad-icon-source': icon.source
          }
        });
      },
      {
        detail: {
          summary: 'Read an Open With target icon',
          tags: ['http-only']
        }
      }
    );
}
