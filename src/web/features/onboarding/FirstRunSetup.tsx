/** First-run checklist: local-only explanation, destination, and notification access. */
import {useState} from 'react';
import {FilePicker} from '@capawesome/capacitor-file-picker';
import {t} from '@/web/i18n';
import {Sheet} from '@/web/ui/Sheet';
import {ListTile} from '@/web/ui/ListTile';
import {Button} from '@/web/ui/Button';
import {showToast} from '@/web/stores/toast';
import {useSettingsStore} from '@/web/stores/settings';
import {useLibraryStore} from '@/web/stores/library';
import {persistDownloadTreeUri} from '@/core/fs/saf/safStorage';
import {parsePickedDirectory} from '@/web/library/resolveLibraryPaths';
import {ensureNotificationPermission} from '@/web/download/nativeDownload';
import styles from './firstRunSetup.module.css';

export function FirstRunSetup({open, onDone}: {open: boolean; onDone: () => void}) {
  const path = useSettingsStore((s) => s.settings.downloadPath);
  const update = useSettingsStore((s) => s.update);
  const [picking, setPicking] = useState(false);
  const [notifying, setNotifying] = useState(false);

  const pickDirectory = async () => {
    if (picking) return;
    setPicking(true);
    try {
      const result = await FilePicker.pickDirectory();
      if (!result?.path) return;
      await persistDownloadTreeUri(result.path);
      await update({
        downloadPath: parsePickedDirectory(result.path),
        downloadTreeUri: result.path,
      });
      await useLibraryStore.getState().load({force: true});
      showToast(t('settings.pickOk'), 'success');
    } catch {
      showToast(t('settings.pickFailed'), 'error');
    } finally {
      setPicking(false);
    }
  };

  const allowNotifications = async () => {
    if (notifying) return;
    setNotifying(true);
    const granted = await ensureNotificationPermission();
    setNotifying(false);
    showToast(
      granted ? t('setup.notificationsOn') : t('download.notificationDenied'),
      granted ? 'success' : 'info'
    );
  };

  return (
    <Sheet open={open} variant="card" title={t('setup.title')} onClose={onDone}>
      <div className={styles.body}>
        <p>{t('setup.intro')}</p>
        <ListTile
          variant="plain"
          icon="folder"
          title={t('setup.directory')}
          subtitle={t('setup.directoryHint', {path})}
          loading={picking}
          onClick={() => void pickDirectory()}
        />
        <ListTile
          variant="plain"
          icon="info"
          title={t('setup.notifications')}
          subtitle={t('setup.notificationsHint')}
          loading={notifying}
          onClick={() => void allowNotifications()}
        />
        <Button onClick={onDone}>{t('setup.start')}</Button>
      </div>
    </Sheet>
  );
}
