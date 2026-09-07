import { expect, test } from 'bun:test';
import { rm } from 'node:fs/promises';
import { connect } from 'node:http2';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ensureTlsCert, findOpenssl } from '@monad/environment/tls';

import { buildDaemonTcpListenOptions } from '#/transports/lifecycle.ts';

test('daemon TCP listener enables HTTP/3 when TLS is configured', () => {
  const options = buildDaemonTcpListenOptions({
    host: '0.0.0.0',
    port: 52749,
    tlsCert: { certPath: '/tmp/monad-cert.pem', keyPath: '/tmp/monad-key.pem' }
  });

  expect(options).toMatchObject({
    hostname: '0.0.0.0',
    port: 52749,
    http3: true,
    tls: {
      cert: Bun.file('/tmp/monad-cert.pem'),
      key: Bun.file('/tmp/monad-key.pem')
    }
  });
});

test('daemon TCP listener does not enable HTTP/3 without TLS', () => {
  const options = buildDaemonTcpListenOptions({ host: '127.0.0.1', port: 52749 });

  expect(options).toEqual({ hostname: '127.0.0.1', maxRequestBodySize: 4 * 1024 * 1024, port: 52749 });
});

test('TLS listener serves HTTP/2 and HTTP/1.1 on the same port', async () => {
  if (!(await findOpenssl())) return;

  const tlsDir = join(tmpdir(), `monad-http2-test-${crypto.randomUUID()}`);
  const tlsCert = await ensureTlsCert(tlsDir);
  const server = Bun.serve({
    ...buildDaemonTcpListenOptions({ host: '127.0.0.1', port: 0, tlsCert }),
    fetch: () => new Response('monad-ok')
  });
  const client = connect(`https://127.0.0.1:${server.port}`, { rejectUnauthorized: false });

  try {
    const request = client.request({ ':path': '/' });
    request.setEncoding('utf8');
    let http2Body = '';
    request.on('data', (chunk) => {
      http2Body += chunk;
    });
    await new Promise<void>((resolve, reject) => {
      request.on('end', resolve);
      request.on('error', reject);
      request.end();
    });

    const http1Response = await fetch(`https://127.0.0.1:${server.port}`, {
      tls: { rejectUnauthorized: false }
    });

    expect({
      http1: { body: await http1Response.text(), status: http1Response.status },
      http2: { body: http2Body, protocol: client.alpnProtocol }
    }).toEqual({
      http1: { body: 'monad-ok', status: 200 },
      http2: { body: 'monad-ok', protocol: 'h2' }
    });
  } finally {
    client.close();
    server.stop(true);
    await rm(tlsDir, { force: true, recursive: true });
  }
});
