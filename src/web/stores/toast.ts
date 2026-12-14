/** 单槽 Toast 状态：同时只保留一条提示，新消息替换旧消息并重置寿命 */
import {create} from 'zustand';

export type ToastType = 'info' | 'success' | 'error';

export interface ToastAction {
  label: string;
  onPress(): void;
}

export interface ToastItem {
  id: number;
  message: string;
  type: ToastType;
  action?: ToastAction;
}

const TOAST_MS = 2600;
const TOAST_OUT_MS = 180;

interface ToastState {
  toast: ToastItem | null;
  leaving: boolean;
  show(message: string, type?: ToastType, action?: ToastAction): void;
  dismiss(): void;
}

let nextId = 1;
let lifeTimer: ReturnType<typeof setTimeout> | null = null;
let outTimer: ReturnType<typeof setTimeout> | null = null;

function clearTimers(): void {
  if (lifeTimer) clearTimeout(lifeTimer);
  if (outTimer) clearTimeout(outTimer);
  lifeTimer = null;
  outTimer = null;
}

export const useToastStore = create<ToastState>((set, get) => {
  // 计时器挂在模块单例上，才能让后一次 show 清掉上一次的计时；否则旧计时会把新提示提前关掉。
  function armLifecycle(): void {
    clearTimers();
    lifeTimer = setTimeout(() => {
      lifeTimer = null;
      set({leaving: true});
      outTimer = setTimeout(() => {
        outTimer = null;
        set({toast: null, leaving: false});
      }, TOAST_OUT_MS);
    }, TOAST_MS);
  }

  return {
    toast: null,
    leaving: false,
    show: (message, type = 'info', action) => {
      const current = get().toast;
      // 同文案同类型且无按钮时保留原节点只续命，避免连点闪烁；有按钮时闭包已过期，必须换新。
      const keep = current !== null && current.message === message && current.type === type && !current.action && !action;
      if (keep) {
        if (get().leaving) set({leaving: false});
      } else {
        set({toast: {id: nextId++, message, type, action}, leaving: false});
      }
      armLifecycle();
    },
    dismiss: () => {
      clearTimers();
      set({toast: null, leaving: false});
    },
  };
});

export function showToast(message: string, type: ToastType = 'info', action?: ToastAction): void {
  useToastStore.getState().show(message, type, action);
}
