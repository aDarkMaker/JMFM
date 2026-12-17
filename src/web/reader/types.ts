/** Reader domain types shared by the image reader, toolbar and history. */

export interface OnlineReaderSource {
  albumId: number;
  photoId: number;
  scrambleId?: number;
}

export interface ReaderTarget {
  filePath: string;
  title: string;
  pageCount?: number;
  /** 1-based start page in the album-wide local pages directory. */
  pageStart?: number;
  pagesDir?: string;
  /** Stream pages from the API (decoded in-memory); preferred when no local copy. */
  online?: OnlineReaderSource;
  /** Album this read belongs to, used for resume/history. */
  albumId?: number;
  /** Chapter (photo) id for multi-episode albums. */
  photoId?: number;
  chapterSort?: number;
  startPage?: number;
}

export type TouchState =
  | {type: 'pan'; x: number; y: number}
  | {type: 'pinch'; dist: number; scale: number; focalY: number; baseScrollTop: number}
  | null;

export const SCALE_MIN = 0.3;
export const SCALE_MAX = 4;

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}
