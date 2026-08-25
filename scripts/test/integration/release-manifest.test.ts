import { afterEach, expect, test } from 'bun:test';
import { generateKeyPairSync } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  ACTIVE_RELEASE_SIGNING_KEY_ID,
  RELEASE_MANIFEST_NAME,
  verifySignedReleaseManifest
} from '../../../packages/utils/src/release-manifest.ts';
import { generateReleaseManifest } from '../../lib/release-manifest.ts';

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { force: true, recursive: true })));
});

test('release pipeline emits a signed manifest that authenticates every public asset', async () => {
  const root = await mkdtemp(join(tmpdir(), 'monad-release-manifest-'));
  temporaryDirectories.push(root);
  const assetsDirectory = join(root, 'assets');
  await mkdir(assetsDirectory);
  const files = new Map([
    ['install.ps1', 'powershell'],
    ['install.sh', 'shell'],
    ['monad-power-pack.atom-pack.zip', 'power-pack'],
    ['monad-x86_64-unknown-linux-gnu.tar.gz', 'archive']
  ]);
  await Promise.all([...files].map(([name, content]) => writeFile(join(assetsDirectory, name), content)));
  const notesFile = join(root, 'notes.md');
  await writeFile(notesFile, 'Release notes');
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const keyFile = join(root, 'private.pem');
  await writeFile(keyFile, privateKey.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600 });

  const generated = await generateReleaseManifest({
    assetsDirectory,
    commit: 'a'.repeat(40),
    keyFile,
    notesFile,
    tag: 'v1.2.3'
  });
  const persisted = JSON.parse(await Bun.file(join(assetsDirectory, RELEASE_MANIFEST_NAME)).text());
  const verified = verifySignedReleaseManifest(persisted, {
    channel: 'stable',
    trustedKeys: {
      [ACTIVE_RELEASE_SIGNING_KEY_ID]: publicKey.export({ format: 'pem', type: 'spki' }).toString()
    }
  });

  expect({ generated, verified }).toEqual({ generated: persisted, verified: persisted });
  expect(verified.manifest).toEqual({
    assets: [...files].map(([name, content]) => ({
      digest: `sha256:${new Bun.CryptoHasher('sha256').update(content).digest('hex')}`,
      name,
      size: Buffer.byteLength(content)
    })),
    channel: 'stable',
    commit: 'a'.repeat(40),
    notes: 'Release notes',
    repository: 'Monadix-AI/monad',
    schemaVersion: 1,
    tag: 'v1.2.3',
    version: '1.2.3'
  });
});
