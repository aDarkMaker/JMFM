/** Settings → storage: explicit usage scan and download removal that keeps history. */
import {useState} from 'react';
import {t} from '@/web/i18n';
import {ListGroup} from '@/web/ui/ListGroup';
import {ListTile} from '@/web/ui/ListTile';
import {IconButton} from '@/web/ui/IconButton';
import {ConfirmDialog} from '@/web/ui/ConfirmDialog';
import {showToast} from '@/web/stores/toast';
import {useLibraryStore, type LibraryItem} from '@/web/stores/library';
import {useDownloadStore} from '@/web/stores/download';
import {useSettingsStore} from '@/web/stores/settings';
import {createDownloadRuntime} from '@/web/download/createDownloadRuntime';
import {getFreeBytes} from '@/web/download/nativeDownload';
import {formatBytes, scanStorage, type StorageSummary} from '@/web/library/storageScan';
import {Icon} from '@/web/shared/Icon';
import styles from '../settings.module.css';

export function StorageSection() {
  const items = useLibraryStore((s) => s.items);
  const tasks = useDownloadStore((s) => s.tasks);
  const settings = useSettingsStore((s) => s.settings);
  const [scanning, setScanning] = useState(false);
  const [summary, setSummary] = useState<StorageSummary | null>(null);
  const [freeBytes, setFreeBytes] = useState<number | null>(null);
  const [pendingDelete, setPendingDelete] = useState<LibraryItem | null>(null);

  const scan = async () => {
    if (scanning) return;
    setScanning(true);
    try {
      const [next, free] = await Promise.all([
        scanStorage(items, settings),
        getFreeBytes(),
      ]);
      setSummary(next);
      setFreeBytes(free);
    } catch {
      showToast(t('storage.scanFailed'), 'error');
    } finally {
      setScanning(false);
    }
  };

  const confirmDelete = async () => {
    const item = pendingDelete;
    setPendingDelete(null);
    if (!item) return;
    try {
      const runtime = createDownloadRuntime(settings);
      await runtime.fs.unlink(item.filePath).catch(() => undefined);
      useLibraryStore.getState().remove(item.albumId);
      setSummary((current) => {
        if (!current) return current;
        const removed = current.albums.find((album) => album.albumId === item.albumId);
        if (!removed) return current;
        return {
          ...current,
          totalBytes: Math.max(0, current.totalBytes - removed.bytes),
          albums: current.albums.filter((album) => album.albumId !== item.albumId),
        };
      });
      showToast(t('storage.deleted', {title: item.title}), 'info');
    } catch {
      showToast(t('storage.deleteFailed'), 'error');
    }
  };

  return (
    <>
      <ListGroup id="group-storage" index="07" title={t('settings.storage')}>
        <ListTile
          variant="plain"
          icon="folder"
          title={t('storage.scan')}
          subtitle={scanning ? t('storage.scanning') : t('storage.scanHint')}
          loading={scanning}
          onClick={() => void scan()}
        />
        {summary ? (
          <>
            <div className={styles.storageStats}>
              <span>{t('storage.total')}</span>
              <strong>{formatBytes(summary.totalBytes)}</strong>
              <span>{t('storage.free')}</span>
              <strong>{freeBytes == null ? t('storage.unknown') : formatBytes(freeBytes)}</strong>
              <span>{t('storage.temp')}</span>
              <strong>
                {formatBytes(summary.tempBytes)} · {summary.tempFiles}
              </strong>
              <span>{t('storage.orphans')}</span>
              <strong>
                {formatBytes(summary.orphanBytes)} · {summary.orphanDirs}
              </strong>
            </div>
            <span className={styles.storageTop}>{t('storage.top')}</span>
            {summary.albums.length === 0 ? (
              <span className={styles.storageEmpty}>{t('storage.empty')}</span>
            ) : (
              summary.albums.slice(0, 6).map((album) => {
                const item = items.find((candidate) => candidate.albumId === album.albumId);
                const active = tasks.some(
                  (task) =>
                    task.albumId === album.albumId &&
                    (task.status === 'running' || task.status === 'pending')
                );
                return (
                  <ListTile
                    key={album.albumId}
                    variant="plain"
                    title={album.title}
                    subtitle={`${formatBytes(album.bytes)} · ${t('common.pages', {count: album.pages})}`}
                    trailing={
                      <IconButton
                        label={t('storage.deleteTitle')}
                        disabled={!item || active}
                        onClick={() => item && setPendingDelete(item)}
                      >
                        <Icon name="delete" size={18} />
                      </IconButton>
                    }
                  />
                );
              })
            )}
          </>
        ) : null}
      </ListGroup>
      <ConfirmDialog
        open={pendingDelete != null}
        title={t('storage.deleteTitle')}
        message={
          pendingDelete
            ? t('storage.deleteMessage', {title: pendingDelete.title})
            : ''
        }
        confirmLabel={t('common.delete')}
        danger
        onConfirm={() => void confirmDelete()}
        onCancel={() => setPendingDelete(null)}
      />
    </>
  );
}
