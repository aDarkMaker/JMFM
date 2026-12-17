/** Versioned, checksummed local backup of portable user state (never file paths). */
import {sha256HexOf} from '@/core/util/sha256';
import type {HistoryEntry} from '@/web/stores/history';
import type {Settings} from '@/data/settings';

export const BACKUP_FORMAT = 'jmf-backup';
export const BACKUP_VERSION = 1;

export interface PortableSettings {
  theme: 'light' | 'dark';
  textScale: 'normal' | 'large' | 'xlarge';
  readerMode: 'scroll' | 'paged';
  readerDirection: 'ltr' | 'rtl';
  readerTapZones: boolean;
  readerBrightness: number;
  readerKeepAwake: boolean;
  imageFormat: string;
  retryTimes: number;
  imageThreads: number;
  backgroundDownload: boolean;
  notifyOnComplete: boolean;
  resumeQueueOnLaunch: boolean;
  blacklistTags: string[];
  whitelistTags: string[];
}

export interface BackupData {
  settings: Partial<PortableSettings>;
  favorites: number[];
  history: HistoryEntry[];
  recentSearches: string[];
}

interface BackupEnvelope {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: number;
  data: BackupData;
  checksum: string;
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonical).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical(object[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function checksumOf(data: unknown): string {
  return sha256HexOf(new TextEncoder().encode(canonical(data)));
}

export function pickPortableSettings(settings: Settings): PortableSettings {
  return {
    theme: settings.theme,
    textScale: settings.textScale,
    readerMode: settings.readerMode,
    readerDirection: settings.readerDirection,
    readerTapZones: settings.readerTapZones,
    readerBrightness: settings.readerBrightness,
    readerKeepAwake: settings.readerKeepAwake,
    imageFormat: settings.imageFormat,
    retryTimes: settings.retryTimes,
    imageThreads: settings.imageThreads,
    backgroundDownload: settings.backgroundDownload,
    notifyOnComplete: settings.notifyOnComplete,
    resumeQueueOnLaunch: settings.resumeQueueOnLaunch,
    blacklistTags: [...settings.blacklistTags],
    whitelistTags: [...settings.whitelistTags],
  };
}

export function createBackupJson(data: BackupData, now = Date.now()): string {
  const envelope: BackupEnvelope = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now,
    data,
    checksum: checksumOf(data),
  };
  return JSON.stringify(envelope, null, 2);
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function normalizeHistory(value: unknown): HistoryEntry[] {
  if (!Array.isArray(value)) return [];
  const result: HistoryEntry[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Partial<HistoryEntry>;
    if (
      typeof item.albumId !== 'number' ||
      typeof item.page !== 'number' ||
      typeof item.total !== 'number' ||
      typeof item.updatedAt !== 'number'
    ) {
      continue;
    }
    result.push({
      albumId: item.albumId,
      title: typeof item.title === 'string' ? item.title : '',
      page: item.page,
      total: item.total,
      updatedAt: item.updatedAt,
      ...(typeof item.photoId === 'number' ? {photoId: item.photoId} : {}),
      ...(typeof item.chapterSort === 'number' ? {chapterSort: item.chapterSort} : {}),
      ...(typeof item.coverPath === 'string' ? {coverPath: item.coverPath} : {}),
    });
  }
  return result;
}

function normalizeSettings(value: unknown): Partial<PortableSettings> {
  if (!value || typeof value !== 'object') return {};
  const raw = value as Record<string, unknown>;
  const result: Partial<PortableSettings> = {};
  if (raw.theme === 'light' || raw.theme === 'dark') result.theme = raw.theme;
  if (raw.textScale === 'normal' || raw.textScale === 'large' || raw.textScale === 'xlarge') {
    result.textScale = raw.textScale;
  }
  if (raw.readerMode === 'scroll' || raw.readerMode === 'paged') result.readerMode = raw.readerMode;
  if (raw.readerDirection === 'ltr' || raw.readerDirection === 'rtl') {
    result.readerDirection = raw.readerDirection;
  }
  if (typeof raw.readerTapZones === 'boolean') result.readerTapZones = raw.readerTapZones;
  if (typeof raw.readerBrightness === 'number') result.readerBrightness = raw.readerBrightness;
  if (typeof raw.readerKeepAwake === 'boolean') result.readerKeepAwake = raw.readerKeepAwake;
  if (typeof raw.imageFormat === 'string') result.imageFormat = raw.imageFormat;
  if (typeof raw.retryTimes === 'number') result.retryTimes = raw.retryTimes;
  if (typeof raw.imageThreads === 'number') result.imageThreads = raw.imageThreads;
  if (typeof raw.backgroundDownload === 'boolean') result.backgroundDownload = raw.backgroundDownload;
  if (typeof raw.notifyOnComplete === 'boolean') result.notifyOnComplete = raw.notifyOnComplete;
  if (typeof raw.resumeQueueOnLaunch === 'boolean') {
    result.resumeQueueOnLaunch = raw.resumeQueueOnLaunch;
  }
  if (Array.isArray(raw.blacklistTags)) result.blacklistTags = stringArray(raw.blacklistTags);
  if (Array.isArray(raw.whitelistTags)) result.whitelistTags = stringArray(raw.whitelistTags);
  return result;
}

function normalizeBackupData(value: unknown): BackupData {
  const raw = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const favorites = Array.isArray(raw.favorites)
    ? [...new Set(raw.favorites.filter((id): id is number => typeof id === 'number' && id > 0))]
    : [];
  return {
    settings: normalizeSettings(raw.settings),
    favorites,
    history: normalizeHistory(raw.history),
    recentSearches: stringArray(raw.recentSearches).slice(0, 20),
  };
}

export function parseBackupJson(raw: string): BackupData {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('backup-invalid-json');
  }
  if (!parsed || typeof parsed !== 'object') throw new Error('backup-invalid-format');
  const envelope = parsed as Partial<BackupEnvelope>;
  if (envelope.format !== BACKUP_FORMAT) throw new Error('backup-invalid-format');
  if (typeof envelope.version !== 'number' || envelope.version > BACKUP_VERSION) {
    throw new Error('backup-unsupported-version');
  }
  if (!envelope.data || typeof envelope.data !== 'object') throw new Error('backup-invalid-data');
  if (envelope.checksum !== checksumOf(envelope.data)) throw new Error('backup-checksum');
  return normalizeBackupData(envelope.data);
}
