/** Root shell: tab switching, keep-alive panes, nav overlay and reader mounting. */
import {lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Capacitor} from '@capacitor/core';
import {Icon} from '@/web/shared/Icon';
import {HomeScreen} from '@/web/features/home';
import {LibraryScreen} from '@/web/features/library';
import {TasksScreen} from '@/web/features/tasks';
import {SettingsScreen} from '@/web/features/settings';
import {ToastHost} from '@/web/ui/Toast';
import {UpdatePrompt} from '@/web/features/update/UpdatePrompt';
import {useAppUpdate} from '@/web/hooks/useAppUpdate';
import {useUpdateStore} from '@/web/stores/update';
import {useSettingsStore} from './stores/settings';
import {useLibraryStore} from './stores/library';
import {useDownloadStore} from './stores/download';
import {preloadCovers} from './library/coverCache';
import {LOCAL_ID_OFFSET} from './library/discoverLibrary';
import {coverUrlOf} from '@/core/api';
import {useKeyboardVisibility} from './hooks/useKeyboardVisibility';
import {useReaderLifecycle} from './hooks/reader-lifecycle';
import {useNavStack} from './hooks/useNavStack';
import {useHistoryStore} from './stores/history';
import {useHideOnScroll} from './hooks/useHideOnScroll';
import {usePullToRefresh} from './hooks/usePullToRefresh';
import {useEdgeSwipeBack} from './hooks/useEdgeSwipeBack';
import {useTabKeepAlive} from './hooks/useTabKeepAlive';
import {useDownloadKeeper} from './hooks/useDownloadKeeper';
import {useAndroidBack} from './hooks/useAndroidBack';
import {useOpenTabFromNotification} from './hooks/useOpenTabFromNotification';
import {useBackLayer} from '@/web/navigation/useBackLayer';
import {BACK_PRIORITY} from '@/web/navigation/backLayer';
import {useDailyStore} from './stores/daily';
import {useBrowseStore} from './stores/browse';
import {t, type MessageKey} from '@/web/i18n';
import {createUserStorage} from '@/data/user-storage';
import {STORAGE_KEYS} from '@/data/storage-keys';
import {FirstRunSetup} from '@/web/features/onboarding/FirstRunSetup';

const ReaderScreen = lazy(() =>
  import('@/web/features/reader').then((m) => ({default: m.ReaderScreen}))
);
const DiscoverScreen = lazy(() =>
  import('@/web/features/discover').then((m) => ({default: m.DiscoverScreen}))
);
const SearchScreen = lazy(() =>
  import('@/web/features/search').then((m) => ({default: m.SearchScreen}))
);
const AlbumDetailScreen = lazy(() =>
  import('@/web/features/detail').then((m) => ({default: m.AlbumDetailScreen}))
);

type TabId = 'home' | 'library' | 'tasks' | 'settings';

/** Only eagerly preload the first N covers; the rest are lazy-loaded on scroll. */
const COVER_PRELOAD_COUNT = 8;

const TABS: {
  id: TabId;
  labelKey: MessageKey;
  icon: 'home' | 'auto-stories' | 'download' | 'settings';
}[] = [
  {id: 'home', labelKey: 'tab.home', icon: 'home'},
  {id: 'library', labelKey: 'tab.library', icon: 'auto-stories'},
  {id: 'tasks', labelKey: 'tab.tasks', icon: 'download'},
  {id: 'settings', labelKey: 'tab.settings', icon: 'settings'},
];

const THEME_COLORS = {dark: '#0b0b0c', light: '#f7f6f4'} as const;

/** Matches `.tab-pane[data-enter]` (--dur-base) plus a frame of slack. */
const PANE_ENTER_MS = 220;

