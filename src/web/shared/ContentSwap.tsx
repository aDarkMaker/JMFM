/** Keyed fade wrapper for in-screen content swaps (skeleton↔content, empty↔grid). */
import type {ReactNode} from 'react';
import styles from './contentSwap.module.css';

export interface ContentSwapProps {
  /** Change this when the rendered state changes; a stable key must not re-run. */
  swapKey: string;
  children: ReactNode;
  className?: string;
}

/**
 * Remounts on `swapKey` so the enter animation replays — a fade that only runs
 * on first mount would leave every later state change a hard cut.
 */
export function ContentSwap({swapKey, children, className}: ContentSwapProps) {
  return (
    <div key={swapKey} className={[styles.swap, className ?? ''].filter(Boolean).join(' ')}>
      {children}
    </div>
  );
}
