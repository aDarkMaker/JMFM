/** Modal dialog: overlay fade + card rise, with a real exit before unmount. */
import {useEffect, useId, useRef, useState, type ReactNode} from 'react';
import {useBackLayer} from '@/web/navigation/useBackLayer';
import {BACK_PRIORITY} from '@/web/navigation/backLayer';
import {useModalFocus} from '@/web/hooks/useModalFocus';
import styles from './dialog.module.css';

export interface DialogAction {
  label: string;
  onClick: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
}

export interface DialogProps {
  open: boolean;
  title: string;
  message?: ReactNode;
  actions: DialogAction[];
  /** Backdrop / escape dismissal is ignored while locked. */
  locked?: boolean;
  onClose?: () => void;
  messageEllipsis?: boolean;
}

/** Matches `.dialog-overlay-out` / `.card-out`; longer would leave a dead scrim. */
const CLOSE_MS = 140;

export function Dialog({
  open,
  title,
  message,
  actions,
  locked = false,
  onClose,
  messageEllipsis = false,
}: DialogProps) {
  const [closing, setClosing] = useState(false);
  const [prevOpen, setPrevOpen] = useState(open);
  const cardRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  // The caller unmounts by flipping `open`; catching that during render keeps
  // the overlay on screen for its exit instead of vanishing in one frame.
  if (open !== prevOpen) {
    setPrevOpen(open);
    setClosing(!open);
  }

  useEffect(() => {
    if (!closing) return;
    const timer = setTimeout(() => setClosing(false), CLOSE_MS);
    return () => clearTimeout(timer);
  }, [closing]);

  const dismiss = () => {
    if (!locked) onClose?.();
  };
  useBackLayer({active: open, onClose: dismiss, priority: BACK_PRIORITY.modal, locked});
  useModalFocus(open, cardRef);

  if (!open && !closing) return null;

  return (
    <div
      className={[styles.overlay, closing ? styles.closing : ''].filter(Boolean).join(' ')}
      role="presentation"
      onClick={dismiss}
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
        {message != null ? (
          <div className={[styles.message, messageEllipsis ? styles.ellipsis : ''].filter(Boolean).join(' ')}>
            {message}
          </div>
        ) : null}
        <div className={styles.actions}>
          {actions.map((action) => (
            <button
              key={action.label}
              type="button"
              className={[styles.button, styles[action.variant ?? 'secondary']].filter(Boolean).join(' ')}
              disabled={action.disabled}
              onClick={action.onClick}
            >
              {action.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
