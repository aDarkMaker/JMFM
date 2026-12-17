/** Download queue store: task list, progress throttling and versioned persistence. */
import {create} from 'zustand';
import type {DownloadController} from '@/core/download';
import {createUserStorage, readVersioned, writeVersioned} from '@/data/user-storage';
import {STORAGE_KEYS, STORAGE_VERSION} from '@/data/storage-keys';

export type TaskStatus = 'pending' | 'running' | 'paused' | 'done' | 'error';

export interface Task {
  id: string;
  albumId: number;
  title: string;
  status: TaskStatus;
  done: number;
  total: number;
  chaptersDone: number;
  chaptersTotal: number;
  error?: string;
  controller?: DownloadController;
}

interface DownloadState {
  tasks: Task[];
  loaded: boolean;
  backgroundError: string | null;
  add(task: Omit<Task, 'status' | 'done' | 'chaptersDone' | 'chaptersTotal' | 'total'>): void;
  addBatch(
    tasks: Omit<Task, 'status' | 'done' | 'chaptersDone' | 'chaptersTotal' | 'total'>[]
  ): void;
  remove(id: string): void;
  setStatus(id: string, status: TaskStatus, error?: string): void;
  updateProgress(id: string, done: number, total: number): void;
  updateChapter(id: string, chaptersDone: number, chaptersTotal: number): void;
  setTitle(id: string, title: string): void;
  setController(id: string, controller: DownloadController): void;
  setBackgroundError(message: string | null): void;
  pauseAll(): void;
  resumeAll(): void;
  /** Restores persisted tasks; interrupted runs come back as `paused`. */
  load(): Promise<void>;
}

function newTask(
  t: Omit<Task, 'status' | 'done' | 'chaptersDone' | 'chaptersTotal' | 'total'>
): Task {
  return {
    ...t,
    status: 'pending',
    done: 0,
    total: 0,
    chaptersDone: 0,
    chaptersTotal: 0,
  };
}

const THROTTLE_MS = 80;
const pendingProgress = new Map<string, {done: number; total: number}>();
let progressTimer: ReturnType<typeof setTimeout> | null = null;

function flushProgress(): void {
  progressTimer = null;
  if (pendingProgress.size === 0) {
    return;
  }
  const snapshot = new Map(pendingProgress);
  pendingProgress.clear();
  const {tasks} = useDownloadStore.getState();
  const updates = new Map(tasks.map((t) => [t.id, t]));
  snapshot.forEach((p, id) => {
    const cur = updates.get(id);
    if (cur) {
      updates.set(id, {...cur, done: p.done, total: p.total});
    }
  });
  useDownloadStore.setState({tasks: [...updates.values()]});
}

/* ---- persistence ---- */

interface PersistedTask {
  id: string;
  albumId: number;
  title: string;
  status: TaskStatus;
  done: number;
  total: number;
  chaptersDone: number;
  chaptersTotal: number;
  error?: string;
}

const storage = createUserStorage();

function toPersisted(task: Task): PersistedTask {
  const {controller: _controller, ...rest} = task;
  return rest;
}

function parsePersisted(input: unknown): Task[] {
  if (!Array.isArray(input)) return [];
  return input
    .filter(
      (t): t is PersistedTask =>
        typeof t === 'object' && t !== null && typeof (t as PersistedTask).albumId === 'number'
    )
    .map((t) => ({
      ...t,
      title: typeof t.title === 'string' ? t.title : '',
      done: Number(t.done) || 0,
      total: Number(t.total) || 0,
      chaptersDone: Number(t.chaptersDone) || 0,
      chaptersTotal: Number(t.chaptersTotal) || 0,
      // In-flight work is never resumed automatically on launch.
      status:
        t.status === 'running' || t.status === 'pending'
          ? ('paused' as const)
          : (t.status ?? 'paused'),
    }));
}

let persistTimer: ReturnType<typeof setTimeout> | null = null;
const PERSIST_DEBOUNCE_MS = 500;

