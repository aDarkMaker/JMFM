import {beforeEach, describe, expect, test} from 'bun:test';
import {EMPTY_SLICE} from '@/web/library/pagedFeed';
import {
  clearSearchCache,
  invalidateSearchQuery,
  readSearchCache,
  searchCacheKey,
  writeSearchCache,
} from '@/web/library/searchCache';

const slice = (page: number) => ({...EMPTY_SLICE, page, items: [], total: 10, updatedAt: Date.now()});

beforeEach(() => clearSearchCache());

describe('searchCache', () => {
  test('keys are distinct per filter and page', () => {
    expect(searchCacheKey('a', '', 'mr', 1)).not.toBe(searchCacheKey('a', 'c1', 'mr', 1));
    expect(searchCacheKey('a', '', 'mr', 1)).not.toBe(searchCacheKey('a', '', 'mv', 1));
    expect(searchCacheKey('a', '', 'mr', 1)).not.toBe(searchCacheKey('a', '', 'mr', 2));
  });

  test('round-trips a page', () => {
    const key = searchCacheKey('a', '', 'mr', 1);
    writeSearchCache(key, slice(1));
    expect(readSearchCache(key)?.page).toBe(1);
  });

  test('misses unknown keys', () => {
    expect(readSearchCache(searchCacheKey('nope', '', 'mr', 1))).toBeNull();
  });

  test('invalidateSearchQuery drops every page of one query only', () => {
    writeSearchCache(searchCacheKey('a', '', 'mr', 1), slice(1));
    writeSearchCache(searchCacheKey('a', '', 'mr', 2), slice(2));
    writeSearchCache(searchCacheKey('b', '', 'mr', 1), slice(1));

    invalidateSearchQuery('a');

    expect(readSearchCache(searchCacheKey('a', '', 'mr', 1))).toBeNull();
    expect(readSearchCache(searchCacheKey('a', '', 'mr', 2))).toBeNull();
    expect(readSearchCache(searchCacheKey('b', '', 'mr', 1))?.page).toBe(1);
  });

  test('evicts past the entry cap', () => {
    for (let i = 0; i < 20; i++) {
      writeSearchCache(searchCacheKey(`q${i}`, '', 'mr', 1), slice(1));
    }
    expect(readSearchCache(searchCacheKey('q0', '', 'mr', 1))).toBeNull();
    expect(readSearchCache(searchCacheKey('q19', '', 'mr', 1))?.page).toBe(1);
  });
});
