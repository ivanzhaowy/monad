import type { MonadPaths } from '@monad/environment';
import type { ReleaseManifestTrustedKeys } from '@monad/utils/release-manifest';

import { join } from 'node:path';
import { MONAD_VERSION } from '@monad/protocol';
import { isUpgradeAvailable, resolveRelease } from '@monad/utils/release-update';
import { z } from 'zod';

import { sendSystemNotification } from '#/services/system-notification.ts';

const upgradeInfoCacheSchema = z.object({
  latestVersion: z.string(),
  latestVersionCheckedAt: z.string(),
  lastNotifiedVersion: z.string().optional()
});

export interface UpgradeInfo {
  latestVersion: string;
  latestVersionCheckedAt: string;
}

interface UpgradeInfoMonitorDeps {
  fetch?: typeof fetch;
  notifyUpdateAvailable?: (latestVersion: string, currentVersion: string) => Promise<boolean>;
  releaseTrustedKeys?: ReleaseManifestTrustedKeys;
  settingsUrl?: string;
}

export async function createUpgradeInfoMonitor(
  paths: MonadPaths,
  deps: UpgradeInfoMonitorDeps = {}
): Promise<{
  getUpgradeInfo: () => UpgradeInfo | null;
}> {
  let upgradeInfo: UpgradeInfo | null = null;
  let lastNotifiedVersion: string | undefined;
  const fetchImpl = deps.fetch ?? fetch;
  const upgradeInfoCachePath = join(paths.cache, 'upgrade-info.json');
  const notifyUpdateAvailable =
    deps.notifyUpdateAvailable ??
    ((latestVersion: string, _currentVersion: string) =>
      sendSystemNotification({
        title: 'Monad Update Available',
        subtitle: `Version ${latestVersion}`,
        body: 'A new version of Monad is ready. Run monad update to install it.',
        actionUrl: deps.settingsUrl
      }));

  async function persist(): Promise<void> {
    if (!upgradeInfo) return;
    try {
      await Bun.write(upgradeInfoCachePath, JSON.stringify({ ...upgradeInfo, lastNotifiedVersion }));
    } catch {
      /* non-fatal */
    }
  }

  async function checkLatestVersion(): Promise<void> {
    try {
      const release = await resolveRelease('stable', {
        fetch: fetchImpl,
        trustedKeys: deps.releaseTrustedKeys,
        userAgent: `monad-daemon/${MONAD_VERSION}`
      });
      if (release) {
        upgradeInfo = {
          latestVersion: release.version,
          latestVersionCheckedAt: new Date().toISOString()
        };
        await persist();
        if (
          isUpgradeAvailable(MONAD_VERSION, upgradeInfo.latestVersion) &&
          lastNotifiedVersion !== upgradeInfo.latestVersion
        ) {
          const notified = await notifyUpdateAvailable(upgradeInfo.latestVersion, MONAD_VERSION);
          if (notified) {
            lastNotifiedVersion = upgradeInfo.latestVersion;
            await persist();
          }
        }
      }
    } catch {
      /* best-effort */
    }
  }

  try {
    const cached = await Bun.file(upgradeInfoCachePath).text();
    const parsed = upgradeInfoCacheSchema.parse(JSON.parse(cached));
    upgradeInfo = {
      latestVersion: parsed.latestVersion,
      latestVersionCheckedAt: parsed.latestVersionCheckedAt
    };
    lastNotifiedVersion = parsed.lastNotifiedVersion;
  } catch {
    /* no prior cache or malformed */
  }

  void checkLatestVersion();
  setInterval(() => void checkLatestVersion(), 6 * 60 * 60 * 1000);

  return { getUpgradeInfo: () => upgradeInfo };
}
