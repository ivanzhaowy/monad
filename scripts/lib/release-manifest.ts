import type { ReleaseManifest, SignedReleaseManifest } from '../../packages/protocol/src/release-manifest.ts';

import { createPrivateKey, sign } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { releaseManifestSchema, signedReleaseManifestSchema } from '../../packages/protocol/src/release-manifest.ts';
import {
  ACTIVE_RELEASE_SIGNING_KEY_ID,
  canonicalReleaseManifest,
  DEFAULT_RELEASE_REPOSITORY,
  RELEASE_MANIFEST_NAME
} from '../../packages/utils/src/release-manifest.ts';
import { normalizeReleaseVersion, releaseChannelOfVersion } from '../../packages/utils/src/release-version.ts';
import { isPublicReleaseAsset, validatePublicReleaseAssets } from './public-release-assets.ts';

export interface GenerateReleaseManifestOptions {
  assetsDirectory: string;
  commit: string;
  keyFile: string;
  notesFile?: string;
  outputFile?: string;
  repository?: string;
  tag: string;
}

export async function generateReleaseManifest(options: GenerateReleaseManifestOptions): Promise<SignedReleaseManifest> {
  const names = (await readdir(options.assetsDirectory, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && isPublicReleaseAsset(entry.name))
    .map((entry) => entry.name)
    .sort();
  validatePublicReleaseAssets(names);
  const assets = await Promise.all(
    names.map(async (name) => {
      const file = Bun.file(join(options.assetsDirectory, name));
      const hasher = new Bun.CryptoHasher('sha256');
      for await (const chunk of file.stream()) hasher.update(chunk);
      return { digest: `sha256:${hasher.digest('hex')}`, name, size: file.size };
    })
  );
  const notes = options.notesFile ? await readFile(options.notesFile, 'utf8') : null;
  const version = normalizeReleaseVersion(options.tag);
  const manifest: ReleaseManifest = releaseManifestSchema.parse({
    assets,
    channel: releaseChannelOfVersion(version),
    commit: options.commit.toLowerCase(),
    notes,
    repository: options.repository ?? DEFAULT_RELEASE_REPOSITORY,
    schemaVersion: 1,
    tag: options.tag,
    version
  });
  const privateKey = createPrivateKey(await readFile(options.keyFile, 'utf8'));
  if (privateKey.asymmetricKeyType !== 'ed25519') throw new Error('release signing key must be Ed25519');
  const signature = sign(null, Buffer.from(canonicalReleaseManifest(manifest)), privateKey).toString('base64');
  const envelope = signedReleaseManifestSchema.parse({
    manifest,
    schemaVersion: 1,
    signature: { algorithm: 'ed25519', keyId: ACTIVE_RELEASE_SIGNING_KEY_ID, value: signature }
  });
  await Bun.write(
    options.outputFile ?? join(options.assetsDirectory, RELEASE_MANIFEST_NAME),
    `${JSON.stringify(envelope)}\n`
  );
  return envelope;
}
