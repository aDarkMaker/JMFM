import {useCallback, useEffect, useMemo, useRef, useState, type FormEvent} from 'react';
import type {Task, TaskStatus} from '@/web/stores/download';
import {useDownloadStore} from '@/web/stores/download';
import {ProgressBar} from '@/web/ui/ProgressBar';
import {EmptyState} from '@/web/ui/EmptyState';
import {SectionHeader} from '@/web/ui/SectionHeader';
import {Badge} from '@/web/ui/Badge';
import type {BadgeTone} from '@/web/ui/Badge';
import {Button} from '@/web/ui/Button';
import {IconButton} from '@/web/ui/IconButton';
import {Input} from '@/web/ui/Input';
import {Poster} from '@/web/shared/Poster';
import {t, type MessageKey} from '@/web/i18n';
import {Icon} from '@/web/shared/Icon';
import {showToast} from '@/web/ui/Toast';
import {Sheet} from '@/web/ui/Sheet';
import {ContentSwap} from '@/web/shared/ContentSwap';
import {useDownloadTask} from '@/web/hooks/useDownloadTask';
import {useLibraryStore} from '@/web/stores/library';
import {useAlbumDetailStore} from '@/web/stores/albumDetail';
import {coverUrlOf} from '@/core/api';
import {LOCAL_ID_OFFSET} from '@/web/library/discoverLibrary';
import {hasJapanese} from '@/web/hooks/useJapaneseFont';
import styles from './tasks.module.css';

const AUTO_REMOVE_MS = 3000;
const STACK_GAP_PX = 12;
/** Progress samples older than this cannot produce a meaningful rate. */
const RATE_WINDOW_MS = 4000;

const BADGE_KEY: Record<TaskStatus, MessageKey> = {
  pending: 'tasks.statusPending',
  running: 'tasks.statusRunning',
  paused: 'tasks.statusPaused',
  done: 'tasks.statusDone',
  error: 'tasks.statusError',
};

const BADGE_TONE: Record<TaskStatus, BadgeTone> = {
  pending: 'neutral',
  running: 'accent',
  paused: 'neutral',
  done: 'success',
  error: 'danger',
};

interface Rate {
  pagesPerSec: number;
  etaSeconds: number | null;
}

/** Exponential moving average over per-task progress samples. */
function useTaskRate(tasks: Task[]): Record<string, Rate> {
  const samples = useRef(new Map<string, {done: number; at: number; rate: number}>());
  const [, force] = useState(0);
  const runningKey = tasks
    .filter((t) => t.status === 'running')
    .map((t) => `${t.id}:${t.done}`)
    .join('|');

  useEffect(() => {
    const now = Date.now();
    const live = new Set<string>();
    for (const task of tasks) {
      if (task.status !== 'running') continue;
      live.add(task.id);
      const prev = samples.current.get(task.id);
      if (!prev) {
        samples.current.set(task.id, {done: task.done, at: now, rate: 0});
        continue;
      }
      const dt = (now - prev.at) / 1000;
      const pages = task.done - prev.done;
      if (dt <= 0 || pages < 0) continue;
      const instant = pages / dt;
      // 0.35 keeps the readout responsive without flickering on every page.
      const rate = prev.rate === 0 ? instant : prev.rate * 0.65 + instant * 0.35;
      samples.current.set(task.id, {done: task.done, at: now, rate});
    }
    for (const id of [...samples.current.keys()]) {
      if (!live.has(id)) samples.current.delete(id);
    }
    force((n) => n + 1);
  }, [runningKey, tasks]);

  return useMemo(() => {
    const out: Record<string, Rate> = {};
    const now = Date.now();
    for (const task of tasks) {
      const sample = samples.current.get(task.id);
      if (!sample || task.status !== 'running') continue;
      const stale = now - sample.at > RATE_WINDOW_MS;
      const pagesPerSec = stale ? 0 : sample.rate;
      const remaining = Math.max(0, task.total - task.done);
      out[task.id] = {
        pagesPerSec,
        etaSeconds: pagesPerSec > 0.01 ? Math.round(remaining / pagesPerSec) : null,
      };
    }
    return out;
  }, [tasks]);
}

function parseIds(input: string): number[] {
  return input
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter((s) => /^\d+$/.test(s))
    .map(Number);
}

function etaLabel(seconds: number | null): string {
  if (seconds == null) return '';
  if (seconds < 60) return t('tasks.etaSeconds', {n: seconds});
  return t('tasks.etaMinutes', {n: Math.round(seconds / 60)});
}

