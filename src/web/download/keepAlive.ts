/** Android foreground-service bridge so the download queue survives backgrounding. */
import {Capacitor, registerPlugin} from '@capacitor/core';
import {t} from '@/web/i18n';
import {useSettingsStore} from '@/web/stores/settings';

interface KeepAlivePlugin {
  start(opts: {title?: string; text?: string; progress?: number}): Promise<void>;
  update(opts: {title?: string; text?: string; progress?: number}): Promise<void>;
  stop(): Promise<void>;
  isIgnoringBatteryOptimizations(): Promise<{ignoring: boolean}>;
  requestIgnoreBatteryOptimizations(): Promise<void>;
}

const plugin = registerPlugin<KeepAlivePlugin>('DownloadKeepAlive');

const NOTIFY_THROTTLE_MS = 1000;

let running = false;
let lastNotifyAt = 0;
let lastPercent = -1;
let inflight: Promise<void> | null = null;

function onAndroid(): boolean {
  return Capacitor.getPlatform() === 'android';
}

/** Battery-optimization exemption entry point for the settings screen. */
export async function isIgnoringBatteryOptimizations(): Promise<boolean> {
  if (!onAndroid()) return true;
  try {
    const {ignoring} = await plugin.isIgnoringBatteryOptimizations();
    return ignoring;
  } catch {
    return true;
  }
}

export async function requestIgnoreBatteryOptimizations(): Promise<void> {
  if (!onAndroid()) return;
  await plugin.requestIgnoreBatteryOptimizations().catch(() => undefined);
}

function notifyLabel(done: number, total: number): string {
  if (total <= 0) return t('keepAlive.starting');
  return t('keepAlive.progress', {done, total});
}

/**
 * Called by the download runner after every progress flush. Starts the service
 * on the first active task, throttles notification updates, and stops it once
 * the queue drains.
 */
export function syncKeepAlive(active: {done: number; total: number} | null): void {
  if (!onAndroid()) return;
  if (active && !useSettingsStore.getState().settings.backgroundDownload) return;

  if (!active) {
    if (!running) return;
    running = false;
    lastPercent = -1;
    lastNotifyAt = 0;
    void plugin.stop().catch(() => undefined);
    return;
  }

  const percent =
    active.total > 0 ? Math.min(100, Math.round((active.done / active.total) * 100)) : -1;
  const now = Date.now();

  if (!running) {
    running = true;
    lastPercent = percent;
    lastNotifyAt = now;
    void plugin
      .start({
        title: t('keepAlive.title'),
        text: notifyLabel(active.done, active.total),
        progress: percent,
      })
      .catch(() => {
        running = false;
      });
    return;
  }

  if (percent === lastPercent && now - lastNotifyAt < NOTIFY_THROTTLE_MS) return;
  if (now - lastNotifyAt < NOTIFY_THROTTLE_MS) return;

  lastPercent = percent;
  lastNotifyAt = now;
  if (inflight) return;
  inflight = plugin
    .update({
      title: t('keepAlive.title'),
      text: notifyLabel(active.done, active.total),
      progress: percent,
    })
    .catch(() => undefined)
    .finally(() => {
      inflight = null;
    });
}

/** Drops the notification when downloads are paused or the queue is cleared. */
export function stopKeepAlive(): void {
  syncKeepAlive(null);
}
