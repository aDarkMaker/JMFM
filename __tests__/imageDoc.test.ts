import {beforeEach, describe, expect, mock, test} from 'bun:test';
import {mockCapacitorCore, mockCapacitorFilesystem} from './helpers/capacitor';

let native = true;
let readdirError: Error | null = null;
let files: string[] = [];

mock.module('@/web/stores/settings', () => ({
  useSettingsStore: {
    getState: () => ({settings: {downloadPath: 'JMFDownloads'}}),
  },
}));

mockCapacitorCore({
  Capacitor: {
    isNativePlatform: () => native,
    convertFileSrc: (uri: string) => `https://localhost/_capacitor_content_/${uri}`,
  },
});

mock.module('@/core/fs/saf/safStorage', () => ({
  safListDirectory: async () => [],
  safGetEntryUri: async (_treeUri: string, rel: string) => `content://tree/${rel}`,
}));

mockCapacitorFilesystem({
  Filesystem: {
    readdir: async () => {
      if (readdirError) throw readdirError;
      return {files: files.map((name) => ({name, type: 'file'}))} as never;
    },
    getUri: async ({path}: {path: string}) => ({uri: `file:///docs/${path}`}),
  },
});

const {clearImageDocCache, loadImageDocMeta, MissingPagesError} = await import(
  '@/web/reader/image-doc'
);
const {zhCN} = await import('@/web/i18n/zh-CN');

beforeEach(() => {
  clearImageDocCache();
  native = true;
  readdirError = null;
  files = [];
});

describe('loadImageDocMeta failures', () => {
  test('never leaks the raw Filesystem error on native', async () => {
    readdirError = new Error('Folder does not exist.');

    const err = await loadImageDocMeta('JMFDownloads/Gone/pages').catch((e) => e);

    expect(err).toBeInstanceOf(MissingPagesError);
    expect(err.retryable).toBe(true);
    expect(err.message).toBe(zhCN['reader.missingPages']);
    expect(err.message).not.toContain('does not exist');
  });

  test('reports the web preview limitation as non-retryable', async () => {
    native = false;
    readdirError = new Error('Folder does not exist.');

    const err = await loadImageDocMeta('JMFDownloads/Gone/pages').catch((e) => e);

    expect(err).toBeInstanceOf(MissingPagesError);
    expect(err.retryable).toBe(false);
    expect(err.message).toBe(zhCN['reader.webPreview']);
  });

  test('treats an empty pages dir as missing instead of a 0-page reader', async () => {
    const err = await loadImageDocMeta('JMFDownloads/Empty/pages').catch((e) => e);

    expect(err).toBeInstanceOf(MissingPagesError);
    expect(err.message).toBe(zhCN['reader.missingPages']);
  });

  test('retry re-probes after the folder is restored', async () => {
    readdirError = new Error('Folder does not exist.');
    await expect(loadImageDocMeta('JMFDownloads/Restored/pages')).rejects.toThrow();

    readdirError = null;
    files = ['0001.jpg', '0002.jpg'];
    const meta = await loadImageDocMeta('JMFDownloads/Restored/pages');

    expect(meta.pageCount).toBe(2);
    expect(meta.files).toEqual(['0001.jpg', '0002.jpg']);
  });
});
