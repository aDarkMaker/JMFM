import {useEffect, useState} from 'react';
import styles from './poster.module.css';
import {useCoverSrc} from '@/web/hooks/useCoverSrc';
import {hasJapanese} from '@/web/hooks/useJapaneseFont';

export interface PosterProps {
  coverPath?: string;
  /** Local album directory used to resolve relative cover paths. */
  albumDir?: string;
  /** Remote CDN URL tried when the local cover is absent or fails to decode. */
  fallbackSrc?: string;
  title: string;
  /** Stable per-album tint when the cover is missing or still loading. */
  tintIndex?: number;
  /** Short label rendered inside the fallback block. */
  fallbackChars?: number;
  /** Omit to let the parent size the poster (e.g. absolute fill). */
  ratio?: '3/4' | '1/1' | '16/9' | 'fill';
  className?: string;
  /** Dark gradient anchored to the bottom for overlaid text. */
  scrim?: boolean;
  /** Top-right / top-left affordances rendered above the artwork. */
  children?: React.ReactNode;
}

const TINTS = 6;

/** Shared cover base: tint fallback, fade-in artwork, optional scrim. */
export function Poster({
  coverPath,
  albumDir,
  fallbackSrc,
  title,
  tintIndex,
  fallbackChars = 4,
  ratio = '3/4',
  className,
  scrim,
  children,
}: PosterProps) {
  const [src, escalate] = useCoverSrc(coverPath, albumDir, fallbackSrc);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [nonce, setNonce] = useState(0);

  // Only a different album resets the state: a `src` swap (cached blob
  // replacing the raw URL) must keep the already-painted image visible.
  useEffect(() => {
    setFailed(false);
    setLoaded(false);
    setNonce(0);
  }, [coverPath]);

  const tint = `var(--cover-tint-${(((tintIndex ?? 0) % TINTS) + TINTS) % TINTS + 1})`;
  const showImg = src !== null && !failed;
  const fill = ratio === 'fill';

  return (
    <div
      className={[styles.root, fill ? styles.fill : '', className ?? ''].filter(Boolean).join(' ')}
      style={fill ? {background: tint} : {background: tint, aspectRatio: ratio}}
      data-ratio={ratio}
    >
      {showImg ? (
        <img
          // Bumping the key remounts the element so a failed URL is refetched.
          // A plain src swap must NOT remount: the cached blob would flash.
          key={nonce}
          className={[styles.image, loaded ? styles.imageLoaded : ''].filter(Boolean).join(' ')}
          src={src ?? undefined}
          alt=""
          decoding="async"
          fetchPriority="low"
          data-cover={coverPath ?? ''}
          ref={(el) => {
            // Preload can finish before mount; cached imgs skip onLoad and stay at opacity 0.
            if (!el || loaded || failed) return;
            if (el.complete && el.naturalWidth > 0) {
              queueMicrotask(() => setLoaded(true));
            }
          }}
          onLoad={() => setLoaded(true)}
          onError={() => {
            // One broken source must not poison the chain: try the next
            // candidate before giving up on the glyph.
            if (escalate()) {
              setLoaded(false);
              setNonce((n) => n + 1);
              return;
            }
            setFailed(true);
          }}
        />
      ) : (
        <span className={[styles.fallback, hasJapanese(title) ? styles.fallbackJa : ''].filter(Boolean).join(' ')}>
          {title.slice(0, fallbackChars)}
        </span>
      )}
      {scrim ? <span className={styles.scrim} aria-hidden /> : null}
      {children}
    </div>
  );
}
