/** Shared type-ahead for both search surfaces: one debounce, one submit path. */
import {useCallback, useEffect, useRef} from 'react';

const DEBOUNCE_MS = 260;
const MIN_CHARS = 2;

export interface DebouncedSearchOptions {
  onSubmit: (query: string) => void;
  onClear: () => void;
  /** Extra gate (e.g. the home panel being open). */
  enabled?: () => boolean;
}

export function useDebouncedSearch({onSubmit, onClear, enabled}: DebouncedSearchOptions) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const submitRef = useRef(onSubmit);
  const clearRef = useRef(onClear);
  const enabledRef = useRef(enabled);
  submitRef.current = onSubmit;
  clearRef.current = onClear;
  enabledRef.current = enabled;

  const cancel = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  useEffect(() => cancel, [cancel]);

  /** Fire immediately (Enter key, chip pick). */
  const run = useCallback(
    (value: string) => {
      cancel();
      const trimmed = value.trim();
      if (!trimmed) {
        clearRef.current();
        return;
      }
      submitRef.current(trimmed);
    },
    [cancel]
  );

  const type = useCallback(
    (value: string) => {
      cancel();
      const trimmed = value.trim();
      if (!trimmed) {
        clearRef.current();
        return;
      }
      // A single character matches nearly everything and costs a request.
      if (trimmed.length < MIN_CHARS) return;
      timer.current = setTimeout(() => {
        timer.current = null;
        if (enabledRef.current && !enabledRef.current()) return;
        submitRef.current(trimmed);
      }, DEBOUNCE_MS);
    },
    [cancel]
  );

  return {run, type, cancel};
}
