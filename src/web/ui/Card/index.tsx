import type {CSSProperties, ReactNode} from 'react';
import styles from './card.module.css';

export type CardPadding = 'none' | 'sm' | 'md' | 'lg';

export interface CardProps {
  children: ReactNode;
  padding?: CardPadding;
  interactive?: boolean;
  /** Numbered eyebrow shown in the spec bar, e.g. "03". */
  index?: string;
  /** Monospace uppercase spec-bar title. */
  title?: string;
  /** Right-aligned status pill; `live` paints it in ember. */
  status?: string;
  statusLive?: boolean;
  className?: string;
  style?: CSSProperties;
  onClick?: () => void;
}

export function Card({
  children,
  padding = 'md',
  interactive = false,
  index,
  title,
  status,
  statusLive = false,
  className,
  style,
  onClick,
}: CardProps) {
  const padCls = styles[`pad-${padding}`];
  const hasBar = index != null || title != null || status != null;
  const cls = [
    styles.card,
    hasBar ? '' : padCls,
    interactive ? styles.interactive : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  const content = (
    <>
      {hasBar ? (
        <div className={styles.bar}>
          {index != null ? <span className={styles.id}>{index}</span> : null}
          {title != null ? <span className={styles.title}>{title}</span> : null}
          {status != null ? (
            <span
              className={[styles.status, statusLive ? styles.statusLive : ''].filter(Boolean).join(' ')}
            >
              {status}
            </span>
          ) : null}
        </div>
      ) : null}
      {hasBar ? <div className={padCls}>{children}</div> : children}
    </>
  );

  if (interactive || onClick) {
    return (
      <button type="button" className={cls} style={style} onClick={onClick}>
        {content}
      </button>
    );
  }

  return (
    <div className={cls} style={style}>
      {content}
    </div>
  );
}
