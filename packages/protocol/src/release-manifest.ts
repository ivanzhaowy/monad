import { z } from 'zod';

const releaseTagSchema = z
  .string()
  .max(128)
  .regex(/^v\d+\.\d+\.\d+(?:-(?:beta|nightly)(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/);

export const releaseManifestAssetSchema = z
  .object({
    digest: z.string().regex(/^sha256:[0-9a-f]{64}$/),
    name: z
      .string()
      .min(1)
      .max(255)
      .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/),
    size: z
      .number()
      .int()
      .positive()
      .max(1024 * 1024 * 1024)
  })
  .strict();

export type ReleaseManifestAsset = z.infer<typeof releaseManifestAssetSchema>;

export const releaseManifestSchema = z
  .object({
    assets: z.array(releaseManifestAssetSchema).min(1).max(64),
    channel: z.enum(['stable', 'beta', 'nightly']),
    commit: z.string().regex(/^[0-9a-f]{40}$/),
    notes: z
      .string()
      .max(64 * 1024)
      .nullable(),
    repository: z
      .string()
      .min(3)
      .max(200)
      .regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/),
    schemaVersion: z.literal(1),
    tag: releaseTagSchema,
    version: z.string().min(5).max(127)
  })
  .strict()
  .superRefine((manifest, context) => {
    const names = new Set<string>();
    for (const [index, asset] of manifest.assets.entries()) {
      if (names.has(asset.name)) {
        context.addIssue({ code: 'custom', message: `duplicate release asset ${asset.name}`, path: ['assets', index] });
      }
      names.add(asset.name);
    }
  });

export type ReleaseManifest = z.infer<typeof releaseManifestSchema>;

export const signedReleaseManifestSchema = z
  .object({
    manifest: releaseManifestSchema,
    schemaVersion: z.literal(1),
    signature: z
      .object({
        algorithm: z.literal('ed25519'),
        keyId: z
          .string()
          .min(1)
          .max(128)
          .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/),
        value: z.string().regex(/^[A-Za-z0-9+/]{86}==$/)
      })
      .strict()
  })
  .strict();

export type SignedReleaseManifest = z.infer<typeof signedReleaseManifestSchema>;
