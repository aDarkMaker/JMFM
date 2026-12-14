import {useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';

/**
 * Keeps a screen mounted once it has been visited and restores its scroll
 * offset when it becomes visible again. Inactive panes stay laid out but are
 * inert, so the WebView keeps decoded bitmaps instead of refetching covers.
 *
 * `preload` mounts the pane during idle time: the first switch to a tab must
 * not pay the whole mount cost inside the transition.
 */
export function useTabKeepAlive(active: boolean, preload = false) {
  const paneRef = useRef<HTMLDivElement | null>(null);
  const [mounted, setMounted] = useState(active);
  const offsets = useRef(new Map<string, number>());

  const scrollerOf = () => paneRef.current?.querySelector<HTMLElement>('.app-screen') ?? null;

  useEffect(() => {
    if (active && !mounted) setMounted(true);
  }, [active, mounted]);

  useEffect(() => {
    if (!preload || mounted) return;
    if (typeof requestIdleCallback === 'function') {
      const id = requestIdleCallback(() => setMounted(true), {timeout: 1200});
      return () => cancelIdleCallback(id);
    }
    const timer = setTimeout(() => setMounted(true), 300);
    return () => clearTimeout(timer);
  }, [preload, mounted]);

  // Layout effect: the offset must land in the same commit that clears
  // `hidden`, otherwise the pane paints one frame at scrollTop 0 and snaps.
  useLayoutEffect(() => {
    if (!active) return;
    const el = scrollerOf();
    if (!el) return;
    el.scrollTop = offsets.current.get('y') ?? 0;
  }, [active]);

  const onScrollCapture = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const el = e.target as HTMLElement;
    if (!el.classList?.contains('app-screen')) return;
    offsets.current.set('y', el.scrollTop);
  }, []);

  // `active` forces the mount in the same commit that clears `hidden`; waiting
  // for the effect would paint one empty frame on a first-ever visit.
  return {paneRef, mounted: mounted || active, onScrollCapture};
}
