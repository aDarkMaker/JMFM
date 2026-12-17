import {t, type MessageKey} from '@/web/i18n';
import {ListGroup} from '@/web/ui/ListGroup';
import {ListTile} from '@/web/ui/ListTile';
import {Segmented} from '@/web/ui/Segmented';
import {Slider} from '@/web/ui/Slider';
import type {Settings} from '@/data/settings';
import styles from '../settings.module.css';

const THEME_OPTIONS = [
  {value: 'light', label: 'Light'},
  {value: 'dark', label: 'Dark'},
] as const;

const READER_OPTIONS = [
  {value: 'scroll', label: 'settings.readerScroll'},
  {value: 'paged', label: 'settings.readerPaged'},
] as const;

export interface GeneralSectionProps {
  settings: Settings;
  update(patch: Partial<Settings>): void;
}

export function GeneralSection({settings, update}: GeneralSectionProps) {
  return (
    <ListGroup id="group-display" index="01" title={t('settings.display')}>
      <ListTile
        variant="plain"
        icon={settings.theme === 'dark' ? 'dark-mode' : 'light-mode'}
        title={t('settings.theme')}
        trailing={
          <Segmented
            className={styles.segmented}
            size="sm"
            options={THEME_OPTIONS.map((o) => ({...o}))}
            value={settings.theme}
            onChange={(theme) => update({theme})}
            ariaLabel={t('settings.theme')}
          />
        }
      />
      <ListTile
        variant="plain"
        icon="info"
        title={t('settings.textScale')}
        trailing={
          <Segmented
            className={styles.segmented}
            size="sm"
            options={[
              {value: 'normal', label: t('settings.textNormal')},
              {value: 'large', label: t('settings.textLarge')},
              {value: 'xlarge', label: t('settings.textXLarge')},
            ]}
            value={settings.textScale}
            onChange={(textScale) => update({textScale})}
            ariaLabel={t('settings.textScale')}
          />
        }
      />
      <ListTile
        variant="plain"
        icon="swipe-vertical"
        title={t('settings.readerMode')}
        trailing={
          <Segmented
            className={styles.segmented}
            size="sm"
            options={READER_OPTIONS.map((o) => ({
              value: o.value,
              label: t(o.label as MessageKey),
            }))}
            value={settings.readerMode}
            onChange={(readerMode) => update({readerMode})}
            ariaLabel={t('settings.readerMode')}
          />
        }
      />
      <ListTile
        variant="plain"
        icon="sort"
        title={t('reader.direction')}
        trailing={
          <Segmented
            className={styles.segmented}
            size="sm"
            options={[
              {value: 'ltr', label: t('reader.directionLtr')},
              {value: 'rtl', label: t('reader.directionRtl')},
            ]}
            value={settings.readerDirection}
            onChange={(readerDirection) => update({readerDirection})}
            ariaLabel={t('reader.direction')}
          />
        }
      />
      <ListTile
        variant="plain"
        icon="info"
        title={t('reader.tapZones')}
        subtitle={t('reader.tapZonesHint')}
        toggleValue={settings.readerTapZones}
        onToggleChange={(readerTapZones) => update({readerTapZones})}
      />
      <ListTile
        variant="plain"
        icon="visibility"
        title={t('reader.brightness')}
        trailing={
          <div className={styles.brightnessControl}>
            <Slider
              value={settings.readerBrightness}
              min={0.35}
              max={1}
              step={0.05}
              ariaLabel={t('reader.brightness')}
              onChange={(readerBrightness) => update({readerBrightness})}
            />
            <span>{Math.round(settings.readerBrightness * 100)}%</span>
          </div>
        }
      />
      <ListTile
        variant="plain"
        icon="visibility"
        title={t('reader.keepAwake')}
        toggleValue={settings.readerKeepAwake}
        onToggleChange={(readerKeepAwake) => update({readerKeepAwake})}
      />
    </ListGroup>
  );
}
