/** Resolves a cover path to a displayable <img src>: local file first, remote fallback second. */
import {useCallback, useEffect, useState} from 'react';
import {coverSrcChain, invalidateCoverSrc, peekCoverSrc, resolveCoverSrc} from '@/web/library/coverCache';

interface LocalState {
  path?: string;
  src: string | null;
  /** False while an async local resolve is still in flight. */
  settled: boolean;
}

function initialState(coverPath?: string): LocalState {
  if (!coverPath) return {path: undefined, src: null, settled: true};
  const peeked = peekCoverSrc(coverPath);
  return {path: coverPath, src: peeked, settled: peeked != null};
}

/**
 * `escalate` advances to the next candidate after an <img> error; a false
 * return means every source failed and the caller must show the glyph.
 */
export function useCoverSrc(
  coverPath?: string,
  albumDir?: string,
  fallbackSrc?: string
): [src: string | null, escalate: () => boolean] {
  const [local, setLocal] = useState<LocalState>(() => initialState(coverPath));
  const [advance, setAdvance] = useState<{path?: string; index: number}>(
    () => ({path: coverPath, index: 0})
  );
  // A stale SAF URI is cached, so the probe must run again after an error.
  const [reprobe, setReprobe] = useState(0);

  useEffect(() => {
    let alive = true;
    setAdvance({path: coverPath, index: 0});
    const peeked = coverPath ? peekCoverSrc(coverPath) : null;
    setLocal({path: coverPath, src: peeked, settled: coverPath ? peeked != null : true});
    if (!coverPath || peeked) return;
    if (/^https?:/.test(coverPath)) {
      setLocal({path: coverPath, src: coverPath, settled: true});
      return;
    }
    void resolveCoverSrc(coverPath, albumDir).then((next) => {
      if (alive) setLocal({path: coverPath, src: next, settled: true});
    });
    return () => {
      alive = false;
    };
  }, [coverPath, albumDir, reprobe]);

  // A resolve that lands after render must not be judged by the previous path.
  const current = local.path === coverPath ? local : initialState(coverPath);
  const candidates = coverSrcChain(current.src, current.settled, fallbackSrc);

  const index = advance.path === coverPath ? advance.index : 0;
  const src = candidates[index] ?? null;

  const escalate = useCallback(() => {
    if (!coverPath) return false;
    // A stale SAF URI is cached, so re-probe the local file once before
    // falling through: the file may exist behind a rotated grant.
    if (index === 0 && current.src && reprobe === 0) {
      invalidateCoverSrc(coverPath);
      setReprobe(1);
      return true;
    }
    if (index + 1 >= candidates.length) return false;
    setAdvance({path: coverPath, index: index + 1});
    return true;
  }, [candidates.length, coverPath, current.src, index, reprobe]);

  return [src, escalate];
}
