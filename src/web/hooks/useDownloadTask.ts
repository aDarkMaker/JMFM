import {useCallback, useEffect} from 'react';
import type {DownloadEvent} from '@/core/download';
import { DownloadService, isCanceledError} from '@/core/download';
import {ApiClient} from '@/core/api';
import {createHttpClient} from '@/core/net';
import {createDownloadRuntime} from '@/web/download/createDownloadRuntime';
import {useSettingsStore} from '@/web/stores/settings';
import {useDownloadStore} from '@/web/stores/download';
import type { AlbumInfo} from '@/web/library/saveToLibrary';
import {saveToLibrary} from '@/web/library/saveToLibrary';
import {useLibraryStore} from '@/web/stores/library';
import {
  enqueueDownload,
  abortDownload,
  isDownloadAborted,
  clearDownloadAborted,
  clearQueue,
  isRunning,
  setQueueConcurrency,
} from '@/web/download/queue';
import {cleanupTaskFiles} from '@/web/download/taskCleanup';
import {syncKeepAlive, stopKeepAlive} from '@/web/download/keepAlive';
import {uid} from '@/web/library/uid';
import {autoDownloadBudget, readDeviceProfile} from '@/web/download/autoConcurrency';
import {formatTaskError} from '@/web/util/formatTaskError';
import {isStorageFullError} from '@/core/download/preflight';
import {preflightDownload, lowStorageMessage} from '@/web/download/preflight';
import {notifyDownloadComplete} from '@/web/download/nativeDownload';
import {showToast} from '@/web/stores/toast';
import {t} from '@/web/i18n';
import type {TaskStatus} from '@/web/stores/download';
import type {DownloadedChapter} from '@/core/download/types';

