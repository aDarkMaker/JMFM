/** Explicit on-demand scan of downloaded album, temporary, and orphan storage. */
import {Directory, Filesystem} from '@capacitor/filesystem';
import {safListDirectory} from '@/core/fs/saf/safStorage';
import {toSafRelativePath} from '@/core/fs/saf/safPaths';
import {IMAGE_EXT_SET, extOf} from '@/core/model';
import type {LibraryItem} from '@/web/stores/library';
import type {Settings} from '@/data/settings';
import {createDownloadRuntime} from '@/web/download/createDownloadRuntime';

interface Entry {
  name: string;
  type: 'file' | 'directory';
}

export interface AlbumStorageUsage {
  albumId: number;
  title: string;
  bytes: number;
  pageBytes: number;
  tempBytes: number;
  tempFiles: number;
  pages: number;
}

export interface StorageSummary {
  totalBytes: number;
  orphanBytes: number;
  orphanDirs: number;
  tempBytes: number;
  tempFiles: number;
  albums: AlbumStorageUsage[];
}

type StorageSettings = Pick<Settings, 'downloadPath' | 'downloadTreeUri'>;

async function listEntries(path: string, settings: StorageSettings): Promise<Entry[]> {
  try {
    if (settings.downloadTreeUri) {
      const rel = toSafRelativePath(path, settings.downloadPath);
      const entries = await safListDirectory(settings.downloadTreeUri, rel);
      return entries.map((entry) => ({
        name: entry.name,
        type: entry.type === 'directory' ? 'directory' : 'file',
      }));
    }
    const result = await Filesystem.readdir({path, directory: Directory.Documents});
    return result.files.map((entry) => ({
      name: entry.name,
      type: entry.type === 'directory' ? 'directory' : 'file',
    }));
  } catch {
    return [];
  }
}

async function sumFiles(
  directory: string,
  entries: Entry[],
  sizeOf: (path: string) => Promise<number>
): Promise<number> {
  let bytes = 0;
  let cursor = 0;
  const worker = async () => {
    while (cursor < entries.length) {
      const entry = entries[cursor++];
      if (entry.type !== 'file') continue;
      const size = await sizeOf(`${directory}/${entry.name}`);
      if (size > 0) bytes += size;
    }
  };
  await Promise.all(Array.from({length: Math.min(8, entries.length)}, worker));
  return bytes;
}

async function scanAlbum(
  item: LibraryItem,
  settings: StorageSettings,
  sizeOf: (path: string) => Promise<number>
): Promise<AlbumStorageUsage> {
  const pagesDir = item.pagesDir ?? `${item.filePath}/pages`;
  const entries = await listEntries(pagesDir, settings);
  const pageEntries = entries.filter((entry) => entry.type === 'file' && IMAGE_EXT_SET.has(extOf(entry.name)));
  const tempEntries = entries.filter((entry) => entry.name.endsWith('.tmp'));
  const pageBytes = await sumFiles(pagesDir, pageEntries, sizeOf);
  const tempBytes = await sumFiles(pagesDir, tempEntries, sizeOf);
  let bytes = pageBytes + tempBytes;
  for (const name of ['cover.jpg', '.jmf-meta.json', '.nomedia']) {
    const size = await sizeOf(`${item.filePath}/${name}`);
    if (size > 0) bytes += size;
  }
  return {
    albumId: item.albumId,
    title: item.title,
    bytes,
    pageBytes,
    tempBytes,
    tempFiles: tempEntries.length,
    pages: pageEntries.length,
  };
}

async function sumDirectory(
  directory: string,
  settings: StorageSettings,
  sizeOf: (path: string) => Promise<number>,
  depth: number
): Promise<number> {
  if (depth > 4) return 0;
  const entries = await listEntries(directory, settings);
  let bytes = 0;
  for (const entry of entries) {
    if (entry.type === 'file') {
      const size = await sizeOf(`${directory}/${entry.name}`);
      if (size > 0) bytes += size;
    } else {
      bytes += await sumDirectory(`${directory}/${entry.name}`, settings, sizeOf, depth + 1);
    }
  }
  return bytes;
}

export async function scanStorage(
  items: LibraryItem[],
  settings: StorageSettings
): Promise<StorageSummary> {
  const runtime = createDownloadRuntime(settings);
  const sizeOf = (path: string) => runtime.fs.size(path).catch(() => -1);
  const albums: AlbumStorageUsage[] = [];
  let cursor = 0;
  const worker = async () => {
    while (cursor < items.length) {
      const item = items[cursor++];
      if (!item.filePath) continue;
      albums.push(await scanAlbum(item, settings, sizeOf));
    }
  };
  await Promise.all(Array.from({length: Math.min(3, items.length)}, worker));
  albums.sort((a, b) => b.bytes - a.bytes);

  const known = new Set(items.map((item) => item.filePath.replace(/\/+$/, '')));
  const rootEntries = await listEntries(settings.downloadPath, settings);
  let orphanBytes = 0;
  let orphanDirs = 0;
  for (const entry of rootEntries) {
    if (entry.type !== 'directory' || entry.name.startsWith('.')) continue;
    const path = `${settings.downloadPath}/${entry.name}`;
    if (known.has(path.replace(/\/+$/, ''))) continue;
    orphanDirs += 1;
    orphanBytes += await sumDirectory(path, settings, sizeOf, 0);
  }
  const tempBytes = albums.reduce((sum, album) => sum + album.tempBytes, 0);
  const tempFiles = albums.reduce((sum, album) => sum + album.tempFiles, 0);
  return {
    totalBytes: albums.reduce((sum, album) => sum + album.bytes, 0) + orphanBytes,
    orphanBytes,
    orphanDirs,
    tempBytes,
    tempFiles,
    albums,
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
