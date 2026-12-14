import {describe, expect, test} from 'bun:test';
import {autoDownloadBudget} from '@/web/download/autoConcurrency';

describe('autoDownloadBudget', () => {
  test('flagship gets three albums but a bounded page fan-out', () => {
    const budget = autoDownloadBudget({cpuCount: 8, memoryGb: 8});
    expect(budget.albums).toBe(3);
    expect(budget.pageThreads).toBe(8);
  });

  test('mid-range runs two albums', () => {
    expect(autoDownloadBudget({cpuCount: 8, memoryGb: 4}).albums).toBe(2);
    expect(autoDownloadBudget({cpuCount: 6, memoryGb: 6}).albums).toBe(2);
  });

  test('low-RAM phones stay on one album with a small page pool', () => {
    const budget = autoDownloadBudget({cpuCount: 4, memoryGb: 2});
    expect(budget.albums).toBe(1);
    expect(budget.pageThreads).toBe(4);
  });

  test('data saver forces a single album', () => {
    expect(autoDownloadBudget({cpuCount: 8, memoryGb: 8, saveData: true}).albums).toBe(1);
  });

  test('missing memory reading falls back by core count', () => {
    expect(autoDownloadBudget({cpuCount: 8}).albums).toBe(2);
    expect(autoDownloadBudget({cpuCount: 4}).albums).toBe(1);
  });

  test('total in-flight stays within the memory ceiling', () => {
    for (const cores of [2, 4, 6, 8, 12]) {
      for (const ram of [1, 2, 4, 8]) {
        const {albums, pageThreads} = autoDownloadBudget({cpuCount: cores, memoryGb: ram});
        expect(albums * pageThreads).toBeLessThanOrEqual(24);
        expect(pageThreads).toBeGreaterThanOrEqual(2);
        expect(albums).toBeGreaterThanOrEqual(1);
        expect(albums).toBeLessThanOrEqual(3);
      }
    }
  });
});
