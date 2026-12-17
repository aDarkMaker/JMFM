import {useEffect, useRef, useState} from 'react';
import type {ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {useBackLayer} from '@/web/navigation/useBackLayer';
import {BACK_PRIORITY} from '@/web/navigation/backLayer';
import {useModalFocus} from '@/web/hooks/useModalFocus';
import styles from './sheet.module.css';

const CLOSE_MS = 200;

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  /** Prevents backdrop/escape dismissal (destructive confirmation in flight). */
  locked?: boolean;
  /** `card` centers a dialog-sized panel instead of docking a slab to the bottom. */
  variant?: 'sheet' | 'card';
}

export function Sheet({
  open,
  onClose,
  title,
  children,
  locked = false,
  variant = 'sheet',
}: SheetProps) {
  const [closing, setClosing] = useState(false);
  const [mounted, setMounted] = useState(open);
  const sheetRef = useRef<HTMLDivElement>(null);
  // Parent often nulls content in the same commit as open→false; freeze the last
  // open frame so exit anim doesn't collapse to title-only height.
  const lastTitle = useRef(title);
  const lastChildren = useRef(children);
  if (open) {
    lastTitle.current = title;
    lastChildren.current = children;
  }
  const shownTitle = lastTitle.current;
  const shownChildren = lastChildren.current;

  useEffect(() => {
    if (open) {
      setMounted(true);
      setClosing(false);
      return;
    }
    if (!mounted) return;
    setClosing(true);
    const timer = setTimeout(() => {
      setMounted(false);
      setClosing(false);
    }, CLOSE_MS);
    return () => clearTimeout(timer);
  }, [open, mounted]);

  useEffect(() => {
    if (!open || !mounted) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !locked) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, mounted, locked, onClose]);

  const requestClose = () => {
    if (locked) return;
    setClosing(true);
    onClose();
  };
  useBackLayer({
    active: open && mounted,
    onClose: requestClose,
    priority: BACK_PRIORITY.modal,
    locked,
  });
  useModalFocus(open && mounted, sheetRef);

  if (!mounted) return null;

  // Portaled to <body>: inside a tab pane the sheet would extend the pane's
  // scroll box, so opening/closing it re-lays out the whole screen (the tab bar
  // then appears to stutter).
  const card = variant === 'card';

  return createPortal(
    <div
      className={[styles.overlay, card ? styles.cardOverlay : '', closing ? styles.closing : '']
        .filter(Boolean)
        .join(' ')}
      role="presentation"
      onClick={requestClose}
    >
      <div
        ref={sheetRef}
        tabIndex={-1}
        className={[styles.sheet, card ? styles.card : ''].filter(Boolean).join(' ')}
        role="dialog"
        aria-modal="true"
        aria-label={shownTitle}
        onClick={(e) => e.stopPropagation()}
      >
        {card ? null : <span className={styles.handle} aria-hidden />}
        {shownTitle ? <span className={styles.title}>{shownTitle}</span> : null}
        <div className={styles.body}>{shownChildren}</div>
      </div>
    </div>,
    document.body
  );
}
