import {create} from 'zustand';
import {SORT} from '@/core/constants/sort';
import {createApi} from '@/web/api/createApi';
import {filterBlockedAlbums} from '@/core/model/blocklist';
import {mergeFeedPage, feedErrorSlice, EMPTY_SLICE, type FeedSlice} from '@/web/library/pagedFeed';
import {useSettingsStore} from './settings';
import {readRecentSearches, pushRecentSearch, clearRecentSearches} from '@/web/library/recentSearches';
import {
  readSearchCache,
  writeSearchCache,
  searchCacheKey,
} from '@/web/library/searchCache';

interface SearchState extends FeedSlice {
  query: string;
  /** Query whose results are currently on screen (may lag behind `query`). */
  shownQuery: string;
  category: string;
  order: string;
  loading: boolean;
  recent: string[];
  setQuery(query: string): void;
  setCategory(category: string): void;
  setOrder(order: string): void;
  loadRecent(): Promise<void>;
  submit(query: string): Promise<void>;
  loadMore(): Promise<void>;
  clearRecent(): Promise<void>;
}

/** Invalidates responses from a previous query. */
let requestSeq = 0;

/** Background refresh of a cache hit; silently no-ops when superseded. */
async function revalidate(query: string, seq: number): Promise<void> {
  const {category, order} = useSearchStore.getState();
  try {
    const {albums, total} = await createApi().searchAlbums(query, 1, {
      ...(category ? {category} : {}),
      order,
    });
    if (seq !== requestSeq) return;
    const {blacklistTags} = useSettingsStore.getState().settings;
    const next = mergeFeedPage(EMPTY_SLICE, {albums, total}, 1, true);
    const filtered = {...next, items: filterBlockedAlbums(next.items, blacklistTags)};
    writeSearchCache(searchCacheKey(query, category, order, 1), filtered);
    useSearchStore.setState({...filtered, shownQuery: query, loading: false});
  } catch {
    // Keep the cached page; the next explicit submit retries.
  }
}

export const useSearchStore = create<SearchState>((set, get) => ({
  ...EMPTY_SLICE,
  query: '',
  shownQuery: '',
  category: '',
  order: SORT.LATEST,
  loading: false,
  recent: [],

  setQuery(query) {
    set({query});
  },

  setCategory(category) {
    if (get().category === category) return;
    set({category});
    const {query} = get();
    if (!query) return;
    const cached = readSearchCache(searchCacheKey(query, category, get().order, 1));
    if (cached && cached.items.length > 0) {
      set({...cached, shownQuery: query, loading: false, error: undefined});
      return;
    }
    void get().submit(query);
  },

  setOrder(order) {
    if (get().order === order) return;
    set({order});
    const {query} = get();
    if (!query) return;
    const cached = readSearchCache(searchCacheKey(query, get().category, order, 1));
    if (cached && cached.items.length > 0) {
      set({...cached, shownQuery: query, loading: false, error: undefined});
      return;
    }
    void get().submit(query);
  },

  async loadRecent() {
    set({recent: await readRecentSearches()});
  },

  async submit(query) {
    const trimmed = query.trim();
    if (!trimmed) return;
    const seq = ++requestSeq;
    const {category, order} = get();
    const cached = readSearchCache(searchCacheKey(trimmed, category, order, 1));
    if (cached && cached.items.length > 0) {
      // Warm hit: paint immediately, then revalidate in the background.
      set({query: trimmed, ...cached, shownQuery: trimmed, loading: false, error: undefined});
      void pushRecentSearch(trimmed).then((recent) => set({recent}));
      void revalidate(trimmed, seq);
      return;
    }
    // Keep the previous results on screen while the next page 1 is inflight;
    // only a brand-new keyword (no rows yet) shows the loading placeholder.
    set({query: trimmed, items: get().items, loading: true, error: undefined});
    void pushRecentSearch(trimmed).then((recent) => set({recent}));

    try {
      const {albums, total} = await createApi().searchAlbums(trimmed, 1, {
        ...(category ? {category} : {}),
        order,
      });
      if (seq !== requestSeq) return;
      const {blacklistTags} = useSettingsStore.getState().settings;
      const next = mergeFeedPage(EMPTY_SLICE, {albums, total}, 1, true);
      const filtered = {...next, items: filterBlockedAlbums(next.items, blacklistTags)};
      writeSearchCache(searchCacheKey(trimmed, category, order, 1), filtered);
      set({
        ...filtered,
        shownQuery: trimmed,
        loading: false,
      });
    } catch (e) {
      if (seq !== requestSeq) return;
      set({...feedErrorSlice(get(), e), loading: false});
    }
  },

  async loadMore() {
    const {query, shownQuery, page, end, loading, category, order} = get();
    if (!query || loading || end) return;
    // Never paginate a query whose page 1 has not landed yet.
    if (shownQuery !== query) return;
    const nextPage = page + 1;
    const seq = requestSeq;
    const cached = readSearchCache(searchCacheKey(query, category, order, nextPage));
    if (cached) {
      set({...cached, loading: false, error: undefined});
      return;
    }
    set({loading: true, error: undefined});
    try {
      const {albums, total} = await createApi().searchAlbums(query, nextPage, {
        ...(category ? {category} : {}),
        order,
      });
      if (seq !== requestSeq) return;
      const {blacklistTags} = useSettingsStore.getState().settings;
      const next = mergeFeedPage(get(), {albums, total}, nextPage);
      const filtered = {...next, items: filterBlockedAlbums(next.items, blacklistTags)};
      writeSearchCache(searchCacheKey(query, category, order, nextPage), filtered);
      set({
        ...filtered,
        loading: false,
      });
    } catch (e) {
      if (seq !== requestSeq) return;
      set({...feedErrorSlice(get(), e), loading: false});
    }
  },

  async clearRecent() {
    await clearRecentSearches();
    set({recent: []});
  },
}));
