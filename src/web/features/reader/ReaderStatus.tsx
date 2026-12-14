/** Reader overlay for load failures and the pre-first-page spinner. */
import {t} from '@/web/i18n';
import {Button} from '@/web/ui/Button';
import {Spinner} from '@/web/ui/Spinner';
import styles from './reader.module.css';

export interface ReaderStatusProps {
  error: string | null;
  /** False when the failure is structural (e.g. in-memory web preview), so retry is a dead end. */
  retryable: boolean;
  pages: number;
  onRetry: () => void;
}

export function ReaderStatus({error, retryable, pages, onRetry}: ReaderStatusProps) {
  if (error) {
    return (
      <div className={styles.error}>
        <span>{error}</span>
        {retryable ? (
          <div className={styles.errorActions}>
            <Button variant="secondary" size="sm" onClick={onRetry}>
              {t('common.retry')}
            </Button>
          </div>
        ) : null}
      </div>
    );
  }
  if (pages === 0) {
    return (
      <div className={styles.loading}>
        <Spinner size={28} />
        <span>{t('reader.loading')}</span>
      </div>
    );
  }
  return null;
}
