/** Toast 单槽语义：只保留一个气泡，新消息替换并重置计时 */
import {afterEach, beforeEach, describe, expect, it, jest} from 'bun:test';
import {showToast, useToastStore} from '@/web/stores/toast';

const TOAST_MS = 2600;
const TOAST_OUT_MS = 180;

beforeEach(() => {
  jest.useFakeTimers();
  useToastStore.getState().dismiss();
});

afterEach(() => {
  useToastStore.getState().dismiss();
  jest.useRealTimers();
});

describe('toast single slot', () => {
  it('keeps only one toast after three rapid shows', () => {
    showToast('a', 'info');
    showToast('b', 'success');
    showToast('c', 'error');

    const state = useToastStore.getState();
    expect(state.toast).not.toBeNull();
    expect(state.toast!.message).toBe('c');
    expect(state.toast!.type).toBe('error');
  });

  it('keeps the last message, not the first', () => {
    showToast('first');
    showToast('last');
    expect(useToastStore.getState().toast!.message).toBe('last');
  });

  it('lets only the final timer dismiss the toast', () => {
    showToast('one');
    jest.advanceTimersByTime(2000);
    showToast('two');
    // 第一条的计时器若仍存活，会在此时提前收尾。
    jest.advanceTimersByTime(599);
    expect(useToastStore.getState().toast!.message).toBe('two');
    expect(useToastStore.getState().leaving).toBe(false);

    jest.advanceTimersByTime(TOAST_MS - 599 - 1);
    expect(useToastStore.getState().leaving).toBe(false);

    jest.advanceTimersByTime(1);
    expect(useToastStore.getState().leaving).toBe(true);
    expect(useToastStore.getState().toast).not.toBeNull();

    jest.advanceTimersByTime(TOAST_OUT_MS);
    expect(useToastStore.getState().toast).toBeNull();
  });

  it('resets the lifetime for repeated identical messages without a second entry', () => {
    showToast('same');
    const first = useToastStore.getState().toast!;
    jest.advanceTimersByTime(2000);
    showToast('same');
    const second = useToastStore.getState().toast!;

    expect(second.id).toBe(first.id);

    jest.advanceTimersByTime(2000);
    expect(useToastStore.getState().toast).not.toBeNull();
    expect(useToastStore.getState().leaving).toBe(false);

    jest.advanceTimersByTime(TOAST_MS - 2000 + TOAST_OUT_MS);
    expect(useToastStore.getState().toast).toBeNull();
  });

  it('cancels the pending timer on explicit dismiss', () => {
    showToast('bye');
    useToastStore.getState().dismiss();
    expect(useToastStore.getState().toast).toBeNull();

    jest.advanceTimersByTime(TOAST_MS + TOAST_OUT_MS);
    expect(useToastStore.getState().toast).toBeNull();
  });

  it('replaces content while leaving and stays visible', () => {
    showToast('old');
    jest.advanceTimersByTime(TOAST_MS);
    expect(useToastStore.getState().leaving).toBe(true);

    showToast('new');
    expect(useToastStore.getState().leaving).toBe(false);
    expect(useToastStore.getState().toast!.message).toBe('new');

    jest.advanceTimersByTime(TOAST_OUT_MS);
    expect(useToastStore.getState().toast).not.toBeNull();
  });
});
