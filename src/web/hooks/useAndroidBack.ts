/** Routes Android hardware back through the shared layer stack before minimizing the app. */
import {useEffect} from 'react';
import {Capacitor} from '@capacitor/core';
import {App as CapacitorApp} from '@capacitor/app';
import {handleBack} from '@/web/navigation/backLayer';

export function useAndroidBack(): void {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const listener = CapacitorApp.addListener('backButton', () => {
      if (!handleBack()) {
        void CapacitorApp.minimizeApp();
      }
    });
    return () => void listener.then((handle) => handle.remove());
  }, []);
}
