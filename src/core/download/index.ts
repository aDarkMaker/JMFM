import type {
  PagesContext} from './pages';
import {
  CanceledError,
  downloadPages,
  isCanceledError,
} from './pages';
import type {DownloadController, DownloadedChapter} from './types';
import {sanitizeTitle} from '@/core/util/filename';

export type {DownloadRuntime, FileSystem, DecodedImage} from './types';
export type {ContentSource, DownloadController} from './types';
export type {DownloadedChapter} from './types';

export type DownloadEvent =
  | {type: 'album-parsed'; title: string; chapters: number; author: string; tags: string[]}
  | {type: 'chapter'; index: number; total: number; images: number}
  | {type: 'chapter-complete'; chapter: DownloadedChapter}
  | {type: 'image'; downloaded: number; total: number; albumDone: number; albumTotal: number}
  | {type: 'done'; albumDir: string}
  | {type: 'canceled'}
  | {type: 'error'; message: string};

export interface DownloadDeps extends PagesContext {
  downloadPath: string;
}

export {isCanceledError};

export class DownloadService {
  private deps: DownloadDeps;

  constructor(deps: DownloadDeps) {
    this.deps = deps;
  }

  async downloadAlbum(
    albumId: number,
    onEvent: (e: DownloadEvent) => void,
    opts?: {controller?: DownloadController}
  ): Promise<string> {
    const {runtime, source} = this.deps;
    const controller = opts?.controller;
    let albumDir = '';
    let pagesDir = '';
    let albumExisted = false;
    let pagesStarted = false;

    try {
      // getAlbum only — chapter photos are fetched in the loop below with cancel checks.
      // collectAlbumPages prefetched every photo with no abort points, so 暂停 during
      // 正在解析章节... could not stop until the whole album finished parsing.
      this.checkCanceled(controller);
      const album = await source.getAlbum(albumId);
      this.checkCanceled(controller);
      onEvent({
        type: 'album-parsed',
        title: album.name,
        chapters: album.episodes.length,
        author: album.author,
        tags: album.tags,
      });

      const safeName = sanitizeTitle(album.name);
      albumDir = `${this.deps.downloadPath}/${safeName}`;
      pagesDir = `${albumDir}/pages`;
      albumExisted = await runtime.fs.exists(albumDir);

      await runtime.fs.mkdir(albumDir);
      await runtime.fs.mkdir(pagesDir);
      await runtime.fs.writeFile(`${albumDir}/.nomedia`, new Uint8Array([0x0a]));

      const totalChapters = album.episodes.length;
      let albumDone = 0;
      let albumTotal = 0;

      for (let i = 0; i < totalChapters; i++) {
        this.checkCanceled(controller);
        const ep = album.episodes[i];
        const photo = await source.getPhoto(ep.photoId);
        this.checkCanceled(controller);
        if (!photo.scrambleId && album.scrambleId) {
          photo.scrambleId = album.scrambleId;
        }
        const imageItems = source.buildImageItems(photo);
        albumTotal += imageItems.length;
        onEvent({type: 'chapter', index: i + 1, total: totalChapters, images: imageItems.length});
        pagesStarted = true;
        const pageStart = albumDone + 1;
        const done = await downloadPages(
          this.deps,
          imageItems,
          pagesDir,
          albumDone,
          controller,
          (p) =>
            onEvent({
              type: 'image',
              downloaded: p.done,
              total: imageItems.length,
              albumDone: albumDone + p.done,
              albumTotal,
            })
        );
        onEvent({
          type: 'chapter-complete',
          chapter: {
            photoId: ep.photoId,
            sort: ep.sort,
            name: ep.name,
            pageStart,
            pageCount: done,
          },
        });
        albumDone += done;
      }

      this.checkCanceled(controller);
      // A run that resolved zero pages is a failure, not a finished download:
      // reporting success here is what let albums end up with a cover and no pages.
      if (albumTotal === 0 || albumDone === 0) {
        throw new Error(
          `no pages resolved for album ${albumId} (${totalChapters} chapters)`
        );
      }
      onEvent({type: 'done', albumDir});
      return albumDir;
    } catch (e) {
      if (!isCanceledError(e) && !albumExisted && !pagesStarted) {
        await runtime.fs.unlink(pagesDir).catch(() => undefined);
        await runtime.fs.unlink(albumDir).catch(() => undefined);
      }
      if (isCanceledError(e)) {
        onEvent({type: 'canceled'});
      } else {
        onEvent({
          type: 'error',
          message: e instanceof Error ? e.message : String(e),
        });
      }
      throw e;
    }
  }

  private checkCanceled(controller?: DownloadController): void {
    if (controller?.paused) {
      throw new CanceledError();
    }
  }
}
