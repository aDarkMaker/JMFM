/** Settings → background: foreground-service toggle for downloads. */
import {t} from '@/web/i18n';
import {Capacitor} from '@capacitor/core';
import {ListGroup} from '@/web/ui/ListGroup';
import {ListTile} from '@/web/ui/ListTile';
import type {Settings} from '@/data/settings';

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
    </ListGroup>
  );
}
