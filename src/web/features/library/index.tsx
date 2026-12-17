import {t} from '@/web/i18n';
import {useCallback, useMemo, useState} from 'react';
import type {AlbumCardData} from '@/web/shared/AlbumCard';
import {AlbumCard} from '@/web/shared/AlbumCard';
import {SearchBar} from '@/web/shared/SearchBar';
import {EmptyState} from '@/web/ui/EmptyState';
import {AlbumCardSkeleton} from '@/web/shared/Skeletons';
import {SectionHeader} from '@/web/ui/SectionHeader';
import {Segmented} from '@/web/ui/Segmented';
import type {SegmentedOption} from '@/web/ui/Segmented';
import {ConfirmDialog} from '@/web/ui/ConfirmDialog';
import type {LibraryItem} from '@/web/stores/library';
import type {DownloadedChapter} from '@/core/download/types';
import {LOCAL_ID_OFFSET} from '@/web/library/discoverLibrary';
import {useLibraryStore} from '@/web/stores/library';
import {loadImageDocMeta} from '@/web/reader/image-doc';
import {createDownloadRuntime} from '@/web/download/createDownloadRuntime';
import {useSettingsStore} from '@/web/stores/settings';
import {showToast} from '@/web/ui/Toast';
import {useHistoryStore} from '@/web/stores/history';
import {coverUrlOf} from '@/core/api';
import {ContentSwap} from '@/web/shared/ContentSwap';
import {Select} from '@/web/ui/Select';
import {Button} from '@/web/ui/Button';
import styles from './library.module.css';

type CategoryKey = 'all' | 'favorite' | 'downloaded' | 'recent';
type SortKey = 'recent' | 'downloaded' | 'title';

const CATEGORIES: SegmentedOption<CategoryKey>[] = [
  {value: 'all', label: t('library.catAll')},
  {value: 'favorite', label: t('library.catFavorite')},
  {value: 'downloaded', label: t('library.catDownloaded')},
  {value: 'recent', label: t('library.catRecent')},
];

