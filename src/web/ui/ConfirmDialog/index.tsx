import {t} from '@/web/i18n';
import {useEffect, useId, useRef, useState, type ReactNode} from 'react';
import {useBackLayer} from '@/web/navigation/useBackLayer';
import {BACK_PRIORITY} from '@/web/navigation/backLayer';
import {useModalFocus} from '@/web/hooks/useModalFocus';
import styles from './confirmDialog.module.css';

export interface ConfirmDialogProps {
  open: boolean;
  title: ReactNode;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string | null;
  danger?: boolean;
  messageEllipsis?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Matches `.closing` exit (--dur-fast); a longer wait parks an overlay over the page. */
const CLOSE_MS = 120;

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = t('common.confirm'),
  cancelLabel = t('common.cancel'),
  danger = false,
  messageEllipsis = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const [closing, setClosing] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closingRef = useRef(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (!open) {
      setClosing(false);
      closingRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
    }
  }, [open]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const dismiss = (fn?: () => void) => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    timerRef.current = setTimeout(() => {
      closingRef.current = false;
      fn?.();
    }, CLOSE_MS);
  };

  useBackLayer({
    active: open,
    onClose: () => dismiss(onCancel),
    priority: BACK_PRIORITY.modal,
  });
  useModalFocus(open, cardRef);

  if (!open) return null;

  return (
    <div
      className={[styles.overlay, closing ? styles.closing : ''].filter(Boolean).join(' ')}
      role="presentation"
      onClick={() => dismiss(onCancel)}
    >
      <div
        ref={cardRef}
        tabIndex={-1}
        className={styles.card}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id={titleId} className={styles.title}>
          {title}
        </h2>
        <div className={[styles.message, messageEllipsis ? styles.ellipsis : ''].filter(Boolean).join(' ')}>
          {message}
        </div>
        <div className={styles.actions}>
          {cancelLabel != null ? (
            <button
              type="button"
              className={[styles.button, styles.secondary].join(' ')}
              onClick={() => dismiss(onCancel)}
            >
              {cancelLabel}
            </button>
          ) : null}
          <button
            type="button"
            className={[styles.button, danger ? styles.danger : styles.primary].join(' ')}
            onClick={() => dismiss(onConfirm)}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
