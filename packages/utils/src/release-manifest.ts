import type { ReleaseManifest, SignedReleaseManifest } from '@monad/protocol';
import type { ReleaseChannel } from './release-version.ts';

import { createPublicKey, verify } from 'node:crypto';
import { releaseManifestSchema, signedReleaseManifestSchema } from '@monad/protocol';

import { normalizeReleaseVersion, releaseChannelOfVersion } from './release-version.ts';

export const RELEASE_MANIFEST_NAME = 'release-manifest.json';
export const DEFAULT_RELEASE_REPOSITORY = 'Monadix-AI/monad';
export const ACTIVE_RELEASE_SIGNING_KEY_ID = 'monad-release-2026-08';

export type ReleaseManifestTrustedKeys = Readonly<Record<string, string>>;

export const RELEASE_MANIFEST_TRUSTED_KEYS: ReleaseManifestTrustedKeys = {
  [ACTIVE_RELEASE_SIGNING_KEY_ID]: `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEA+AMsty6yIzTxT2asK5ULX+SGYOtIiQUZG5EllSQ/gVw=
-----END PUBLIC KEY-----`
};

export interface VerifyReleaseManifestOptions {
  channel?: ReleaseChannel;
  repository?: string;
  tag?: string;
  trustedKeys?: ReleaseManifestTrustedKeys;
}

export function canonicalReleaseManifest(manifest: ReleaseManifest): string {
  return canonicalJson(releaseManifestSchema.parse(manifest));
}

export function verifySignedReleaseManifest(
  value: unknown,
  options: VerifyReleaseManifestOptions = {}
): SignedReleaseManifest {
  const envelope = signedReleaseManifestSchema.parse(value);
  const manifest = envelope.manifest;
  const repository = options.repository ?? DEFAULT_RELEASE_REPOSITORY;
  if (manifest.repository !== repository) {
    throw new Error(`release manifest repository mismatch: expected ${repository}, got ${manifest.repository}`);
  }
  if (options.tag && manifest.tag !== options.tag) {
    throw new Error(`release manifest tag mismatch: expected ${options.tag}, got ${manifest.tag}`);
  }
  if (manifest.version !== normalizeReleaseVersion(manifest.tag)) {
    throw new Error(`release manifest version does not match ${manifest.tag}`);
  }
  const channel = releaseChannelOfVersion(manifest.version);
  if (manifest.channel !== channel) {
    throw new Error(`release manifest channel does not match ${manifest.tag}`);
  }
  if (options.channel && channel !== options.channel) {
    throw new Error(`release manifest channel mismatch: expected ${options.channel}, got ${channel}`);
  }

  const publicKey = (options.trustedKeys ?? RELEASE_MANIFEST_TRUSTED_KEYS)[envelope.signature.keyId];
  if (!publicKey) throw new Error(`release manifest signing key is not trusted: ${envelope.signature.keyId}`);
  const signature = Buffer.from(envelope.signature.value, 'base64');
  const payload = Buffer.from(canonicalReleaseManifest(manifest));
  if (!verify(null, payload, createPublicKey(publicKey), signature)) {
    throw new Error(`release manifest signature is invalid for ${manifest.tag}`);
  }
  return envelope;
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (typeof value !== 'object') throw new Error('release manifest contains a non-JSON value');
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
    .join(',')}}`;
}
