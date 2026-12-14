interface QueuedTask {
  id: string;
  runner: () => Promise<void>;
}

const DEFAULT_CONCURRENCY = 1;
const MAX_CONCURRENCY = 3;
let concurrency = DEFAULT_CONCURRENCY;
const queue: QueuedTask[] = [];
const running = new Set<string>();
const queued = new Set<string>();
const aborted = new Set<string>();

/** Callers pass a resolved 1–3 value; `0` (auto) is resolved upstream. */
export function setQueueConcurrency(value: number): void {
  if (!Number.isFinite(value)) return;
  concurrency = Math.min(MAX_CONCURRENCY, Math.max(1, Math.trunc(value)));
  pump();
}

export function getQueueConcurrency(): number {
  return concurrency;
}

export function isDownloadAborted(id: string): boolean {
  return aborted.has(id);
}

export function abortDownload(id: string): void {
  aborted.add(id);
  const idx = queue.findIndex((t) => t.id === id);
  if (idx >= 0) {
    queue.splice(idx, 1);
    queued.delete(id);
  }
}

export function clearDownloadAborted(id: string): void {
  aborted.delete(id);
}

/** Drops every queued (not yet running) entry; running tasks are cancelled by their controllers. */
export function clearQueue(): void {
  queue.length = 0;
  queued.clear();
}

export function isRunning(id: string): boolean {
  return running.has(id);
}

function pump(): void {
  while (running.size < concurrency && queue.length > 0) {
    const next = queue.shift();
    if (!next) break;
    queued.delete(next.id);
    running.add(next.id);
    next
      .runner()
      .catch(() => {})
      .finally(() => {
        running.delete(next.id);
        pump();
      });
  }
}

export function enqueueDownload(id: string, runner: () => Promise<void>): boolean {
  if (aborted.has(id) || running.has(id) || queued.has(id)) {
    return false;
  }
  queued.add(id);
  queue.push({id, runner});
  pump();
  return true;
}

/**
 * Re-pumps after the OS froze the process. A running id whose runner never
 * settled keeps the slot occupied, so the caller must re-enqueue with a fresh
 * id set; this only restarts the pending queue.
 */
export function resumeQueue(): void {
  pump();
}

export function queueLoad(): {running: number; queued: number} {
  return {running: running.size, queued: queue.length};
}
