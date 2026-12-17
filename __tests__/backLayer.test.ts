/** Back layer ordering, blocking, and cleanup behavior. */
import {afterEach, describe, expect, it} from 'bun:test';
import {
  BACK_PRIORITY,
  backLayerCount,
  handleBack,
  registerBackLayer,
  resetBackLayersForTests,
} from '@/web/navigation/backLayer';

afterEach(() => {
  resetBackLayersForTests();
});

describe('back layers', () => {
  it('consumes the highest priority layer regardless of registration order', () => {
    const calls: string[] = [];
    const offModal = registerBackLayer({
      id: 'modal',
      priority: BACK_PRIORITY.modal,
      close: () => calls.push('modal'),
    });
    registerBackLayer({id: 'reader', priority: BACK_PRIORITY.reader, close: () => calls.push('reader')});
    registerBackLayer({id: 'nav', priority: BACK_PRIORITY.nav, close: () => calls.push('nav')});

    expect(handleBack()).toBe(true);
    expect(calls).toEqual(['modal']);
    expect(handleBack()).toBe(true);
    expect(calls).toEqual(['modal']);
    offModal();
    expect(handleBack()).toBe(true);
    expect(calls).toEqual(['modal', 'reader']);
  });

  it('uses the most recently opened layer at equal priority', () => {
    const calls: string[] = [];
    registerBackLayer({id: 'first', priority: BACK_PRIORITY.modal, close: () => calls.push('first')});
    registerBackLayer({id: 'second', priority: BACK_PRIORITY.modal, close: () => calls.push('second')});

    handleBack();
    expect(calls).toEqual(['second']);
  });

  it('blocks the layer below while locked', () => {
    const calls: string[] = [];
    registerBackLayer({id: 'under', priority: BACK_PRIORITY.nav, close: () => calls.push('under')});
    registerBackLayer({
      id: 'locked',
      priority: BACK_PRIORITY.modal,
      close: () => calls.push('locked'),
      locked: () => true,
    });

    expect(handleBack()).toBe(true);
    expect(calls).toEqual([]);
  });

  it('reports unhandled when empty and releases removed layers', () => {
    expect(handleBack()).toBe(false);
    const off = registerBackLayer({id: 'one', priority: 1, close: () => undefined});
    expect(backLayerCount()).toBe(1);
    off();
    off();
    expect(backLayerCount()).toBe(0);
    expect(handleBack()).toBe(false);
  });
});
