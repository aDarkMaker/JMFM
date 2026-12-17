/** Chapter-scoped history keeps the latest chapter as the album summary. */
import {describe, expect, it} from 'bun:test';
import {
  deriveAlbumLatest,
  historyKey,
  parseHistoryEntries,
  type HistoryEntry,
} from '@/web/stores/history';

function entry(albumId: number, photoId: number | undefined, page: number, updatedAt: number): HistoryEntry {
  return {albumId, title: `a-${albumId}`, photoId, page, total: 10, updatedAt};
}

describe('chapter history', () => {
  it('separates chapters while exposing the newest chapter per album', () => {
    const chapters = {
      [historyKey(1, 10)]: entry(1, 10, 3, 100),
      [historyKey(1, 20)]: entry(1, 20, 7, 200),
      [historyKey(2, 30)]: entry(2, 30, 1, 150),
    };
    const latest = deriveAlbumLatest(chapters);
    expect(latest['1'].page).toBe(7);
    expect(latest['1'].photoId).toBe(20);
    expect(latest['2'].page).toBe(1);
  });

  it('migrates album-only entries without inventing a chapter', () => {
    const parsed = parseHistoryEntries([entry(1, undefined, 4, 10), entry(2, 9, 2, 20)]);
    expect(parsed['1'].photoId).toBeUndefined();
    expect(parsed['2:9'].page).toBe(2);
    expect(deriveAlbumLatest(parsed)['2'].page).toBe(2);
  });
});