export function useDownloadTask() {
  const downloadPath = useSettingsStore((s) => s.settings.downloadPath);
  const proxyEnabled = useSettingsStore((s) => s.settings.proxyEnabled);
  const proxy = useSettingsStore((s) => s.settings.proxy);
  const retryTimes = useSettingsStore((s) => s.settings.retryTimes);
  const imageThreads = useSettingsStore((s) => s.settings.imageThreads);
  const imageFormat = useSettingsStore((s) => s.settings.imageFormat);

  useEffect(() => {
    // Album parallelism is a device capability, not a preference: never ask.
    setQueueConcurrency(autoDownloadBudget(readDeviceProfile()).albums);
  }, []);

  const runTask = useCallback(
    async (taskId: string) => {
      const http = createHttpClient({
        ...(proxyEnabled && proxy ? {proxy} : {}),
        maxRetries: retryTimes,
      });
      const runtime = createDownloadRuntime(useSettingsStore.getState().settings);
      const source = new ApiClient(http);
      const budget = autoDownloadBudget(readDeviceProfile());
      const pageThreads = imageThreads > 0 ? imageThreads : budget.pageThreads;
      const service = new DownloadService({
        http,
        source,
        runtime,
        downloadPath,
        concurrency: pageThreads,
        cpuCount: typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4,
        imageFormat: imageFormat === 'webp' ? 'webp' : 'jpg',
      });

      const task = useDownloadStore.getState().tasks.find((t) => t.id === taskId);
      if (!task) return;
      const albumId = task.albumId;
      let albumInfo: AlbumInfo | null = null;
      let albumTotal = 0;
      const chapterManifest: DownloadedChapter[] = [];
      const controller = {
        paused: false,
        cancel() {
          this.paused = true;
        },
      };
      useDownloadStore.getState().setController(taskId, controller);
      useDownloadStore.getState().setStatus(taskId, 'running');

      try {
        const albumDir = await service.downloadAlbum(
          albumId,
          (e: DownloadEvent) => {
            if (isDownloadAborted(taskId) || controller.paused) {
              controller.cancel();
              return;
            }
            if (e.type === 'album-parsed') {
              albumInfo = {title: e.title, chapters: e.chapters, author: e.author, tags: e.tags};
              useDownloadStore.getState().setTitle(taskId, e.title);
              useDownloadStore.getState().updateChapter(taskId, 0, e.chapters);
            } else if (e.type === 'chapter') {
              useDownloadStore.getState().updateChapter(taskId, e.index, e.total);
            } else if (e.type === 'chapter-complete') {
              chapterManifest.push(e.chapter);
            } else if (e.type === 'image') {
              albumTotal = e.albumTotal;
              useDownloadStore.getState().updateProgress(taskId, e.albumDone, e.albumTotal);
              // Foreground service follows the album-level page counter.
              syncKeepAlive({done: e.albumDone, total: e.albumTotal});
            }
          },
          {controller}
        );
        if (controller.paused || isDownloadAborted(taskId)) {
          return;
        }
        useDownloadStore.getState().setStatus(taskId, 'done');
        if (albumInfo && albumTotal > 0) {
          await saveToLibrary(
            albumId,
            albumInfo,
            albumTotal,
            albumDir,
            http,
            runtime,
            useLibraryStore.getState(),
            chapterManifest
          );
          if (useSettingsStore.getState().settings.notifyOnComplete) {
            const completedTitle =
              useDownloadStore.getState().tasks.find((item) => item.id === taskId)?.title ??
              task.title;
            void notifyDownloadComplete(
              t('download.doneTitle'),
              t('download.doneText', {title: completedTitle})
            );
          }
        }
      } catch (err) {
        if (isCanceledError(err)) {
          if (!isDownloadAborted(taskId)) {
            const current = useDownloadStore.getState().tasks.find((t) => t.id === taskId);
            // cancel() already flips to paused; leave pending (resume-while-winding-down) alone.
            if (current?.controller === controller && current.status === 'running') {
              useDownloadStore.getState().setStatus(taskId, 'paused');
            }
          }
        } else if (isStorageFullError(err)) {
          const store = useDownloadStore.getState();
          store.pauseAll();
          clearQueue();
          stopKeepAlive();
          store.setStatus(taskId, 'paused', t('download.storageFull'));
          showToast(t('download.storageFull'), 'error');
        } else {
          useDownloadStore
            .getState()
            .setStatus(
              taskId,
              'error',
              formatTaskError(err instanceof Error ? err.message : String(err))
            );
        }
      } finally {
        clearDownloadAborted(taskId);
        syncKeepAlive(null);
        const current = useDownloadStore.getState().tasks.find((t) => t.id === taskId);
        if (current?.status === 'pending') {
          enqueueDownload(taskId, () => runTask(taskId));
        }
      }
    },
    [downloadPath, proxyEnabled, proxy, retryTimes, imageThreads, imageFormat]
  );

  const startDownload = useCallback(
    (taskId: string) => {
      const task = useDownloadStore.getState().tasks.find((t) => t.id === taskId);
      if (!task || task.status === 'running' || task.status === 'done') return;
      const enqueued = enqueueDownload(taskId, () => runTask(taskId));
      // Prior runner may still hold the queue slot while cancel settles; mark pending
      // so its finally re-enqueues a clean parse/download pass.
      if (!enqueued && isRunning(taskId)) {
        useDownloadStore.getState().setStatus(taskId, 'pending');
      }
    },
    [runTask]
  );

  /** Restart every paused/errored task by actually re-queueing it. */
  const resumeAllTasks = useCallback((statuses: TaskStatus[] = ['paused', 'error']): number => {
    const paused = useDownloadStore
      .getState()
      .tasks.filter((t) => statuses.includes(t.status));
    if (paused.length === 0) return 0;
    useDownloadStore.getState().resumeAll();
    let count = 0;
    for (const task of paused) {
      enqueueDownload(task.id, () => runTask(task.id));
      count += 1;
    }
    return count;
  }, [runTask]);

  /** Pause everything: cancel running controllers and drop the pending queue. */
  const pauseAllTasks = useCallback((): void => {
    useDownloadStore.getState().pauseAll();
    clearQueue();
    stopKeepAlive();
  }, []);

  const cancel = useCallback((taskId: string) => {
    const task = useDownloadStore.getState().tasks.find((t) => t.id === taskId);
    if (!task || (task.status !== 'running' && task.status !== 'pending')) return;
    task.controller?.cancel();
    // Flip UI in the same tick; the runner exits on the next cancel check.
    useDownloadStore.getState().setStatus(taskId, 'paused');
  }, []);

  const removeTask = useCallback((taskId: string) => {
    const task = useDownloadStore.getState().tasks.find((t) => t.id === taskId);
    if (!task) {
      return;
    }
    abortDownload(taskId);
    task.controller?.cancel();
    if (task.status !== 'done') {
      void cleanupTaskFiles(task).then(() => {
        useLibraryStore.getState().remove(task.albumId);
      });
    }
  }, []);

  const enqueueAlbum = useCallback(
    (albumId: number, title: string): void => {
      void (async () => {
        const existing = useDownloadStore.getState().tasks.find((task) => task.albumId === albumId);
        if (!existing) {
          const result = await preflightDownload(useSettingsStore.getState().settings);
          if (result.blockers.includes('not-writable')) {
            showToast(t('download.notWritable'), 'error');
            return;
          }
          if (result.blockers.includes('low-storage')) {
            showToast(t('download.lowStorage', {mb: lowStorageMessage()}), 'error');
            return;
          }
        }
        const id = uid();
        useDownloadStore.getState().addBatch([{id, albumId, title}]);
        const task = useDownloadStore.getState().tasks.find((item) => item.albumId === albumId);
        if (task) {
          startDownload(task.id);
        }
      })().catch((error) => {
        console.error('Failed to enqueue download:', error);
        showToast(t('download.enqueueFailed'), 'error');
      });
    },
    [startDownload]
  );

  /** Re-queue albums for repair: clears finished tasks, batch-adds, then starts downloads. */
  const enqueueAlbumsForRepair = useCallback(
    (albums: {albumId: number; title: string}[]): number => {
      const unique = new Map<number, string>();
      for (const album of albums) {
        unique.set(album.albumId, album.title);
      }
      const entries = [...unique.entries()].map(([albumId, title]) => ({albumId, title}));
      if (entries.length === 0) {
        return 0;
      }

      const store = useDownloadStore.getState();
      const albumIds = entries.map((e) => e.albumId);
      for (const task of store.tasks) {
        if (!albumIds.includes(task.albumId)) continue;
        if (task.status === 'running' || task.status === 'pending') {
          continue;
        }
        task.controller?.cancel();
        store.remove(task.id);
      }

      const fresh = entries.map((e) => ({id: uid(), albumId: e.albumId, title: e.title}));
      store.addBatch(fresh);

      let queued = 0;
      for (const {albumId} of entries) {
        const task = useDownloadStore.getState().tasks.find((t) => t.albumId === albumId);
        if (!task || task.status === 'running') {
          continue;
        }
        if (task.status === 'pending') {
          startDownload(task.id);
          queued += 1;
        }
      }
      return queued;
    },
    [startDownload]
  );

  return {
    startDownload,
    cancel,
    removeTask,
    enqueueAlbum,
    enqueueAlbumsForRepair,
    resumeAllTasks,
    pauseAllTasks,
  };
}
