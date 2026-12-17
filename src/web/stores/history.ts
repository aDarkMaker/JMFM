import {create} from 'zustand';
import {createUserStorage, readVersioned, writeVersioned} from '@/data/user-storage';
import {STORAGE_KEYS} from '@/data/storage-keys';
import {t} from '@/web/i18n';
import {showToast} from '@/web/stores/toast';
import {STORAGE_VERSION} from './storage-version';

const MAX_ENTRIES = 100;
const SAVE_DEBOUNCE_MS = 500;

export interface HistoryEntry {
  albumId: number;
  title: string;
  /** Chapter currently open; local reads may omit it. */
  photoId?: number;
  chapterSort?: number;
  page: number;
  total: number;
  coverPath?: string;
  updatedAt: number;
}

interface HistoryState {
  entries: Record<string, HistoryEntry>;
  chapters: Record<string, HistoryEntry>;
  loaded: boolean;
  load(): Promise<void>;
  record(entry: Omit<HistoryEntry, 'updatedAt'>): void;
  importEntries(entries: HistoryEntry[], mode: 'merge' | 'replace'): void;
  get(albumId: number): HistoryEntry | undefined;
  getChapter(albumId: number, photoId?: number): HistoryEntry | undefined;
  recent(limit: number): HistoryEntry[];
  remove(albumId: number): void;
}

const storage = createUserStorage();
let pending: Record<string, HistoryEntry> | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

export function historyKey(albumId: number, photoId?: number): string {
  return photoId != null ? `${albumId}:${photoId}` : String(albumId);
}

export function deriveAlbumLatest(
  chapters: Record<string, HistoryEntry>
): Record<string, HistoryEntry> {
  const latest: Record<string, HistoryEntry> = {};
  for (const entry of Object.values(chapters)) {
    const key = String(entry.albumId);
    const current = latest[key];
    if (!current || entry.updatedAt >= current.updatedAt) {
      latest[key] = entry;
    }
  }
  return latest;
}

function pruneChapters(entries: Record<string, HistoryEntry>): Record<string, HistoryEntry> {
  const list = Object.values(entries);
  if (list.length <= MAX_ENTRIES) {
    return entries;
  }
  const kept = list.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_ENTRIES);
  return Object.fromEntries(kept.map((entry) => [historyKey(entry.albumId, entry.photoId), entry]));
}

export function parseHistoryEntries(input: unknown): Record<string, HistoryEntry> {
  const list = Array.isArray(input) ? (input as HistoryEntry[]) : [];
  const chapters: Record<string, HistoryEntry> = {};
  for (const entry of list) {
    if (typeof entry?.albumId !== 'number') continue;
    chapters[historyKey(entry.albumId, entry.photoId)] = entry;
  }
  return pruneChapters(chapters);
}

function flush(): void {
  timer = null;
  if (!pending) return;
  const snapshot = pending;
  pending = null;
  void writeVersioned(storage, STORAGE_KEYS.history, STORAGE_VERSION, Object.values(snapshot)).catch(
    () => showToast(t('common.saveFailed'), 'error')
  );
}

function scheduleSave(entries: Record<string, HistoryEntry>): void {
  pending = entries;
  if (timer) return;
  timer = setTimeout(flush, SAVE_DEBOUNCE_MS);
}

/** Keeps the newest MAX_ENTRIES by updatedAt. */
export function pruneEntries(entries: Record<string, HistoryEntry>): Record<string, HistoryEntry> {
  const list = Object.values(entries);
  if (list.length <= MAX_ENTRIES) {
    return entries;
  }
  const kept = list.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_ENTRIES);
  return Object.fromEntries(kept.map((e) => [String(e.albumId), e]));
}

export const useHistoryStore = create<HistoryState>((set, get) => ({
  entries: {},
  chapters: {},
  loaded: false,

  async load() {
    try {
      const versioned = await readVersioned<unknown>(
        storage,
        STORAGE_KEYS.history,
        STORAGE_VERSION,
        (legacy) => legacy
      );
      if (!versioned) {
        set({loaded: true});
        return;
      }
      const pruned = parseHistoryEntries(versioned.data);
      set({chapters: pruned, entries: deriveAlbumLatest(pruned), loaded: true});
    } catch {
      set({loaded: true});
    }
  },

  record(entry) {
    if (!Number.isFinite(entry.albumId) || entry.albumId <= 0) return;
    const next = pruneChapters({
      ...get().chapters,
      [historyKey(entry.albumId, entry.photoId)]: {...entry, updatedAt: Date.now()},
    });
    set({chapters: next, entries: deriveAlbumLatest(next)});
    scheduleSave(next);
  },

  importEntries(entries, mode) {
    const next = mode === 'replace' ? {} : {...get().chapters};
    for (const entry of entries) {
      if (!Number.isFinite(entry.albumId) || entry.albumId <= 0) continue;
      const key = historyKey(entry.albumId, entry.photoId);
      const current = next[key];
      if (mode === 'merge' && current && current.updatedAt >= entry.updatedAt) continue;
      next[key] = {...entry};
    }
    const pruned = pruneChapters(next);
    set({chapters: pruned, entries: deriveAlbumLatest(pruned)});
    scheduleSave(pruned);
  },

  get(albumId) {
    return get().entries[String(albumId)];
  },

  getChapter(albumId, photoId) {
    if (photoId != null) {
      return get().chapters[historyKey(albumId, photoId)] ?? get().entries[String(albumId)];
    }
    return get().entries[String(albumId)];
  },

  recent(limit) {
    return Object.values(get().entries)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, limit);
  },

  remove(albumId) {
    const next = {...get().chapters};
    for (const [key, entry] of Object.entries(next)) {
      if (entry.albumId === albumId) {
        delete next[key];
      }
    }
    set({chapters: next, entries: deriveAlbumLatest(next)});
    scheduleSave(next);
  },
}));

export function waitForHistoryLoaded(): Promise<void> {
  return new Promise((resolve) => {
    if (useHistoryStore.getState().loaded) {
      resolve();
      return;
    }
    const unsub = useHistoryStore.subscribe((state) => {
      if (state.loaded) {
        unsub();
        resolve();
      }
    });
  });
}
