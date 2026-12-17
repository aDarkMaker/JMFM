/** Android keep-awake bridge scoped to an open reader. */
import {Capacitor, registerPlugin} from '@capacitor/core';

interface ReaderKeepAwakeNative {
  setKeepAwake(options: {enabled: boolean}): Promise<void>;
}

const plugin = registerPlugin<ReaderKeepAwakeNative>('ReaderKeepAwake');

export async function setReaderKeepAwake(enabled: boolean): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  await plugin.setKeepAwake({enabled}).catch(() => undefined);
}
