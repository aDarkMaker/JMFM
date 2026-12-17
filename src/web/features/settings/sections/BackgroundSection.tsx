/** Settings → background: foreground-service toggle for downloads. */
import {t} from '@/web/i18n';
import {Capacitor} from '@capacitor/core';
import {ListGroup} from '@/web/ui/ListGroup';
import {ListTile} from '@/web/ui/ListTile';
import type {Settings} from '@/data/settings';
import {ensureNotificationPermission} from '@/web/download/nativeDownload';
import {showToast} from '@/web/stores/toast';

export interface BackgroundSectionProps {
  settings: Settings;
  update(patch: Partial<Settings>): void;
}

export function BackgroundSection({settings, update}: BackgroundSectionProps) {
  const native = Capacitor.getPlatform() === 'android';

  return (
    <ListGroup id="group-background" index="04" title={t('settings.background')}>
      <ListTile
        variant="plain"
        icon="download-done"
        title={t('settings.backgroundDownload')}
        subtitle={t('settings.backgroundDownloadHint')}
        toggleValue={settings.backgroundDownload}
        disabled={!native}
        onToggleChange={(v) => void update({backgroundDownload: v})}
      />
      <ListTile
        variant="plain"
        icon="info"
        title={t('settings.notifyComplete')}
        subtitle={t('settings.notifyCompleteHint')}
        toggleValue={settings.notifyOnComplete}
        disabled={!native}
        onToggleChange={(v) => {
          void (async () => {
            await update({notifyOnComplete: v});
            if (v && !(await ensureNotificationPermission())) {
              showToast(t('download.notificationDenied'), 'info');
            }
          })();
        }}
      />
      <ListTile
        variant="plain"
        icon="sync"
        title={t('settings.resumeQueueOnLaunch')}
        subtitle={t('settings.resumeQueueOnLaunchHint')}
        toggleValue={settings.resumeQueueOnLaunch}
        onToggleChange={(v) => void update({resumeQueueOnLaunch: v})}
      />
    </ListGroup>
  );
}
