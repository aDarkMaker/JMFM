import {isHardBlockedKeyword} from '@/core/model/blocklist';
import {createUserStorage, readVersioned, writeVersioned} from './user-storage';
import {STORAGE_KEYS, STORAGE_VERSION} from './storage-keys';

export interface Settings {
  downloadPath: string;
  /** SAF tree URI for cross-install access to existing downloads on Android. */
  downloadTreeUri?: string;
  retryTimes: number;
  imageThreads: number;
  imageFormat: string;
  proxy: string;
  proxyEnabled: boolean;
  domains: string[];
  blacklistTags: string[];
  whitelistTags: string[];
  theme: 'light' | 'dark';
  textScale: 'normal' | 'large' | 'xlarge';
  readerMode: 'scroll' | 'paged';
  readerDirection: 'ltr' | 'rtl';
  readerTapZones: boolean;
  readerBrightness: number;
  readerKeepAwake: boolean;
  /** Keep downloads running in an Android foreground service while backgrounded. */
  backgroundDownload: boolean;
  /** Resume tasks left paused by a previous process only when explicitly requested. */
  resumeQueueOnLaunch: boolean;
  notifyOnComplete: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  downloadPath: 'JMFMobile/downloads',
  retryTimes: 3,
  imageThreads: 0,
  imageFormat: 'webp',
  proxy: '',
  proxyEnabled: false,
  domains: ['18comic.vip', '18comic.org', 'jmcomic.me', 'jmcomic1.me', 'jmcomic2.me'],
  blacklistTags: [],
  whitelistTags: [],
  theme: 'dark',
  textScale: 'normal',
  readerMode: 'scroll',
  readerDirection: 'ltr',
  readerTapZones: true,
  readerBrightness: 1,
  readerKeepAwake: false,
  backgroundDownload: true,
  resumeQueueOnLaunch: false,
  notifyOnComplete: true,
};

/** Strip Documents/ prefix for native Capacitor fs (already rooted at Directory.Documents). */
function normalizeDownloadPath(path: string, hasSafUri: boolean): string {
  if (hasSafUri || !path.startsWith('Documents/')) {
    return path;
  }
  return path.slice('Documents/'.length);
}

export function sanitizeSettings(raw: Partial<Settings>): Settings {
  const downloadTreeUri = raw.downloadTreeUri?.trim() || undefined;
  const downloadPath = normalizeDownloadPath(
    raw.downloadPath?.trim() || DEFAULT_SETTINGS.downloadPath,
    Boolean(downloadTreeUri)
  );
  return {
    downloadPath,
    downloadTreeUri,
    retryTimes: normalizeInt(raw.retryTimes, 1, 10, DEFAULT_SETTINGS.retryTimes),
    imageThreads: normalizeInt(raw.imageThreads, 0, 64, DEFAULT_SETTINGS.imageThreads),
    imageFormat: raw.imageFormat || DEFAULT_SETTINGS.imageFormat,
    proxy: raw.proxy?.trim() || '',
    proxyEnabled: raw.proxyEnabled === true,
    domains: sanitizeDomains(raw.domains),
    blacklistTags: sanitizeBlacklist(raw.blacklistTags),
    whitelistTags: sanitizeWhitelist(raw.whitelistTags),
    theme: raw.theme === 'light' ? 'light' : 'dark',
    textScale:
      raw.textScale === 'large' || raw.textScale === 'xlarge' ? raw.textScale : 'normal',
    readerMode: raw.readerMode === 'paged' ? 'paged' : 'scroll',
    readerDirection: raw.readerDirection === 'rtl' ? 'rtl' : 'ltr',
    readerTapZones: raw.readerTapZones !== false,
    readerBrightness: normalizeFloat(raw.readerBrightness, 0.35, 1, DEFAULT_SETTINGS.readerBrightness),
    readerKeepAwake: raw.readerKeepAwake === true,
    backgroundDownload: raw.backgroundDownload !== false,
    resumeQueueOnLaunch: raw.resumeQueueOnLaunch === true,
    notifyOnComplete: raw.notifyOnComplete !== false,
  };
}

function sanitizeDomains(raw: string[] | undefined): string[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return [...DEFAULT_SETTINGS.domains];
  }
  return raw.map((d) => String(d).trim()).filter(Boolean);
}

function sanitizeBlacklist(raw: string[] | undefined): string[] {
  return sanitizeTagList(raw);
}

function sanitizeWhitelist(raw: string[] | undefined): string[] {
  return sanitizeTagList(raw);
}

function sanitizeTagList(raw: string[] | undefined): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    const tag = String(item).trim();
    if (!tag || isHardBlockedKeyword(tag)) {
      continue;
    }
    if (seen.has(tag)) {
      continue;
    }
    seen.add(tag);
    result.push(tag);
  }
  return result;
}

function normalizeInt(
  value: number | undefined,
  min: number,
  max: number,
  fallback: number
): number {
  const v = Number(value);
  if (!Number.isFinite(v)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.trunc(v)));
}

function normalizeFloat(
  value: number | undefined,
  min: number,
  max: number,
  fallback: number
): number {
  const v = Number(value);
  if (!Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, v));
}

export interface SettingsStorage {
  load(): Promise<Settings>;
  save(settings: Settings): Promise<void>;
}

class PersistentSettingsStorage implements SettingsStorage {
  private storage = createUserStorage();

  async load(): Promise<Settings> {
    // Settings are sanitized field-by-field, so history shape changes never need a
    // version bump; unversioned legacy payloads read the same either way.
    const versioned = await readVersioned<Partial<Settings>>(
      this.storage,
      STORAGE_KEYS.settings,
      STORAGE_VERSION,
      (legacy) => (legacy && typeof legacy === 'object' ? (legacy as Partial<Settings>) : {})
    );
    return versioned ? sanitizeSettings(versioned.data) : DEFAULT_SETTINGS;
  }

  async save(settings: Settings): Promise<void> {
    await writeVersioned(
      this.storage,
      STORAGE_KEYS.settings,
      STORAGE_VERSION,
      sanitizeSettings(settings)
    );
  }
}

export function createSettingsStorage(): SettingsStorage {
  return new PersistentSettingsStorage();
}
