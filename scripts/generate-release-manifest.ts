#!/usr/bin/env bun

import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { generateReleaseManifest } from './lib/release-manifest.ts';

const { values } = parseArgs({
  args: Bun.argv.slice(2),
  options: {
    assets: { type: 'string' },
    commit: { type: 'string' },
    'key-file': { type: 'string' },
    'notes-file': { type: 'string' },
    out: { type: 'string' },
    repository: { type: 'string' },
    tag: { type: 'string' }
  },
  strict: true
});

if (!values.assets || !values.commit || !values['key-file'] || !values.tag) {
  throw new Error(
    'usage: generate-release-manifest.ts --assets <dir> --commit <sha> --key-file <pem> --tag <tag> [--notes-file <path>] [--out <path>]'
  );
}

const envelope = await generateReleaseManifest({
  assetsDirectory: resolve(values.assets),
  commit: values.commit,
  keyFile: resolve(values['key-file']),
  ...(values['notes-file'] ? { notesFile: resolve(values['notes-file']) } : {}),
  ...(values.out ? { outputFile: resolve(values.out) } : {}),
  ...(values.repository ? { repository: values.repository } : {}),
  tag: values.tag
});
process.stdout.write(
  `Signed ${envelope.manifest.tag} release manifest with ${envelope.manifest.assets.length} assets\n`
);
