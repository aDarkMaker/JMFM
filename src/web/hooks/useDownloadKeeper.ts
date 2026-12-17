/** Restores the download queue after Android froze or killed the WebView. */
import {useEffect, useRef} from 'react';
import {Capacitor} from '@capacitor/core';
import {App} from '@capacitor/app';
import {useDownloadStore} from '@/web/stores/download';
import {useDownloadTask} from '@/web/hooks/useDownloadTask';
import {isRunning, resumeQueue} from '@/web/download/queue';
import {stopKeepAlive, syncKeepAlive} from '@/web/download/keepAlive';
import {useSettingsStore} from '@/web/stores/settings';

const RESUME_DELAY_MS = 400;

/**
 * While the app is in the foreground the queue pumps itself. When the OS
 * suspends the WebView the in-memory `running` set survives but no timer fires,
 * so on resume any task still marked `running` without a live runner is walked
 * back to `paused` and re-queued.
 */
export function useDownloadKeeper() {
  const {resumeAllTasks} = useDownloadTask();
  const loaded = useDownloadStore((s) => s.loaded);
  const settingsLoaded = useSettingsStore((s) => s.loaded);
  const resumeOnLaunch = useSettingsStore((s) => s.settings.resumeQueueOnLaunch);
  const launchResumeDone = useRef(false);

  useEffect(() => {
    if (!loaded || !settingsLoaded || launchResumeDone.current) return;
    launchResumeDone.current = true;
    if (resumeOnLaunch) {
      resumeAllTasks(['paused']);
    }
  }, [loaded, settingsLoaded, resumeOnLaunch, resumeAllTasks]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    const restore = () => {
      const tasks = useDownloadStore.getState().tasks;
      const orphaned = tasks.filter((t) => t.status === 'running' && !isRunning(t.id));
      if (orphaned.length > 0) {
        for (const task of orphaned) {
          task.controller?.cancel();
          useDownloadStore.getState().setStatus(task.id, 'paused');
        }
        resumeAllTasks();
      } else {
        resumeQueue();
      }
      const active = useDownloadStore.getState().tasks.find((t) => t.status === 'running');
      syncKeepAlive(active ? {done: active.done, total: active.total} : null);
    };

    let timer: ReturnType<typeof setTimeout> | null = null;
    const onChange = (state: {isActive: boolean}) => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (!state.isActive) {
        // Keep the service up while a download runs; stop it when idle.
        const active = useDownloadStore.getState().tasks.find((t) => t.status === 'running');
        if (!active) stopKeepAlive();
        return;
      }
      timer = setTimeout(restore, RESUME_DELAY_MS);
    };

    const sub = App.addListener('appStateChange', onChange);
    return () => {
      if (timer) clearTimeout(timer);
      void sub.then((handle) => handle.remove());
    };
  }, [resumeAllTasks]);
}
