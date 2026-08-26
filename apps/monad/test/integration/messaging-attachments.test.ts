import { expect, test } from 'bun:test';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  messageAttachmentPresentations,
  messageTextWithAttachments,
  persistMessageAttachmentPresentations
} from '#/handlers/session/handlers/messaging-attachments.ts';
import { buildHandlers, makeTestPaths, mockModel, stubModelDeps } from '../helpers.ts';

const BINARY_ATTACHMENT = {
  kind: 'file',
  name: '2.mp4',
  mediaType: 'video/mp4',
  size: 3,
  dataBase64: 'bXA0'
} as const;

test('message attachment presentations retain display metadata and discard inline payloads', () => {
  const attachments = messageAttachmentPresentations(
    [
      {
        kind: 'image',
        name: 'diagram.png',
        mediaType: 'image/png',
        size: 4321,
        dataBase64: 'sensitive-image-payload'
      },
      {
        kind: 'text',
        name: 'notes.md',
        mediaType: 'text/markdown',
        size: 42,
        text: 'sensitive inline notes'
      },
      { kind: 'file-meta', name: 'archive.zip', mediaType: 'application/zip', size: 9000 }
    ],
    {
      createdAt: '2026-07-19T00:00:00.000Z',
      newAttachmentId: (index) => `att_TEST0000000${index}` as `att_${string}`
    }
  );

  expect(attachments).toEqual([
    {
      id: 'att_TEST00000000',
      name: 'diagram.png',
      mime: 'image/png',
      bytes: 4321,
      createdAt: '2026-07-19T00:00:00.000Z'
    },
    {
      id: 'att_TEST00000001',
      name: 'notes.md',
      mime: 'text/markdown',
      bytes: 42,
      createdAt: '2026-07-19T00:00:00.000Z'
    },
    {
      id: 'att_TEST00000002',
      name: 'archive.zip',
      mime: 'application/zip',
      bytes: 9000,
      createdAt: '2026-07-19T00:00:00.000Z'
    }
  ]);
});

test('persisted message attachments retain reloadable image content', async () => {
  const storageDir = await mkdtemp(join(tmpdir(), 'monad-message-attachments-'));
  const registered: Array<{ id: string; path: string }> = [];
  try {
    const attachments = await persistMessageAttachmentPresentations(
      [
        {
          kind: 'image',
          name: 'diagram.png',
          mediaType: 'image/png',
          size: 3,
          dataBase64: 'cG5n'
        }
      ],
      {
        storageDir,
        createdAt: '2026-07-28T00:00:00.000Z',
        newAttachmentId: () => 'att_TEST00000000',
        registerAttachments: (records) => {
          registered.push(...records);
          return records.map(({ id, path, name, mime, bytes, createdAt }) => ({
            id: id as `att_${string}`,
            path,
            name,
            mime,
            bytes,
            createdAt
          }));
        },
        sessionId: 'ses_TEST00000000'
      }
    );

    expect({
      attachments,
      content: await Bun.file(registered[0]?.path ?? '').text()
    }).toEqual({
      attachments: [
        {
          id: 'att_TEST00000000',
          name: 'diagram.png',
          mime: 'image/png',
          bytes: 3,
          createdAt: '2026-07-28T00:00:00.000Z',
          path: registered[0]?.path
        }
      ],
      content: 'png'
    });
  } finally {
    await rm(storageDir, { force: true, recursive: true });
  }
});

test('uploaded binary files persist inside Monad session storage and provide an accessible prompt path', async () => {
  const storageDir = await mkdtemp(join(tmpdir(), 'monad-session-storage-'));
  const registered: Array<{ id: string; path: string }> = [];
  try {
    const source = [BINARY_ATTACHMENT];
    const attachments = await persistMessageAttachmentPresentations(source, {
      storageDir,
      createdAt: '2026-07-28T00:00:00.000Z',
      newAttachmentId: () => 'att_TEST00000001',
      registerAttachments: (records) => {
        registered.push(...records);
        return records.map(({ id, path, name, mime, bytes, createdAt }) => ({
          id: id as `att_${string}`,
          path,
          name,
          mime,
          bytes,
          createdAt
        }));
      },
      sessionId: 'ses_TEST00000000'
    });

    expect({
      content: await Bun.file(registered[0]?.path ?? '').text(),
      prompt: messageTextWithAttachments('Inspect this', source, attachments)
    }).toEqual({
      content: 'mp4',
      prompt: `Inspect this

<attachments>
Attachment 1: 2.mp4 (video/mp4, 3 bytes)
[uploaded file available at ${registered[0]?.path}]
</attachments>`
    });
  } finally {
    await rm(storageDir, { force: true, recursive: true });
  }
});

test('session send stores uploads in the Monad Home project session directory', async () => {
  const home = await mkdtemp(join(tmpdir(), 'monad-session-send-attachments-'));
  const handlers = buildHandlers(mockModel(['unused']), { ...stubModelDeps(), paths: makeTestPaths(home) });

  try {
    const { projectId } = await handlers.session.createProject({ title: 'attachment storage project' });
    const { sessionId } = await handlers.session.createProjectSession({ projectId, title: 'attachment storage' });
    await handlers.session.send({
      attachments: [BINARY_ATTACHMENT],
      generate: false,
      sessionId,
      text: ''
    });

    const storageDir = join(home, 'workplace', projectId, 'sessions', sessionId, 'attachments');
    const attachmentEntries = await readdir(storageDir);
    expect(attachmentEntries.map((entry) => entry.replace(/^att_[A-Za-z0-9]+-/, 'att_ID-'))).toEqual(['att_ID-2.mp4']);
  } finally {
    await rm(home, { force: true, recursive: true });
  }
});
