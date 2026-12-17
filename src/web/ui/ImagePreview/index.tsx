/** Fullscreen image preview with a fade-out before unmount. */
import {t} from '@/web/i18n';
import {useEffect, useRef, useState} from 'react';
import {useBackLayer} from '@/web/navigation/useBackLayer';
import {BACK_PRIORITY} from '@/web/navigation/backLayer';
import {useModalFocus} from '@/web/hooks/useModalFocus';
import styles from './imagePreview.module.css';
import {IconButton} from '@/web/ui/IconButton';
import {Icon} from '@/web/shared/Icon';

export interface ImagePreviewProps {
  open: boolean;
  src: string | null;
  alt?: string;
  onClose: () => void;
}

/** Matches `.closing`; longer would leave an invisible blocking overlay. */
const CLOSE_MS = 140;

export function ImagePreview({open, src, alt = t('common.imagePreview'), onClose}: ImagePreviewProps) {
  const [closing, setClosing] = useState(false);
  const [prevOpen, setPrevOpen] = useState(open);
  const dialogRef = useRef<HTMLDivElement>(null);

  // `open` flips to false while the node is still mounted; catching it during
  // render keeps the overlay alive for its exit instead of cutting to the page.
  if (open !== prevOpen) {
    setPrevOpen(open);
    setClosing(!open);
  }

  useEffect(() => {
    if (!closing) return;
    const timer = setTimeout(() => setClosing(false), CLOSE_MS);
    return () => clearTimeout(timer);
  }, [closing]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useBackLayer({active: open, onClose, priority: BACK_PRIORITY.modal});
  useModalFocus(open, dialogRef);

  const visible = open || closing;
  if (!visible || !src) return null;

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      className={[styles.overlay, closing ? styles.closing : ''].filter(Boolean).join(' ')}
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      onClick={closing ? undefined : onClose}
    >
      <div className={styles.close}>
        <IconButton label={t('common.close')} variant="soft" onClick={onClose}>
          <Icon name="close" size={22} />
        </IconButton>
      </div>
      <img className={styles.image} src={src} alt={alt} onClick={(e) => e.stopPropagation()} />
    </div>
  );
}
