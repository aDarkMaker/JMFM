/** Toast 宿主：全局仅挂一处，始终最多渲染一个气泡 */
import type {ToastItem} from '@/web/stores/toast';
import {showToast, useToastStore} from '@/web/stores/toast';
import styles from './toast.module.css';
import {Icon} from '@/web/shared/Icon';

function ToastCard({item, leaving, onDone}: {item: ToastItem; leaving: boolean; onDone: () => void}) {
  const icon = item.type === 'success' ? 'check-circle' : item.type === 'error' ? 'warning' : 'info';

  return (
    <div
      className={[styles.toast, styles[item.type], leaving ? styles.leaving : ''].filter(Boolean).join(' ')}
      role="status"
    >
      <span className={styles.icon} aria-hidden>
        <Icon name={icon} size={18} />
      </span>
      <span className={styles.message}>{item.message}</span>
      {item.action ? (
        <button
          type="button"
          className={styles.action}
          onClick={() => {
            item.action!.onPress();
            onDone();
          }}
        >
          {item.action.label}
        </button>
      ) : null}
    </div>
  );
}

export function ToastHost() {
  const item = useToastStore((s) => s.toast);
  const leaving = useToastStore((s) => s.leaving);
  const dismiss = useToastStore((s) => s.dismiss);

  if (!item) return null;

  return (
    <div className={styles.host} aria-live="polite">
      <ToastCard key={item.id} item={item} leaving={leaving} onDone={dismiss} />
    </div>
  );
}

export {showToast};
