/** Runtime download checks: writable destination, free space, and notification access. */
import type {FileSystem} from '@/core/fs/types';
import {
  DOWNLOAD_FREE_SPACE_MARGIN_BYTES,
  evaluateDownloadPreflight,
  type DownloadPreflightBlocker,
} from '@/core/download/preflight';
import {createDownloadRuntime} from './createDownloadRuntime';
import {
  ensureNotificationPermission,
  getFreeBytes,
} from './nativeDownload';
import type {Settings} from '@/data/settings';

const WRITE_PROBE = '.jmf-write-probe';

export interface DownloadPreflightResult {
  blockers: DownloadPreflightBlocker[];
  notificationsDenied: boolean;
}

export async function probeWritable(fs: FileSystem, directory: string): Promise<boolean> {
  const probe = `${directory}/${WRITE_PROBE}`;
  try {
    await fs.writeFile(probe, new Uint8Array([0x0a]));
    await fs.unlink(probe);
    return true;
  } catch {
    await fs.unlink(probe).catch(() => undefined);
    return false;
  }
}

export async function preflightDownload(
  settings: Pick<
    Settings,
    'downloadPath' | 'downloadTreeUri' | 'backgroundDownload' | 'notifyOnComplete'
  >
): Promise<DownloadPreflightResult> {
  const runtime = createDownloadRuntime(settings);
  const writable = await probeWritable(runtime.fs, settings.downloadPath);
  const freeBytes = await getFreeBytes();
  const blockers = evaluateDownloadPreflight({
    writable,
    freeBytes,
    marginBytes: DOWNLOAD_FREE_SPACE_MARGIN_BYTES,
  });
  let notificationsDenied = false;
  if (settings.backgroundDownload || settings.notifyOnComplete) {
    notificationsDenied = !(await ensureNotificationPermission());
  }
  return {blockers, notificationsDenied};
}

export function lowStorageMessage(): string {
  return String(Math.round(DOWNLOAD_FREE_SPACE_MARGIN_BYTES / (1024 * 1024)));
}
