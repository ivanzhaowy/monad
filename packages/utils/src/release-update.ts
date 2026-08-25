import {
  DEFAULT_RELEASE_REPOSITORY,
  RELEASE_MANIFEST_NAME,
  type ReleaseManifestTrustedKeys,
  verifySignedReleaseManifest
} from './release-manifest.ts';
import {
  compareReleaseVersions,
  normalizeReleaseVersion,
  type ReleaseChannel,
  releaseChannelOfVersion
} from './release-version.ts';

export * from './release-version.ts';

export interface ResolvedRelease {
  tag: string;
  version: string;
  notes: string | null;
  verification: 'github-immutable' | 'signed-manifest' | 'unverified';
  assets: ResolvedReleaseAsset[];
}

export interface ResolvedReleaseAsset {
  name: string;
  url: string;
  size: number;
  digest: string | null;
}

export type ReleaseFetch = (...args: Parameters<typeof fetch>) => ReturnType<typeof fetch>;

export interface ResolveReleaseOptions {
  apiBaseUrl?: string;
  downloadBaseUrl?: string;
  fetch?: ReleaseFetch;
  repository?: string;
  trustedKeys?: ReleaseManifestTrustedKeys;
  userAgent?: string;
}

interface GithubRelease {
  assets?: unknown;
  body?: unknown;
  draft?: unknown;
  immutable?: unknown;
  prerelease?: unknown;
  tag_name?: unknown;
}

interface GithubReleaseAsset {
  browser_download_url?: unknown;
  digest?: unknown;
  name?: unknown;
  size?: unknown;
}

const MAX_MANIFEST_BYTES = 256 * 1024;

