/** Reader screen shell: toolbar + image reader + error/loading overlays. */
import {useCallback, useEffect, useRef, useState} from 'react';
import {useSettingsStore} from '@/web/stores/settings';
import {t} from '@/web/i18n';
import type {ReaderTarget} from '@/web/reader/types';
import type {ImageReaderHandle} from '@/web/reader/image-reader';
import {ImageReader} from '@/web/reader/image-reader';
import {useHistoryStore} from '@/web/stores/history';
import {ReaderToolbar} from './ReaderToolbar';
import {ReaderStatus} from './ReaderStatus';
import {Sheet} from '@/web/ui/Sheet';
import {ListTile} from '@/web/ui/ListTile';
import {Segmented} from '@/web/ui/Segmented';
import {Slider} from '@/web/ui/Slider';
import {setReaderKeepAwake} from '@/web/reader/nativeReader';
import styles from './reader.module.css';
import '@/web/reader/engine.css';

export type {ReaderTarget} from '@/web/reader/types';

export function ReaderScreen({
  target,
  onClose,
  closing = false,
}: {
  target: ReaderTarget;
  onClose: () => void;
  closing?: boolean;
}) {
  const settings = useSettingsStore((s) => s.settings);
  const update = useSettingsStore((s) => s.update);
  const readerMode = settings.readerMode;
  const direction = settings.readerDirection;
  const isScroll = readerMode === 'scroll';
  const initialPages = target.pageCount ?? 0;
  const [page, setPage] = useState(target.startPage ?? 1);
  const [pages, setPages] = useState(initialPages);
  const pagesRef = useRef(initialPages);
  const [error, setError] = useState<string | null>(null);
  const [retryable, setRetryable] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [pageInput, setPageInput] = useState(String(target.startPage ?? 1));
  const [chromeVisible, setChromeVisible] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const pageNumRef = useRef(target.startPage ?? 1);
  const imageReaderRef = useRef<ImageReaderHandle | null>(null);
  const pageInputWrapRef = useRef<HTMLDivElement>(null);

  const syncToolbarPage = useCallback((p: number) => {
    pageNumRef.current = p;
    setPage(p);
    setPageInput(String(p));
  }, []);

  const recordProgress = useCallback(
    (p: number) => {
      if (!target.albumId) return;
      const total = pagesRef.current;
      if (total <= 0) return;
      useHistoryStore.getState().record({
        albumId: target.albumId,
        title: target.title,
        ...(target.photoId != null ? {photoId: target.photoId} : {}),
        ...(target.chapterSort != null ? {chapterSort: target.chapterSort} : {}),
        page: p,
        total,
      });
    },
    [target.albumId, target.title, target.photoId, target.chapterSort]
  );

  useEffect(() => {
    setError(null);
    setRetryable(true);
    if (target.pageCount) {
      setPages(target.pageCount);
      pagesRef.current = target.pageCount;
    }
  }, [target, reloadKey]);

  useEffect(() => {
    setChromeVisible(true);
  }, [target]);

  useEffect(() => {
    void setReaderKeepAwake(settings.readerKeepAwake);
    return () => {
      void setReaderKeepAwake(false);
    };
  }, [settings.readerKeepAwake]);

  const goTo = useCallback((next: number) => {
    imageReaderRef.current?.goTo(next);
  }, []);

  const zoom = useCallback((factor: number) => {
    imageReaderRef.current?.zoom(factor);
  }, []);

  const fitToWidth = useCallback(() => {
    imageReaderRef.current?.fitToWidth();
  }, []);

  const handlePageInputChange = useCallback(
    (raw: string) => {
      const digits = raw.replace(/\D/g, '');
      setPageInput(digits);
      const v = Number(digits);
      if (v >= 1) {
        goTo(v);
      }
    },
    [goTo]
  );

  const handleRetry = useCallback(() => {
    setError(null);
    setReloadKey((k) => k + 1);
  }, []);

  const handleImageReady = useCallback(
    (total: number) => {
      setPages(total);
      pagesRef.current = total;
      syncToolbarPage(pageNumRef.current);
    },
    [syncToolbarPage]
  );

  const handleImagePageChange = useCallback(
    (p: number) => {
      syncToolbarPage(p);
      recordProgress(p);
    },
    [syncToolbarPage, recordProgress]
  );

  const handleImageError = useCallback((e: string | null, canRetry = true) => {
    setError(e);
    setRetryable(canRetry);
  }, []);

  const handleTap = useCallback(
    (zone: 'left' | 'center' | 'right') => {
      if (!settings.readerTapZones) return;
      if (zone === 'center') {
        setChromeVisible((visible) => !visible);
        return;
      }
      const forward = zone === 'right' ? direction === 'ltr' : direction === 'rtl';
      goTo(pageNumRef.current + (forward ? 1 : -1));
    },
    [direction, goTo, settings.readerTapZones]
  );

  return (
    <div className={[styles.screen, closing ? styles.closing : ''].filter(Boolean).join(' ')}>
      {chromeVisible ? (
        <ReaderToolbar
          title={target.title}
          page={page}
          total={pages}
          pageInput={pageInput}
          inputWrapRef={pageInputWrapRef}
          onClose={onClose}
          onPageInput={handlePageInputChange}
          onPrev={() => goTo(pageNumRef.current - 1)}
          onNext={() => goTo(pageNumRef.current + 1)}
          onZoomOut={() => zoom(0.8)}
          onZoomIn={() => zoom(1.25)}
          onFit={fitToWidth}
          onSettings={() => setSettingsOpen(true)}
        />
      ) : null}
      <div className={styles.body}>
        <ImageReader
          key={reloadKey}
          ref={imageReaderRef}
          pagesDir={target.pagesDir}
          online={target.online}
          pageCount={target.pageCount}
          pageStart={target.pageStart}
          startPage={target.startPage}
          mode={isScroll ? 'scroll' : 'paged'}
          direction={direction}
          onTap={handleTap}
          onPageChange={handleImagePageChange}
          onReady={handleImageReady}
          onError={handleImageError}
        />
        <div
          className={styles.dim}
          style={{opacity: 1 - settings.readerBrightness}}
          aria-hidden
        />
        <ReaderStatus
          error={error}
          retryable={retryable}
          pages={pages}
          onRetry={handleRetry}
        />
      </div>
      <Sheet
        open={settingsOpen}
        title={t('reader.settings')}
        onClose={() => setSettingsOpen(false)}
      >
        <div className={styles.settingsPanel}>
          <ListTile
            variant="plain"
            icon="sort"
            title={t('reader.direction')}
            trailing={
              <Segmented
                size="sm"
                options={[
                  {value: 'ltr', label: t('reader.directionLtr')},
                  {value: 'rtl', label: t('reader.directionRtl')},
                ]}
                value={direction}
                onChange={(value) => void update({readerDirection: value})}
                ariaLabel={t('reader.direction')}
              />
            }
          />
          <ListTile
            variant="plain"
            icon="info"
            title={t('reader.tapZones')}
            subtitle={t('reader.tapZonesHint')}
            toggleValue={settings.readerTapZones}
            onToggleChange={(value) => void update({readerTapZones: value})}
          />
          <ListTile
            variant="plain"
            icon="visibility"
            title={t('reader.brightness')}
            trailing={
              <div className={styles.brightness}>
                <Slider
                  value={settings.readerBrightness}
                  min={0.35}
                  max={1}
                  step={0.05}
                  ariaLabel={t('reader.brightness')}
                  onChange={(value) => void update({readerBrightness: value})}
                />
                <span>{Math.round(settings.readerBrightness * 100)}%</span>
              </div>
            }
          />
          <ListTile
            variant="plain"
            icon="visibility"
            title={t('reader.keepAwake')}
            toggleValue={settings.readerKeepAwake}
            onToggleChange={(value) => void update({readerKeepAwake: value})}
          />
        </div>
      </Sheet>
    </div>
  );
}
