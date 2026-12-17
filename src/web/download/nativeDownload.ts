/** JS bridge for Android download permissions, free space, and completion notifications. */
import {Capacitor, registerPlugin, type PluginListenerHandle} from '@capacitor/core';

interface DownloadKeepAliveNative {
  getFreeBytes(): Promise<{bytes: number}>;
  getNotificationPermission(): Promise<{granted: boolean}>;
  requestNotificationPermission(): Promise<{granted: boolean}>;
  notifyCompleted(options: {title: string; text: string}): Promise<{shown: boolean}>;
  consumeOpenTab(): Promise<{tab: string | null}>;
  addListener(eventName: 'openTab', listener: (data: {tab: string}) => void): Promise<PluginListenerHandle>;
}

const plugin = registerPlugin<DownloadKeepAliveNative>('DownloadKeepAlive');

export async function getFreeBytes(): Promise<number | null> {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    const {bytes} = await plugin.getFreeBytes();
    return Number.isFinite(bytes) && bytes >= 0 ? bytes : null;
  } catch {
    return null;
  }
}

export async function ensureNotificationPermission(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return true;
  try {
    const current = await plugin.getNotificationPermission();
    if (current.granted) return true;
    const requested = await plugin.requestNotificationPermission();
    return requested.granted;
  } catch {
    return false;
  }
}

export async function notifyDownloadComplete(title: string, text: string): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  await plugin.notifyCompleted({title, text}).catch(() => undefined);
}

export async function consumeOpenTab(): Promise<'tasks' | null> {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    const {tab} = await plugin.consumeOpenTab();
    return tab === 'tasks' ? 'tasks' : null;
  } catch {
    return null;
  }
}

export function addOpenTabListener(listener: () => void): Promise<PluginListenerHandle> | null {
  if (!Capacitor.isNativePlatform()) return null;
  return plugin.addListener('openTab', () => listener());
}
