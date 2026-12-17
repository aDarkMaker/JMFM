/** Opens the tasks tab when a download notification or its cold-start intent asks for it. */
import {useEffect} from 'react';
import {Capacitor} from '@capacitor/core';
import {App as CapacitorApp} from '@capacitor/app';
import {addOpenTabListener, consumeOpenTab} from '@/web/download/nativeDownload';

export function useOpenTabFromNotification(onTasks: () => void): void {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let disposed = false;
    const consume = () => {
      void consumeOpenTab().then((tab) => {
        if (!disposed && tab === 'tasks') onTasks();
      });
    };
    consume();
    const openTab = addOpenTabListener(consume);
    const appState = CapacitorApp.addListener('appStateChange', ({isActive}) => {
      if (isActive) consume();
    });
    return () => {
      disposed = true;
      void openTab?.then((handle) => handle.remove());
      void appState.then((handle) => handle.remove());
    };
  }, [onTasks]);
}
