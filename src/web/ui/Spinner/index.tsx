import styles from './spinner.module.css';

export interface SpinnerProps {
  size?: number;
  className?: string;
  label?: string;
}

/** Forge Ember Pulse Loader — bar height follows `size`. */
export function Spinner({size = 20, className, label}: SpinnerProps) {
  return (
    <span
      className={[styles.spinner, className ?? ''].filter(Boolean).join(' ')}
      style={{height: size, width: size}}
      role="progressbar"
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <span className={styles.bar} />
      <span className={styles.bar} />
      <span className={styles.bar} />
      <span className={styles.bar} />
      <span className={styles.bar} />
    </span>
  );
}
