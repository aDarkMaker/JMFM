/** Download preflight rules and storage-full error detection. */
import {describe, expect, it} from 'bun:test';
import {
  evaluateDownloadPreflight,
  isStorageFullError,
} from '@/core/download/preflight';

describe('download preflight', () => {
  it('blocks unwritable destinations and low storage independently', () => {
    expect(evaluateDownloadPreflight({writable: false, freeBytes: 1024})).toEqual([
      'not-writable',
      'low-storage',
    ]);
    expect(evaluateDownloadPreflight({writable: true, freeBytes: 1024 * 1024 * 1024})).toEqual([]);
    expect(evaluateDownloadPreflight({writable: true, freeBytes: null})).toEqual([]);
  });

  it('recognizes storage exhaustion across native and web error shapes', () => {
    expect(isStorageFullError(new Error('write failed: ENOSPC (No space left on device)'))).toBe(true);
    expect(isStorageFullError({code: 'ENOSPC', message: 'write failed'})).toBe(true);
    expect(isStorageFullError(new Error('network timeout'))).toBe(false);
  });
});
