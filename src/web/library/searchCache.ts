/** TTL/LRU cache for search result pages, so re-filtering never re-queries. */
import type {FeedSlice} from './pagedFeed';

const TTL_MS = 10 * 60 * 1000;
const MAX_ENTRIES = 12;

interface Entry {
  slice: FeedSlice;
  at: number;
}

const cache = new Map<string, Entry>();

export function searchCacheKey(
  query: string,
  category: string,
  order: string,
  page: number
): string {
  return `${query}\u0000${category}\u0000${order}\u0000${page}`;
}

export function readSearchCache(key: string): FeedSlice | null {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > TTL_MS) {
    cache.delete(key);
    return null;
  }
  // Refresh recency so the LRU eviction drops the truly stale entry.
  cache.delete(key);
  cache.set(key, hit);
  return hit.slice;
}

export function writeSearchCache(key: string, slice: FeedSlice): void {
  cache.delete(key);
  cache.set(key, {slice, at: Date.now()});
  while (cache.size > MAX_ENTRIES) {
    const oldest = cache.keys().next().value as string | undefined;
    if (oldest == null) break;
    cache.delete(oldest);
  }
}

export function clearSearchCache(): void {
  cache.clear();
}

/** Drops every page of one query, used after a sort/category change invalidates it. */
export function invalidateSearchQuery(query: string): void {
  for (const key of [...cache.keys()]) {
    if (key.startsWith(`${query}\u0000`)) cache.delete(key);
  }
}