function persistNow(tasks: Task[]): void {
  void writeVersioned(storage, STORAGE_KEYS.downloadTasks, STORAGE_VERSION, tasks.map(toPersisted))
    .catch(() => undefined);
}

function schedulePersist(): void {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    persistNow(useDownloadStore.getState().tasks);
  }, PERSIST_DEBOUNCE_MS);
}

export const useDownloadStore = create<DownloadState>((set, get) => ({
  tasks: [],
  loaded: false,
  backgroundError: null,
  async load() {
    try {
      const versioned = await readVersioned<unknown>(
        storage,
        STORAGE_KEYS.downloadTasks,
        STORAGE_VERSION,
        (legacy) => legacy
      ).catch(() => null);
      const restored = parsePersisted(versioned?.data);
      if (restored.length > 0) {
        set((state) => {
          const seen = new Set(state.tasks.map((t) => t.albumId));
          return {tasks: [...state.tasks, ...restored.filter((t) => !seen.has(t.albumId))]};
        });
      }
    } finally {
      set({loaded: true});
    }
  },
  add(task) {
    set((state) => {
      if (state.tasks.some((t) => t.albumId === task.albumId)) {
        return state;
      }
      return {tasks: [...state.tasks, newTask(task)]};
    });
  },
  addBatch(tasks) {
    set((state) => {
      const existing = new Set(state.tasks.map((t) => t.albumId));
      const next = tasks.filter((t) => !existing.has(t.albumId));
      if (next.length === 0) {
        return state;
      }
      return {tasks: [...state.tasks, ...next.map(newTask)]};
    });
  },
  remove(id) {
    set((state) => ({tasks: state.tasks.filter((t) => t.id !== id)}));
  },
  setStatus(id, status, error) {
    set((state) => ({
      tasks: state.tasks.map((t) => (t.id === id ? {...t, status, error} : t)),
    }));
  },
  updateProgress(id, done, total) {
    pendingProgress.set(id, {done, total});
    if (progressTimer) {
      return;
    }
    progressTimer = setTimeout(flushProgress, THROTTLE_MS);
  },
  updateChapter(id, chaptersDone, chaptersTotal) {
    set((state) => ({
      tasks: state.tasks.map((t) => (t.id === id ? {...t, chaptersDone, chaptersTotal} : t)),
    }));
  },
  setTitle(id, title) {
    set((state) => ({
      tasks: state.tasks.map((t) => (t.id === id ? {...t, title} : t)),
    }));
  },
  setController(id, controller) {
    set((state) => ({
      tasks: state.tasks.map((t) => (t.id === id ? {...t, controller} : t)),
    }));
  },
  setBackgroundError(message) {
    set({backgroundError: message});
  },
  pauseAll() {
    set((state) => ({
      tasks: state.tasks.map((t) => {
        if (t.status !== 'running' && t.status !== 'pending') return t;
        t.controller?.cancel();
        return {...t, status: 'paused' as const};
      }),
    }));
  },
  resumeAll() {
    const {tasks} = get();
    tasks.forEach((t) => {
      if (t.status === 'paused') {
        set((state) => ({
          tasks: state.tasks.map((x) => (x.id === t.id ? {...x, status: 'pending' as const} : x)),
        }));
      }
    });
  },
}));

// Persist only structural changes (add/remove/status/title); per-page progress
// updates are throttled upstream and would otherwise write every 500ms.
function signature(tasks: Task[]): string {
  return tasks.map((t) => `${t.id}:${t.status}:${t.error ?? ''}:${t.title}`).join('|');
}

let lastSignature = '';

useDownloadStore.subscribe((state, prev) => {
  if (state.tasks === prev.tasks) return;
  const next = signature(state.tasks);
  if (next === lastSignature) return;
  const structural = state.tasks.length !== prev.tasks.length || next !== signature(prev.tasks);
  if (!structural) return;
  lastSignature = next;
  schedulePersist();
});

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => {
    if (persistTimer) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    persistNow(useDownloadStore.getState().tasks);
  });
}