export function LibraryScreen({
  onOpenReader,
}: {
  onOpenReader: (
    item: LibraryItem,
    startPage?: number,
    chapter?: DownloadedChapter
  ) => void;
}) {
  const items = useLibraryStore((s) => s.items);
  const loaded = useLibraryStore((s) => s.loaded);
  const toggleFavorite = useLibraryStore((s) => s.toggleFavorite);
  const removeItem = useLibraryStore((s) => s.remove);
  const markOpened = useLibraryStore((s) => s.markOpened);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CategoryKey>('all');
  const [sort, setSort] = useState<SortKey>('recent');
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [pendingDelete, setPendingDelete] = useState<LibraryItem | null>(null);
  const [pendingBatchDelete, setPendingBatchDelete] = useState<number[] | null>(null);

  const filtered = useMemo(() => {
    let list = items;
    if (category === 'favorite') {
      list = list.filter((it) => it.favorite);
    } else if (category === 'recent') {
      list = list.filter((it) => (it.lastOpenedAt ?? 0) > 0);
    }
    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (it) => it.title.toLowerCase().includes(q) || String(it.albumId).includes(q)
      );
    }
    const sorted = [...list];
    if (sort === 'title') {
      sorted.sort((a, b) => a.title.localeCompare(b.title, 'zh-CN'));
    } else if (sort === 'downloaded') {
      sorted.sort((a, b) => (b.downloadedAt ?? 0) - (a.downloadedAt ?? 0));
    } else {
      sorted.sort(
        (a, b) =>
          (b.lastOpenedAt ?? b.downloadedAt ?? 0) - (a.lastOpenedAt ?? a.downloadedAt ?? 0)
      );
    }
    return sorted;
  }, [items, category, query, sort]);

  const showEmpty = filtered.length === 0;
  const historyByAlbum = useHistoryStore((s) => s.entries);
  const emptyTitle =
    query || category !== 'all' ? t('library.emptyMatch') : t('library.empty');
  const emptyHint =
    query || category !== 'all' ? t('library.emptyMatchHint') : t('library.emptyHint');
  const handleDelete = useCallback(
    (album: AlbumCardData) => {
      const item = items.find((it) => it.albumId === album.albumId);
      if (!item) return;
      setPendingDelete(item);
    },
    [items]
  );

  const confirmDelete = useCallback(() => {
    const item = pendingDelete;
    setPendingDelete(null);
    if (!item) return;
    removeItem(item.albumId);
    const runtime = createDownloadRuntime(useSettingsStore.getState().settings);
    void runtime.fs.unlink(item.filePath).catch(() => undefined);
    showToast(t('library.deleted', {title: item.title}), 'info');
  }, [pendingDelete, removeItem]);

  const toggleSelecting = () => {
    setSelecting((value) => !value);
    setSelected(new Set());
  };

  const toggleSelected = (albumId: number) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(albumId)) {
        next.delete(albumId);
      } else {
        next.add(albumId);
      }
      return next;
    });
  };

  const favoriteSelected = () => {
    const ids = [...selected];
    const store = useLibraryStore.getState();
    ids.forEach((albumId) => store.patchItem(albumId, {favorite: true}));
    setSelecting(false);
    setSelected(new Set());
    showToast(t('library.batchFavorited', {count: ids.length}), 'success');
  };

  const confirmBatchDelete = () => {
    const ids = pendingBatchDelete;
    setPendingBatchDelete(null);
    if (!ids || ids.length === 0) return;
    const runtime = createDownloadRuntime(useSettingsStore.getState().settings);
    void Promise.all(
      ids.map(async (albumId) => {
        const item = useLibraryStore.getState().items.find((entry) => entry.albumId === albumId);
        if (!item) return;
        await runtime.fs.unlink(item.filePath).catch(() => undefined);
        useLibraryStore.getState().remove(albumId);
      })
    ).then(() => {
      setSelecting(false);
      setSelected(new Set());
      showToast(t('library.batchDeleted', {count: ids.length}), 'info');
    });
  };

  const handlePress = useCallback(
    (album: AlbumCardData) => {
      const item = items.find((it) => it.albumId === album.albumId);
      if (!item) return;
      const entry = useHistoryStore.getState().entries[String(item.albumId)];
      markOpened(item.albumId);
      if (item.pagesDir) {
        void loadImageDocMeta(item.pagesDir).catch(() => undefined);
      }
      const chapter =
        item.chapters?.find((candidate) => candidate.photoId === entry?.photoId) ??
        item.chapters?.find((candidate) => candidate.sort === entry?.chapterSort) ??
        item.chapters?.[0];
      const page =
        chapter && (entry?.photoId !== chapter.photoId && entry?.chapterSort !== chapter.sort)
          ? undefined
          : entry?.page;
      onOpenReader(item, page, chapter);
    },
    [items, markOpened, onOpenReader]
  );

  const handleFavorite = useCallback(
    (album: AlbumCardData) => {
      const item = items.find((it) => it.albumId === album.albumId);
      const next = !item?.favorite;
      toggleFavorite(album.albumId);
      showToast(
        next
          ? t('library.favorited', {title: album.title})
          : t('library.unfavorited', {title: album.title}),
        next ? 'success' : 'info'
      );
    },
    [items, toggleFavorite]
  );

  return (
    <div className="app-screen">
      <SectionHeader title={t('library.title')} />
      <div className={styles.filters}>
        <SearchBar value={query} onChange={setQuery} placeholder={t('library.search')} />
        {items.length > 0 ? (
          <>
            <Segmented
              options={CATEGORIES}
              value={category}
              onChange={setCategory}
              size="sm"
              ariaLabel={t('library.category')}
            />
            <div className={styles.sortRow}>
              <Select
                label={t('library.sort')}
                value={sort}
                options={[
                  {value: 'recent', label: t('library.sortRecent')},
                  {value: 'downloaded', label: t('library.sortDownloaded')},
                  {value: 'title', label: t('library.sortTitle')},
                ]}
                onChange={setSort}
              />
              <Button variant="ghost" size="sm" onClick={toggleSelecting}>
                {selecting ? t('library.done') : t('library.select')}
              </Button>
            </div>
            {selecting ? (
              <div className={styles.batchBar}>
                <span>{t('library.selected', {count: selected.size})}</span>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={selected.size === 0}
                  onClick={favoriteSelected}
                >
                  {t('library.batchFavorite')}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={selected.size === 0}
                  onClick={() => setPendingBatchDelete([...selected])}
                >
                  {t('library.batchDelete')}
                </Button>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
      <ContentSwap
        swapKey={
          !loaded && items.length === 0
            ? 'skeleton'
            : showEmpty
              ? `empty:${category}:${query}`
              : `grid:${category}:${query}`
        }
      >
        {!loaded && items.length === 0 ? (
          <AlbumCardSkeleton count={6} />
        ) : showEmpty ? (
          <div className="app-empty">
            <EmptyState icon="photo-library" title={emptyTitle} hint={emptyHint} />
          </div>
        ) : (
          <div className={`${styles.grid} grid-cards`}>
            {filtered.map((item) => {
              const entry = historyByAlbum[String(item.albumId)];
              const card: AlbumCardData = entry
                ? {...item, progress: {page: entry.page, total: entry.total}}
                : item;
              return (
                <AlbumCard
                  key={item.albumId}
                  album={
                    // Hash ids for files dropped in by hand have no CDN cover.
                    card.albumId > 0 && card.albumId < LOCAL_ID_OFFSET && !card.coverUrl
                      ? {...card, coverUrl: coverUrlOf(card.albumId)}
                      : card
                  }
                  onPress={handlePress}
                  onFavorite={handleFavorite}
                  onDelete={handleDelete}
                  selectable={selecting}
                  selected={selected.has(item.albumId)}
                  onSelect={() => toggleSelected(item.albumId)}
                />
              );
            })}
          </div>
        )}
      </ContentSwap>
      <ConfirmDialog
        open={pendingDelete != null}
        title={t('library.deleteTitle')}
        message={pendingDelete ? t('library.deleteMessage', {title: pendingDelete.title}) : ''}
        confirmLabel={t('common.delete')}
        danger
        messageEllipsis
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
      <ConfirmDialog
        open={pendingBatchDelete != null}
        title={t('library.batchDeleteTitle')}
        message={
          pendingBatchDelete
            ? t('library.batchDeleteMessage', {count: pendingBatchDelete.length})
            : ''
        }
        confirmLabel={t('common.delete')}
        danger
        onConfirm={confirmBatchDelete}
        onCancel={() => setPendingBatchDelete(null)}
      />
    </div>
  );
}
