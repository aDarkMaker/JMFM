/**
 * Content-filter editor: composer picks the active list; the panel only shows
 * that list. Clear is scoped to the active list; add rejects any cross-list hit.
 */
import {t} from '@/web/i18n';
import {useMemo, useState} from 'react';
import type {KeyboardEvent} from 'react';
import type {FilterMode} from '@/web/library/filterTags';
import {validateTagInput} from '@/web/library/filterTags';
import {Input} from '@/web/ui/Input';
import {IconButton} from '@/web/ui/IconButton';
import {Chip} from '@/web/ui/Chip';
import {EmptyState} from '@/web/ui/EmptyState';
import {ConfirmDialog} from '@/web/ui/ConfirmDialog';
import {Icon} from '@/web/shared/Icon';
import styles from './tagFilter.module.css';

export interface FilterEntry {
  tag: string;
  mode: FilterMode;
}

export interface TagFilterProps {
  entries: FilterEntry[];
  composerMode: FilterMode;
  suggestions: string[];
  onComposerModeChange(mode: FilterMode): void;
  onAdd(tag: string): void;
  onRemove(tag: string, mode: FilterMode): void;
  onClear(mode: FilterMode): void;
}

export function TagFilter({
  entries,
  composerMode,
  suggestions,
  onComposerModeChange,
  onAdd,
  onRemove,
  onClear,
}: TagFilterProps) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const modeLabel = (mode: FilterMode) =>
    mode === 'blacklist' ? t('filter.modeBlack') : t('filter.modeWhite');

  const visibleEntries = useMemo(
    () => entries.filter((entry) => entry.mode === composerMode),
    [entries, composerMode]
  );

  // Both lists share one namespace: a tag may live in only one of them.
  const allTags = useMemo(() => entries.map((entry) => entry.tag), [entries]);

  const commit = (raw: string) => {
    const result = validateTagInput(raw, allTags);
    if (!result.ok) {
      setError(
        result.reason === 'empty'
          ? t('filter.errEmpty')
          : result.reason === 'duplicate'
            ? t('filter.errDuplicate', {tag: raw.trim()})
            : t('filter.errBlocked')
      );
      return;
    }
    setError(null);
    setValue('');
    onAdd(result.tag);
  };

  const onComposerKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') commit(value);
  };

  const changeComposerMode = (mode: FilterMode) => {
    setError(null);
    onComposerModeChange(mode);
  };

  const nextMode: FilterMode = composerMode === 'blacklist' ? 'whitelist' : 'blacklist';

  return (
    <div className={styles.panel}>
      <div className={styles.composer}>
        <button
          type="button"
          className={[styles.target, styles[composerMode]].join(' ')}
          aria-label={t('filter.targetHint', {mode: modeLabel(nextMode)})}
          onClick={() => changeComposerMode(nextMode)}
        >
          {modeLabel(composerMode)}
        </button>
        <Input
          className={styles.field}
          value={value}
          aria-label={t('filter.addLabel', {mode: modeLabel(composerMode)})}
          invalid={error != null}
          onChange={(next) => {
            setValue(next);
            if (error) setError(null);
          }}
          onKeyDown={onComposerKeyDown}
        />
        <IconButton
          className={styles.add}
          label={t('filter.addLabel', {mode: modeLabel(composerMode)})}
          variant="accent"
          size="md"
          onClick={() => commit(value)}
        >
          <Icon name="add" size={18} />
        </IconButton>
        <IconButton
          className={styles.clear}
          label={t('filter.clearAll')}
          variant="plain"
          size="md"
          disabled={visibleEntries.length === 0}
          onClick={() => setConfirmClear(true)}
        >
          <Icon name="delete" size={20} />
        </IconButton>
      </div>
      {error != null ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}

      <div className={styles.body}>
        {visibleEntries.length === 0 ? (
          <EmptyState
            fill
            icon="bookmark"
            title={t('filter.emptyTitle')}
            hint={t('filter.emptyHint')}
          />
        ) : (
          <div className={styles.list}>
            {visibleEntries.map((entry) => (
              <div key={`${entry.mode}:${entry.tag}`} className={styles.row}>
                <span className={[styles.dot, styles[entry.mode]].join(' ')} aria-hidden />
                <span className={styles.tag}>{entry.tag}</span>
                <IconButton
                  className={styles.rowAction}
                  label={t('filter.removeTag', {tag: entry.tag})}
                  variant="plain"
                  size="md"
                  onClick={() => onRemove(entry.tag, entry.mode)}
                >
                  <Icon name="close" size={18} />
                </IconButton>
              </div>
            ))}
          </div>
        )}
      </div>

      {suggestions.length > 0 ? (
        <div className={styles.suggest}>
          {suggestions.map((tag) => (
            <Chip
              key={tag}
              size="sm"
              className={styles.suggestChip}
              title={tag}
              onClick={() => commit(tag)}
            >
              <Icon name="add" size={12} />
              <span className={styles.suggestLabel}>{tag}</span>
            </Chip>
          ))}
        </div>
      ) : null}

      <ConfirmDialog
        open={confirmClear}
        title={t('filter.clearTitle', {mode: modeLabel(composerMode)})}
        message={t('filter.clearMessage', {mode: modeLabel(composerMode)})}
        confirmLabel={t('common.clear')}
        danger
        onConfirm={() => {
          setConfirmClear(false);
          onClear(composerMode);
        }}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
}
