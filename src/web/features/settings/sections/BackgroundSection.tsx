/** Settings → background: foreground-service toggle and battery exemption. */
import {t} from '@/web/i18n';
import {useCallback, useEffect, useState} from 'react';
import {Capacitor} from '@capacitor/core';
import {ListGroup} from '@/web/ui/ListGroup';
import {ListTile} from '@/web/ui/ListTile';
import {Badge} from '@/web/ui/Badge';
import {
  isIgnoringBatteryOptimizations,
  requestIgnoreBatteryOptimizations,
} from '@/web/download/keepAlive';
import {showToast} from '@/web/ui/Toast';
import type {Settings} from '@/data/settings';

export interface BackgroundSectionProps {
  settings: Settings;
  update(patch: Partial<Settings>): void;
}

export function BackgroundSection({settings, update}: BackgroundSectionProps) {
  const native = Capacitor.getPlatform() === 'android';
  const [exempt, setExempt] = useState(true);

  const refresh = useCallback(() => {
    void isIgnoringBatteryOptimizations().then(setExempt);
  }, []);

  useEffect(() => {
    if (!native) return;
    refresh();
    // The exemption is granted in system settings, so re-check on return.
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [native, refresh]);

  const request = async () => {
    await requestIgnoreBatteryOptimizations();
    showToast(t('settings.batteryExemptAction'), 'info');
  };

  return (
    <ListGroup
      id="group-background"
      index="04"
      title={t('settings.background')}
      hint={native ? t('settings.backgroundDownloadHint') : undefined}
    >
      <ListTile
        variant="plain"
        icon="download-done"
        title={t('settings.backgroundDownload')}
        subtitle={t('settings.backgroundDownloadHint')}
        toggleValue={settings.backgroundDownload}
        disabled={!native}
        onToggleChange={(v) => void update({backgroundDownload: v})}
      />
      {native ? (
        <ListTile
          variant="plain"
          icon="warning"
          title={t('settings.batteryExempt')}
          subtitle={exempt ? t('settings.batteryExemptOn') : t('settings.batteryExemptOff')}
          trailing={
            exempt ? (
              <Badge tone="success">{t('settings.batteryExemptOn')}</Badge>
            ) : (
              <Badge tone="danger">{t('settings.batteryExemptAction')}</Badge>
            )
          }
          onClick={exempt ? undefined : () => void request()}
        />
      ) : null}
    </ListGroup>
  );
}
