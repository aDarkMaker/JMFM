/** Settings → local backup export/import through Android's document picker. */
import {useState} from 'react';
import {Capacitor} from '@capacitor/core';
import {FilePicker} from '@capawesome/capacitor-file-picker';
import {t} from '@/web/i18n';
import {ListGroup} from '@/web/ui/ListGroup';
import {ListTile} from '@/web/ui/ListTile';
import {Sheet} from '@/web/ui/Sheet';
import {Button} from '@/web/ui/Button';
import {showToast} from '@/web/stores/toast';
import {useSettingsStore} from '@/web/stores/settings';
import {useLibraryStore} from '@/web/stores/library';
import {useHistoryStore} from '@/web/stores/history';
import {useSearchStore} from '@/web/stores/search';
import {readRecentSearches, restoreRecentSearches} from '@/web/library/recentSearches';
import {safWriteFile} from '@/core/fs/saf/safStorage';
import {base64ToBytes} from '@/core/util/base64';
import {createUserStorage} from '@/data/user-storage';
import {STORAGE_KEYS} from '@/data/storage-keys';
import {
  createBackupJson,
  parseBackupJson,
  pickPortableSettings,
  type BackupData,
} from '@/web/backup/backup';
import styles from '../settings.module.css';

async function currentBackup(): Promise<BackupData> {
  const settings = useSettingsStore.getState().settings;
  return {
    settings: pickPortableSettings(settings),
    favorites: useLibraryStore
      .getState()
      .items.filter((item) => item.favorite)
      .map((item) => item.albumId),
    history: Object.values(useHistoryStore.getState().chapters),
    recentSearches: await readRecentSearches(),
  };
}

function importError(error: unknown): string {
  const code = error instanceof Error ? error.message : '';
  if (code === 'backup-unsupported-version') return t('backup.unsupported');
  if (code === 'backup-checksum') return t('backup.checksum');
  if (code.startsWith('backup-')) return t('backup.invalidFormat');
  return t('backup.importFailed');
}

export function BackupSection() {
  const native = Capacitor.getPlatform() === 'android';
  const [busy, setBusy] = useState<'export' | 'import' | null>(null);
  const [pending, setPending] = useState<BackupData | null>(null);

  const exportBackup = async () => {
    if (busy) return;
    setBusy('export');
    try {
      const target = await FilePicker.pickDirectory();
      if (!target?.path) return;
      const payload = createBackupJson(await currentBackup());
      const name = `jmf-backup-${new Date().toISOString().slice(0, 10)}.json`;
      await safWriteFile(target.path, name, payload);
      showToast(t('backup.exported'), 'success');
    } catch {
      showToast(t('backup.exportFailed'), 'error');
    } finally {
      setBusy(null);
    }
  };

  const pickBackup = async () => {
    if (busy) return;
    setBusy('import');
    try {
      const result = await FilePicker.pickFiles({
        types: ['application/json'],
        limit: 1,
        readData: true,
      });
      const file = result.files[0];
      if (!file) return;
      if (!file.data || file.size > 2 * 1024 * 1024) {
        throw new Error('backup-too-large');
      }
      const raw = new TextDecoder().decode(base64ToBytes(file.data));
      setPending(parseBackupJson(raw));
    } catch (error) {
      showToast(importError(error), 'error');
    } finally {
      setBusy(null);
    }
  };

  const applyBackup = async (mode: 'merge' | 'replace') => {
    const backup = pending;
    if (!backup) return;
    try {
      if (mode === 'replace') {
        await createUserStorage().set(
          STORAGE_KEYS.backupSafety,
          createBackupJson(await currentBackup())
        );
      }
      await useSettingsStore.getState().update(backup.settings);
      useHistoryStore.getState().importEntries(backup.history, mode);
      useLibraryStore.getState().importFavorites(backup.favorites, mode);
      await restoreRecentSearches(backup.recentSearches, mode);
      await useSearchStore.getState().loadRecent();
      setPending(null);
      showToast(t('backup.restored'), 'success');
    } catch {
      showToast(t('backup.importFailed'), 'error');
    }
  };

  return (
    <>
      <ListGroup id="group-backup" index="08" title={t('settings.backup')}>
        <ListTile
          variant="plain"
          icon="download"
          title={t('backup.export')}
          subtitle={native ? t('backup.exportHint') : t('backup.nativeOnly')}
          loading={busy === 'export'}
          disabled={!native || busy != null}
          onClick={() => void exportBackup()}
        />
        <ListTile
          variant="plain"
          icon="update"
          title={t('backup.import')}
          subtitle={native ? t('backup.importHint') : t('backup.nativeOnly')}
          loading={busy === 'import'}
          disabled={!native || busy != null}
          onClick={() => void pickBackup()}
        />
      </ListGroup>
      <Sheet
        open={pending != null}
        variant="card"
        title={t('backup.previewTitle')}
        onClose={() => setPending(null)}
      >
        {pending ? (
          <div className={styles.backupBody}>
            <p>
              {t('backup.preview', {
                history: pending.history.length,
                favorites: pending.favorites.length,
                searches: pending.recentSearches.length,
              })}
            </p>
            <p className={styles.backupWarning}>{t('backup.replaceWarning')}</p>
            <div className={styles.backupActions}>
              <Button variant="secondary" onClick={() => void applyBackup('merge')}>
                {t('backup.merge')}
              </Button>
              <Button variant="ghost" onClick={() => void applyBackup('replace')}>
                {t('backup.replace')}
              </Button>
              <Button variant="ghost" onClick={() => setPending(null)}>
                {t('common.cancel')}
              </Button>
            </div>
          </div>
        ) : null}
      </Sheet>
    </>
  );
}
