/** Backup checksum, version, and normalization behavior. */
import {describe, expect, it} from 'bun:test';
import {
  BACKUP_VERSION,
  createBackupJson,
  parseBackupJson,
  type BackupData,
} from '@/web/backup/backup';

const data: BackupData = {
  settings: {theme: 'dark', readerMode: 'paged'},
  favorites: [1, 2, 2],
  history: [
    {albumId: 1, photoId: 9, title: 'a', page: 3, total: 10, updatedAt: 100},
  ],
  recentSearches: ['one'],
};

describe('backup file', () => {
  it('round-trips portable state and deduplicates favorites', () => {
    const parsed = parseBackupJson(createBackupJson(data));
    expect(parsed.settings).toEqual({theme: 'dark', readerMode: 'paged'});
    expect(parsed.favorites).toEqual([1, 2]);
    expect(parsed.history[0].photoId).toBe(9);
  });

  it('rejects tampered content and future versions', () => {
    const envelope = JSON.parse(createBackupJson(data));
    envelope.data.history[0].page = 99;
    expect(() => parseBackupJson(JSON.stringify(envelope))).toThrow('backup-checksum');

    const future = JSON.parse(createBackupJson(data));
    future.version = BACKUP_VERSION + 1;
    expect(() => parseBackupJson(JSON.stringify(future))).toThrow(
      'backup-unsupported-version'
    );
  });
});