export function App() {
  const [tab, setTab] = useState<TabId>('home');
  // Which pane just became active; cleared after the cue so switching back
  // can restart the animation. Null on first paint: launch must not animate.
  const [enterPane, setEnterPane] = useState<TabId | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const enterTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const update = useAppUpdate();
  const updateOpen = useUpdateStore((s) => s.promptOpen);
  const contentRef = useRef<HTMLDivElement>(null);
  const theme = useSettingsStore((s) => s.settings.theme);
  const textScale = useSettingsStore((s) => s.settings.textScale);
  const loaded = useSettingsStore((s) => s.loaded);
  const load = useSettingsStore((s) => s.load);
  const {reader, readerClosing, openReader, closeReader} = useReaderLifecycle();
  const {stack, closing: navClosing, back: navBack} = useNavStack();
  const navEntry = navClosing ?? stack[stack.length - 1];
  useBackLayer({
    id: 'reader',
    active: Boolean(reader),
    onClose: closeReader,
    priority: BACK_PRIORITY.reader,
    locked: readerClosing,
  });
  useBackLayer({
    id: 'nav',
    active: stack.length > 0,
    onClose: navBack,
    priority: BACK_PRIORITY.nav,
    locked: Boolean(navClosing),
  });
  useAndroidBack();
  useKeyboardVisibility();
  useDownloadKeeper();
  const chromeHidden = useHideOnScroll();
  const navLayerRef = useEdgeSwipeBack(navBack, stack.length > 0 && !navClosing);

  const refreshHome = useCallback(async () => {
    await useDailyStore.getState().refresh();
    await useBrowseStore.getState().loadHot(true);
  }, []);
  const homePullRef = usePullToRefresh(refreshHome);

  const homeKeepAlive = useTabKeepAlive(tab === 'home');
  const libraryKeepAlive = useTabKeepAlive(tab === 'library', true);
  const tasksKeepAlive = useTabKeepAlive(tab === 'tasks', true);
  const settingsKeepAlive = useTabKeepAlive(tab === 'settings', true);

  useEffect(() => {
    if (!loaded) {
      void load();
    }
  }, [loaded, load]);

  useEffect(() => {
    if (!loaded) return;
    let cancelled = false;
    void createUserStorage()
      .get(STORAGE_KEYS.onboardingSeen)
      .then((seen) => {
        if (!cancelled && !seen) setSetupOpen(true);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [loaded]);

  const finishSetup = useCallback(() => {
    setSetupOpen(false);
    void createUserStorage().set(STORAGE_KEYS.onboardingSeen, '1').catch(() => undefined);
  }, []);

  useEffect(() => {
    void useLibraryStore.getState().load();
    void useHistoryStore.getState().load();
    void useDownloadStore.getState().load();
  }, []);

  useEffect(() => {
    if (Capacitor.getPlatform() !== 'android') {
      return;
    }
    let cancelled = false;
    void update.checkUpdate().then((result) => {
      if (!cancelled && result.kind === 'available') {
        useUpdateStore.getState().setPromptOpen(true);
      }
    });
    return () => {
      cancelled = true;
    };
    // Runs once per app start; manual checks reuse the same hook instance.
  }, []);

  useEffect(() => {
    // Warm every tab's first screen, not just the library: a cold cover only
    // costs a fetch once, and it removes the fade-in on the first switch.
    const warm = () => {
      const slice = <T,>(list: T[], n: number) => list.slice(0, n);
      const recent = slice(useLibraryStore.getState().items, COVER_PRELOAD_COUNT);
      const covers = [
        ...recent.map((i) => i.coverPath),
        // The local cover is gone after a web reload; warm the CDN URL too so
        // the fallback is already decoded when the card mounts.
        ...recent
          .filter((i) => i.albumId > 0 && i.albumId < LOCAL_ID_OFFSET)
          .map((i) => coverUrlOf(i.albumId)),
        ...slice(useDailyStore.getState().albums, COVER_PRELOAD_COUNT).map((a) => a.coverUrl),
        ...slice(useBrowseStore.getState().hot, COVER_PRELOAD_COUNT).map((a) => a.coverUrl),
      ];
      void preloadCovers(covers);
    };
    warm();
    const unsubs = [
      useLibraryStore.subscribe((state, prev) => {
        if (state.items !== prev.items) warm();
      }),
      useDailyStore.subscribe((state, prev) => {
        if (state.albums !== prev.albums) warm();
      }),
      useBrowseStore.subscribe((state, prev) => {
        if (state.hot !== prev.hot) warm();
      }),
    ];
    return () => unsubs.forEach((off) => off());
  }, []);

  useEffect(() => {
    document.documentElement.lang = 'zh-CN';
  }, []);

  // Warm the target pane's first screen as the tab becomes active; cached
  // entries resolve synchronously, so this is off the critical path.
  useEffect(() => {
    if (tab !== 'library') return;
    const covers = useLibraryStore
      .getState()
      .items.slice(0, COVER_PRELOAD_COUNT)
      .map((i) => i.coverPath);
    void preloadCovers(covers);
  }, [tab]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', THEME_COLORS[theme]);
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.textScale = textScale;
  }, [textScale]);

  const handleTabChange = useCallback(
    (newTab: TabId) => {
      if (newTab === tab) return;
      if (stack.length > 0) navBack();
      setEnterPane(newTab);
      if (enterTimerRef.current) clearTimeout(enterTimerRef.current);
      enterTimerRef.current = setTimeout(() => {
        enterTimerRef.current = null;
        setEnterPane(null);
      }, PANE_ENTER_MS);
      setTab(newTab);
    },
    [tab, stack.length, navBack]
  );
  const openTasksTab = useCallback(() => handleTabChange('tasks'), [handleTabChange]);
  useOpenTabFromNotification(openTasksTab);

  useEffect(() => () => {
    if (enterTimerRef.current) clearTimeout(enterTimerRef.current);
  }, []);

  // Pushing detail→detail (or search→detail) reuses the same `.nav-layer` node,
  // so its enter animation would not replay. Keying by the entry fixes that;
  // pop reveals the screen that was already underneath, so it keeps the key.
  const pushedKeyRef = useRef('');
  const pushedDepthRef = useRef(0);
  const navKey = navEntry ? `${navEntry.type}:${JSON.stringify(navEntry.params ?? {})}` : '';
  if (navEntry && stack.length > pushedDepthRef.current) pushedKeyRef.current = navKey;
  pushedDepthRef.current = stack.length;
  const navLayerKey = navEntry ? pushedKeyRef.current || navKey : undefined;

  const navTarget = useMemo(() => {
    if (!navEntry) return null;
    if (navEntry.type === 'discover') {
      return (
        <DiscoverScreen
          initialCategory={navEntry.params?.category}
          initialOrder={navEntry.params?.order}
        />
      );
    }
    if (navEntry.type === 'search') {
      return <SearchScreen initialQuery={navEntry.params?.query ?? ''} />;
    }
    return (
      <AlbumDetailScreen
        albumId={navEntry.params.albumId}
        fallbackTitle={navEntry.params.title}
        onOpenReader={openReader}
      />
    );
  }, [navEntry, openReader]);

  const renderPane = (
    id: TabId,
    keepAlive: ReturnType<typeof useTabKeepAlive>,
    node: React.ReactNode,
    pullRef?: React.Ref<HTMLDivElement>
  ) => (
    <div
      key={id}
      id={`tabpanel-${id}`}
      role="tabpanel"
      aria-labelledby={`tab-${id}`}
      ref={pullRef}
      className="tab-pane"
      hidden={tab !== id}
      inert={tab !== id}
      aria-hidden={tab !== id}
      data-enter={enterPane === id ? '' : undefined}
      onScrollCapture={keepAlive.onScrollCapture}
    >
      <div ref={keepAlive.paneRef} className="tab-pane-inner">
        {keepAlive.mounted ? node : null}
      </div>
    </div>
  );

  return (
    <div className={`app${chromeHidden ? ' chrome-hidden' : ''}${navEntry ? ' nav-open' : ''}`}>
      <div ref={contentRef} className={`app-content${navEntry ? ' is-covered' : ''}`}>
        {renderPane(
          'home',
          homeKeepAlive,
          <HomeScreen onOpenReader={openReader} />,
          homePullRef
        )}
        {renderPane(
          'library',
          libraryKeepAlive,
          <LibraryScreen
            onOpenReader={(item, startPage, chapter) =>
              openReader({
                filePath: item.filePath,
                title: item.title,
                pageCount: chapter?.pageCount ?? item.pageCount,
                pagesDir: item.pagesDir,
                albumId: item.albumId,
                ...(chapter
                  ? {
                      photoId: chapter.photoId,
                      chapterSort: chapter.sort,
                      pageStart: chapter.pageStart,
                    }
                  : {}),
                ...(startPage != null ? {startPage} : {}),
              })
            }
          />
        )}
        {renderPane('tasks', tasksKeepAlive, <TasksScreen />)}
        {renderPane('settings', settingsKeepAlive, <SettingsScreen />)}
      </div>
      <nav className="app-tabbar" role="tablist" aria-label={t('tab.navigation')}>
        {TABS.map((item) => (
          <button
            key={item.id}
            id={`tab-${item.id}`}
            role="tab"
            aria-selected={tab === item.id}
            aria-controls={`tabpanel-${item.id}`}
            className={`tab-item${tab === item.id ? ' is-active' : ''}`}
            onClick={() => handleTabChange(item.id)}
          >
            <span className="tab-icon">
              <Icon name={item.icon} size={24} />
            </span>
            <span className="tab-label">{t(item.labelKey)}</span>
          </button>
        ))}
      </nav>
      {navTarget ? (
        <div
          key={navLayerKey}
          ref={navLayerRef}
          className={`nav-layer${navEntry?.type === 'search' ? ' is-search' : ''}${navClosing ? ' is-closing' : ''}`}
        >
          <Suspense fallback={null}>{navTarget}</Suspense>
        </div>
      ) : null}
      {reader ? (
        <Suspense fallback={null}>
          <ReaderScreen target={reader} closing={readerClosing} onClose={closeReader} />
        </Suspense>
      ) : null}
      <ToastHost />
      <FirstRunSetup open={setupOpen} onDone={finishSetup} />
      <UpdatePrompt
        open={updateOpen}
        update={update}
        onClose={() => useUpdateStore.getState().setPromptOpen(false)}
      />
    </div>
  );
}