export async function resolveRelease(
  channel: ReleaseChannel,
  options: ResolveReleaseOptions = {}
): Promise<ResolvedRelease | null> {
  const repository = options.repository ?? DEFAULT_RELEASE_REPOSITORY;
  const apiBaseUrl = options.apiBaseUrl ?? `https://api.github.com/repos/${repository}`;
  const downloadBaseUrl = options.downloadBaseUrl ?? 'https://github.com';
  const fetchImpl = options.fetch ?? fetch;
  const headers = { 'User-Agent': options.userAgent ?? 'monad-upgrade' };

  if (channel === 'stable') {
    const manifest = await fetchReleaseManifest(
      `${releaseDownloadRoot(downloadBaseUrl, repository)}/latest/download/${RELEASE_MANIFEST_NAME}`,
      channel,
      options,
      headers
    );
    if (manifest) return manifest;
    const response = await fetchImpl(`${apiBaseUrl}/releases/latest`, { headers });
    if (response.ok) return githubRelease(await response.json());
    const redirect = await fetchImpl(`${downloadBaseUrl}/${repository}/releases/latest`, {
      headers,
      redirect: 'manual'
    });
    const location = redirect.headers.get('location') ?? redirect.url;
    const tag = location.match(/\/releases\/tag\/([^/?#]+)/)?.[1];
    return tag
      ? { tag, version: normalizeReleaseVersion(tag), notes: null, verification: 'unverified', assets: [] }
      : null;
  }

  const response = await fetchImpl(`${apiBaseUrl}/releases?per_page=50`, { headers });
  if (!response.ok) return null;
  const payload: unknown = await response.json();
  const releases = Array.isArray(payload) ? payload : [];
  const candidates = releases.flatMap((value) => {
    const release = githubRelease(value);
    if (!release || !isChannelTag(release.tag, channel)) return [];
    const raw = value as GithubRelease;
    if (raw.draft === true || raw.prerelease !== true) return [];
    return [release];
  });
  const candidate = candidates.sort((a, b) => compareReleaseVersions(b.version, a.version))[0] ?? null;
  if (!candidate) return null;
  return (
    (await fetchReleaseManifest(
      manifestUrl(downloadBaseUrl, repository, candidate.tag),
      channel,
      { ...options, tag: candidate.tag },
      headers
    )) ?? candidate
  );
}

export async function resolveReleaseTag(
  tag: string,
  options: ResolveReleaseOptions = {}
): Promise<ResolvedRelease | null> {
  const repository = options.repository ?? DEFAULT_RELEASE_REPOSITORY;
  const apiBaseUrl = options.apiBaseUrl ?? `https://api.github.com/repos/${repository}`;
  const downloadBaseUrl = options.downloadBaseUrl ?? 'https://github.com';
  const fetchImpl = options.fetch ?? fetch;
  const headers = { 'User-Agent': options.userAgent ?? 'monad-upgrade' };
  const normalizedTag = tag.startsWith('v') ? tag : `v${tag}`;

  if (
    !/^v\d+\.\d+\.\d+(?:-(?:beta|nightly)(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.test(
      normalizedTag
    )
  )
    return null;

  const manifest = await fetchReleaseManifest(
    manifestUrl(downloadBaseUrl, repository, normalizedTag),
    releaseChannelOfVersion(normalizedTag),
    { ...options, tag: normalizedTag },
    headers
  );
  if (manifest) return manifest;

  const response = await fetchImpl(`${apiBaseUrl}/releases/tags/${encodeURIComponent(normalizedTag)}`, { headers });
  if (response.ok) return githubRelease(await response.json());

  const releasePage = await fetchImpl(
    `${downloadBaseUrl}/${repository}/releases/tag/${encodeURIComponent(normalizedTag)}`,
    {
      headers,
      redirect: 'manual'
    }
  );
  return releasePage.ok
    ? {
        tag: normalizedTag,
        version: normalizeReleaseVersion(normalizedTag),
        notes: null,
        verification: 'unverified',
        assets: []
      }
    : null;
}

function githubRelease(value: unknown): ResolvedRelease | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const release = value as GithubRelease;
  if (typeof release.tag_name !== 'string') return null;
  return {
    tag: release.tag_name,
    version: normalizeReleaseVersion(release.tag_name),
    notes: typeof release.body === 'string' ? release.body : null,
    verification: release.immutable === true ? 'github-immutable' : 'unverified',
    assets: Array.isArray(release.assets) ? release.assets.flatMap(githubReleaseAsset) : []
  };
}

async function fetchReleaseManifest(
  url: string,
  channel: ReleaseChannel,
  options: ResolveReleaseOptions & { tag?: string },
  headers: Record<string, string>
): Promise<ResolvedRelease | null> {
  const response = await (options.fetch ?? fetch)(url, { headers });
  if (response.status === 404 || response.status === 410) return null;
  if (!response.ok) throw new Error(`download release manifest failed: HTTP ${response.status}`);
  const text = await readBoundedText(response, MAX_MANIFEST_BYTES);
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('release manifest is not valid JSON');
  }
  const repository = options.repository ?? DEFAULT_RELEASE_REPOSITORY;
  const envelope = verifySignedReleaseManifest(value, {
    channel,
    repository,
    tag: options.tag,
    trustedKeys: options.trustedKeys
  });
  const manifest = envelope.manifest;
  const root = releaseDownloadRoot(options.downloadBaseUrl ?? 'https://github.com', repository);
  return {
    assets: manifest.assets.map((asset) => ({
      ...asset,
      url: `${root}/download/${encodeURIComponent(manifest.tag)}/${encodeURIComponent(asset.name)}`
    })),
    notes: manifest.notes,
    tag: manifest.tag,
    verification: 'signed-manifest',
    version: manifest.version
  };
}

async function readBoundedText(response: Response, limit: number): Promise<string> {
  const declaredLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > limit) throw new Error('release manifest is too large');
  if (!response.body) throw new Error('release manifest returned an empty response body');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      length += value.byteLength;
      if (length > limit) throw new Error('release manifest is too large');
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

function manifestUrl(downloadBaseUrl: string, repository: string, tag: string): string {
  return `${releaseDownloadRoot(downloadBaseUrl, repository)}/download/${encodeURIComponent(tag)}/${RELEASE_MANIFEST_NAME}`;
}

function releaseDownloadRoot(downloadBaseUrl: string, repository: string): string {
  return `${downloadBaseUrl.replace(/\/$/, '')}/${repository}/releases`;
}

function githubReleaseAsset(value: unknown): ResolvedReleaseAsset[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
  const asset = value as GithubReleaseAsset;
  if (
    typeof asset.name !== 'string' ||
    typeof asset.browser_download_url !== 'string' ||
    typeof asset.size !== 'number' ||
    !Number.isSafeInteger(asset.size) ||
    asset.size < 0
  )
    return [];
  return [
    {
      name: asset.name,
      url: asset.browser_download_url,
      size: asset.size,
      digest: typeof asset.digest === 'string' ? asset.digest : null
    }
  ];
}

function isChannelTag(tag: string, channel: Exclude<ReleaseChannel, 'stable'>): boolean {
  return new RegExp(`^v?\\d+\\.\\d+\\.\\d+-${channel}(?:\\.|$)`).test(tag);
}