export function TasksScreen() {
  const tasks = useDownloadStore((s) => s.tasks);
  const backgroundError = useDownloadStore((s) => s.backgroundError);
  const libraryItems = useLibraryStore((s) => s.items);
  const detailCache = useAlbumDetailStore((s) => s.cache);
  const {startDownload, cancel, removeTask, enqueueAlbum, resumeAllTasks, pauseAllTasks} =
    useDownloadTask();
  const [input, setInput] = useState('');
  const [shaking, setShaking] = useState(false);
  // One sheet for menu + detail: mode swap keeps the overlay mounted.
  const [panel, setPanel] = useState<{task: Task; mode: 'menu' | 'detail'} | null>(null);
  const [panelSwapKey, setPanelSwapKey] = useState(0);
  const [doneExpanded, setDoneExpanded] = useState(false);
  const shakeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLDivElement>(null);
  const tileRefs = useRef(new Map<string, HTMLDivElement>());
  const leavingRef = useRef(new Set<string>());
  const autoRemoveTimersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const scheduledRemoveRef = useRef(new Set<string>());
  const notifiedDoneRef = useRef(new Set<string>());
  const ids = parseIds(input);
  const isValid = ids.length > 0;
  const hasRunning = tasks.some((t) => t.status === 'running');
  const hasPaused = tasks.some((t) => t.status === 'paused' || t.status === 'error');
  const rates = useTaskRate(tasks);
  // Only the empty↔list boundary swaps; per-task state changes animate inside
  // the list and must not remount it (that would cancel the auto-remove animation).
  const tasksState = tasks.length === 0 ? 'empty' : 'list';

  const grouped = useMemo(() => {
    const active = tasks.filter((t) => t.status === 'running' || t.status === 'pending');
    const idle = tasks.filter((t) => t.status === 'paused' || t.status === 'error');
    const done = tasks.filter((t) => t.status === 'done');
    return {active, idle, done};
  }, [tasks]);

  const covers = useMemo(() => {
    const local = new Map<number, string | undefined>();
    const remote = new Map<number, string>();
    for (const item of libraryItems) {
      if (item.coverPath) local.set(item.albumId, item.coverPath);
      if (item.albumId > 0 && item.albumId < LOCAL_ID_OFFSET) {
        remote.set(item.albumId, coverUrlOf(item.albumId));
      }
    }
    for (const task of tasks) {
      const entry = detailCache[String(task.albumId)];
      // Directly enqueued ids have neither a library row nor a cached detail;
      // the CDN convention is the only source left, and it costs no request to derive.
      if (!local.get(task.albumId)) {
        local.set(task.albumId, entry?.detail.coverUrl ?? coverUrlOf(task.albumId));
      }
      if (!remote.has(task.albumId) && task.albumId < LOCAL_ID_OFFSET) {
        remote.set(task.albumId, entry?.detail.coverUrl ?? coverUrlOf(task.albumId));
      }
    }
    return {local, remote};
  }, [libraryItems, detailCache, tasks]);

  const startRemove = useCallback((taskId: string) => {
    if (leavingRef.current.has(taskId)) return;
    const auto = autoRemoveTimersRef.current.get(taskId);
    if (auto) {
      clearTimeout(auto);
      autoRemoveTimersRef.current.delete(taskId);
    }
    scheduledRemoveRef.current.add(taskId);
    leavingRef.current.add(taskId);

    const el = tileRefs.current.get(taskId);
    const finish = () => {
      leavingRef.current.delete(taskId);
      scheduledRemoveRef.current.delete(taskId);
      tileRefs.current.delete(taskId);
      useDownloadStore.getState().remove(taskId);
    };

    if (!el) {
      finish();
      return;
    }

    const h = el.offsetHeight;
    const cs = getComputedStyle(el);
    const padTop = cs.paddingTop;
    const padBottom = cs.paddingBottom;
    el.style.height = `${h}px`;
    el.style.overflow = 'hidden';
    el.style.marginBottom = '0px';
    el.animate(
      [
        {height: `${h}px`, opacity: 1, paddingTop: padTop, paddingBottom: padBottom},
        {height: '0px', opacity: 0, paddingTop: '0px', paddingBottom: '0px', marginBottom: `-${STACK_GAP_PX}px`},
      ],
      {duration: 280, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', fill: 'forwards'}
    ).onfinish = finish;
  }, []);

  useEffect(() => {
    const autoMap = autoRemoveTimersRef.current;
    const tiles = tileRefs.current;
    return () => {
      if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
      autoMap.forEach((timer) => clearTimeout(timer));
      autoMap.clear();
      scheduledRemoveRef.current.clear();
      tiles.forEach((el) => {
        el.getAnimations().forEach((a) => a.cancel());
      });
      tiles.clear();
      leavingRef.current.clear();
      notifiedDoneRef.current.clear();
    };
  }, []);

  useEffect(() => {
    for (const task of tasks) {
      if (task.status !== 'done') continue;
      if (scheduledRemoveRef.current.has(task.id) || leavingRef.current.has(task.id)) continue;
      if (!notifiedDoneRef.current.has(task.id)) {
        notifiedDoneRef.current.add(task.id);
        showToast(t('tasks.doneToast', {title: task.title}), 'success');
      }
      if (task.done <= 0) {
        scheduledRemoveRef.current.add(task.id);
        startRemove(task.id);
        continue;
      }
      scheduledRemoveRef.current.add(task.id);
      const timer = setTimeout(() => {
        autoRemoveTimersRef.current.delete(task.id);
        startRemove(task.id);
      }, AUTO_REMOVE_MS);
      autoRemoveTimersRef.current.set(task.id, timer);
    }
  }, [tasks, startRemove]);

  function handleRemoveTask(taskId: string) {
    const task = useDownloadStore.getState().tasks.find((t) => t.id === taskId);
    removeTask(taskId);
    startRemove(taskId);
    if (task && task.status === 'done') {
      showToast(t('library.deleted', {title: task.title}), 'info');
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!isValid) {
      setShaking(true);
      inputRef.current?.querySelector('input')?.focus();
      if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
      shakeTimerRef.current = setTimeout(() => setShaking(false), 280);
      showToast(t('tasks.invalid'), 'error');
      return;
    }
    const existing = new Set(useDownloadStore.getState().tasks.map((t) => t.albumId));
    const fresh = ids.filter((id) => !existing.has(id));
    if (fresh.length === 0) {
      setInput('');
      showToast(t('tasks.duplicate'), 'info');
      return;
    }
    fresh.forEach((id) => enqueueAlbum(id, t('tasks.albumPlaceholder', {id})));
    setInput('');
    showToast(t('tasks.queued', {count: fresh.length}), 'success');
  }

  function handleResume(taskId: string) {
    void startDownload(taskId);
    const task = useDownloadStore.getState().tasks.find((t) => t.id === taskId);
    showToast(task?.status === 'error' ? t('tasks.restarted') : t('tasks.resumed'), 'info');
  }

  const copyId = (albumId: number) => {
    void navigator.clipboard?.writeText(String(albumId)).catch(() => undefined);
    showToast(t('tasks.copied'), 'info');
  };

  const openPanel = (task: Task, mode: 'menu' | 'detail') => {
    if (panel != null) setPanelSwapKey((k) => k + 1);
    else setPanelSwapKey(0);
    setPanel({task, mode});
  };

  const closePanel = () => setPanel(null);

  const renderTile = (task: Task) => {
    const rate = rates[task.id];
    const percent = task.total > 0 ? Math.round((task.done / task.total) * 100) : 0;
    const eta = rate ? etaLabel(rate.etaSeconds) : '';
    const speedLine =
      task.status === 'running' && rate && rate.pagesPerSec > 0
        ? t('tasks.speed', {
            speed: t('tasks.pagesPerSec', {n: rate.pagesPerSec.toFixed(1)}),
            eta: eta || '—',
          })
        : null;
    return (
      <div
        className={styles.tile}
        key={task.id}
        ref={(el) => {
          if (el) {
            tileRefs.current.set(task.id, el);
          } else {
            tileRefs.current.delete(task.id);
          }
        }}
      >
        <div className={styles.tileMain}>
          <div className={styles.thumb}>
            <Poster
              coverPath={covers.local.get(task.albumId)}
              albumDir={libraryItems.find((i) => i.albumId === task.albumId)?.filePath}
              fallbackSrc={covers.remote.get(task.albumId)}
              title={task.title}
              tintIndex={task.albumId}
              fallbackChars={1}
              ratio="fill"
            />
          </div>
          <div className={styles.body}>
            <div className={styles.head}>
              <span className={styles.idTag} aria-hidden="true">
                #{String(task.albumId).slice(-4)}
              </span>
              <span
                className={[styles.title, hasJapanese(task.title) ? styles.titleJa : '']
                  .filter(Boolean)
                  .join(' ')}
              >
                {task.title}
              </span>
            </div>
            <div className={styles.headMeta}>
              <span key={task.status} className={styles.statusPill}>
                <Badge tone={BADGE_TONE[task.status]}>{t(BADGE_KEY[task.status])}</Badge>
              </span>
              {task.total > 0 ? (
                <span className={styles.percent}>{t('tasks.percent', {n: percent})}</span>
              ) : null}
            </div>
          </div>
        </div>
        <ProgressBar
          progress={(task.done / Math.max(1, task.total)) * 100}
          status={task.status}
          size="sm"
          indeterminate={task.total === 0 && task.status === 'running'}
        />
        <span className={styles.meta}>
          <span className={styles.metaProgress}>
            {task.total === 0
              ? t('tasks.preparing')
              : task.status === 'running' || task.status === 'done'
                ? t('tasks.progress', {
                    done: task.done,
                    total: task.total,
                    chaptersDone: task.chaptersDone,
                    chaptersTotal: task.chaptersTotal,
                  })
                : t('tasks.pagesOnly', {total: task.total})}
          </span>
          {speedLine ? <span className={styles.speed}>{speedLine}</span> : null}
        </span>
        {task.error ? <span className={styles.error}>{task.error}</span> : null}
        <div className={styles.actions}>
          {task.status === 'running' ? (
            <Button
              key="pause"
              className={styles.primaryAction}
              variant="secondary"
              size="sm"
              iconLeft={<Icon name="pause" size={16} />}
              onClick={() => cancel(task.id)}
            >
              {t('common.pause')}
            </Button>
          ) : null}
          {task.status === 'paused' ? (
            <Button
              key="resume"
              className={styles.primaryAction}
              variant="secondary"
              size="sm"
              iconLeft={<Icon name="play-arrow" size={16} />}
              onClick={() => handleResume(task.id)}
            >
              {t('common.resume')}
            </Button>
          ) : null}
          {task.status === 'error' ? (
            <Button
              key="retry"
              className={styles.primaryAction}
              variant="secondary"
              size="sm"
              iconLeft={<Icon name="refresh" size={16} />}
              onClick={() => handleResume(task.id)}
            >
              {t('common.retry')}
            </Button>
          ) : null}
          <Button variant="ghost" size="sm" onClick={() => openPanel(task, 'detail')}>
            {t('tasks.detail')}
          </Button>
          <span className={styles.spacer} />
          <IconButton label={t('tasks.more')} onClick={() => openPanel(task, 'menu')}>
            <Icon name="more-vert" size={18} />
          </IconButton>
        </div>
      </div>
    );
  };

  const renderGroup = (title: string, list: Task[], collapsible = false) => {
    if (list.length === 0) return null;
    const collapsed = collapsible && !doneExpanded;
    return (
      <div className={styles.group}>
        <button
          type="button"
          className={styles.groupHead}
          onClick={collapsible ? () => setDoneExpanded((v) => !v) : undefined}
          disabled={!collapsible}
          aria-expanded={collapsible ? !collapsed : undefined}
        >
          <span className={styles.groupTitle}>{title}</span>
          <span className={styles.groupRule} aria-hidden />
          {collapsible ? (
            <Icon name={collapsed ? 'chevron-right' : 'expand-more'} size={16} />
          ) : null}
        </button>
        {collapsed ? null : (
          <div key="stack" className={styles.stack}>
            {list.map(renderTile)}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="app-screen">
      <SectionHeader
        title={t('tasks.title')}
        actionLabel={hasRunning ? t('tasks.pauseAll') : hasPaused ? t('tasks.resumeAll') : undefined}
        actionIcon={hasRunning ? 'pause' : hasPaused ? 'play-arrow' : undefined}
        onAction={
          hasRunning
            ? () => {
                pauseAllTasks();
                showToast(t('tasks.pausedAll'), 'info');
              }
            : hasPaused
              ? () => {
                  const count = resumeAllTasks();
                  showToast(
                    count > 0 ? t('tasks.resumedAll') : t('tasks.duplicate'),
                    count > 0 ? 'info' : 'error'
                  );
                }
              : undefined
        }
      />
      {backgroundError ? (
        <div className={styles.backgroundAlert} role="alert">
          <Icon name="warning" size={16} />
          <span className={styles.backgroundAlertText}>{backgroundError}</span>
          <IconButton
            label={t('common.close')}
            size="sm"
            onClick={() => useDownloadStore.getState().setBackgroundError(null)}
          >
            <Icon name="close" size={16} />
          </IconButton>
        </div>
      ) : null}
      <form className={styles.form} onSubmit={handleSubmit}>
        <div
          ref={inputRef}
          className={[styles.field, shaking ? styles.shake : ''].filter(Boolean).join(' ')}
        >
          <Input
            value={input}
            onChange={setInput}
            variant="capsule"
            placeholder={t('tasks.inputPlaceholder')}
            inputMode="numeric"
            invalid={shaking}
          />
        </div>
        <Button
          type="submit"
          className={styles.submit}
          disabled={!isValid}
          aria-label={t('tasks.submit')}
          iconLeft={<Icon name="add" size={20} />}
        />
      </form>
      <ContentSwap swapKey={tasksState}>
        {tasks.length === 0 ? (
          <div className="app-empty">
            <EmptyState
              icon="download"
              title={t('tasks.empty')}
              hint={t('tasks.emptyHint')}
            />
          </div>
        ) : (
          <div className={styles.groups}>
            {renderGroup(t('tasks.groupActive', {count: grouped.active.length}), grouped.active)}
            {renderGroup(t('tasks.groupIdle', {count: grouped.idle.length}), grouped.idle)}
            {renderGroup(
              t('tasks.groupDone', {count: grouped.done.length}),
              grouped.done,
              true
            )}
          </div>
        )}
      </ContentSwap>
      <Sheet
        open={panel != null}
        variant="card"
        title={
          panel?.mode === 'detail'
            ? t('tasks.detailTitle')
            : panel
              ? panel.task.title
              : t('tasks.more')
        }
        onClose={closePanel}
      >
        {panel ? (
          <div
            key={panelSwapKey}
            className={panelSwapKey > 0 ? styles.panelSwap : undefined}
          >
            {panel.mode === 'detail' ? (
              <div className={styles.detail}>
                <SpecRow
                  label={t('tasks.detailAlbum')}
                  value={String(panel.task.albumId)}
                  onAction={() => copyId(panel.task.albumId)}
                  actionLabel={t('tasks.copyId')}
                />
                <SpecRow
                  label={t('tasks.detailPages')}
                  value={`${panel.task.done} / ${panel.task.total}`}
                />
                <SpecRow
                  label={t('tasks.detailChapters')}
                  value={`${panel.task.chaptersDone} / ${panel.task.chaptersTotal}`}
                />
                <SpecRow
                  label={t('tasks.detailStatus')}
                  value={t(BADGE_KEY[panel.task.status])}
                />
                <SpecRow
                  label={t('tasks.detailError')}
                  value={panel.task.error ?? t('tasks.detailNone')}
                />
              </div>
            ) : (
              <div className={styles.menu}>
                <Button
                  variant="ghost"
                  className={styles.menuRow}
                  onClick={() => {
                    setPanelSwapKey((k) => k + 1);
                    setPanel({task: panel.task, mode: 'detail'});
                  }}
                >
                  {t('tasks.detail')}
                </Button>
                <Button
                  variant="danger"
                  className={styles.menuRow}
                  onClick={() => {
                    const target = panel.task;
                    closePanel();
                    handleRemoveTask(target.id);
                  }}
                >
                  {t('common.delete')}
                </Button>
              </div>
            )}
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}

function SpecRow({
  label,
  value,
  onAction,
  actionLabel,
}: {
  label: string;
  value: string;
  onAction?: () => void;
  actionLabel?: string;
}) {
  const body = (
    <>
      <span className={styles.specLabel}>{label}</span>
      <span className={styles.specValue}>
        <span className={styles.specValueText}>{value}</span>
        {onAction && actionLabel ? (
          <span className={styles.specCopy} aria-hidden="true">
            {actionLabel}
          </span>
        ) : null}
      </span>
    </>
  );
  if (onAction && actionLabel) {
    return (
      <button
        type="button"
        className={[styles.specRow, styles.specRowAction].filter(Boolean).join(' ')}
        onClick={onAction}
        aria-label={actionLabel}
      >
        {body}
      </button>
    );
  }
  return <div className={styles.specRow}>{body}</div>;
}
