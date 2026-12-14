/** Device-tier download budget: albums in parallel × pages in flight per album. */

export interface DeviceProfile {
  cpuCount: number;
  /** `navigator.deviceMemory` in GB; undefined where the API is missing (iOS). */
  memoryGb?: number;
  /** Data-saver usually means a weak or throttled link. */
  saveData?: boolean;
}

export interface DownloadBudget {
  /** Albums downloading at once (1–3). */
  albums: number;
  /** Concurrent page fetches inside one album. */
  pageThreads: number;
}

/** Ceiling on (albums × pageThreads): decoded bitmaps are what actually OOM a phone. */
const MAX_TOTAL_INFLIGHT = 24;

export function autoDownloadBudget(profile: DeviceProfile): DownloadBudget {
  const cores = Math.max(1, profile.cpuCount || 4);
  // deviceMemory reports powers of two and is capped at 8; infer when absent.
  const ram = profile.memoryGb ?? (cores >= 8 ? 4 : 2);

  let albums = 1;
  if (!profile.saveData && cores >= 8 && ram >= 8) {
    albums = 3;
  } else if (!profile.saveData && cores >= 6 && ram >= 4) {
    albums = 2;
  }

  // Low-RAM phones decode slowly and have almost no headroom above the WebView heap.
  const pageCap = ram < 3 ? 4 : ram < 6 ? 8 : 12;
  const pageThreads = Math.max(2, Math.min(pageCap, cores * 2, Math.floor(MAX_TOTAL_INFLIGHT / albums)));

  return {albums, pageThreads};
}

/** Reads the runtime profile once; guarded so tests and SSR get a sane default. */
export function readDeviceProfile(): DeviceProfile {
  if (typeof navigator === 'undefined') {
    return {cpuCount: 4};
  }
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: {saveData?: boolean};
  };
  const profile: DeviceProfile = {cpuCount: nav.hardwareConcurrency || 4};
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory > 0) {
    profile.memoryGb = nav.deviceMemory;
  }
  if (nav.connection?.saveData === true) {
    profile.saveData = true;
  }
  return profile;
}
