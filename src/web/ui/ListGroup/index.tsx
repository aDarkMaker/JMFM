import type {ReactNode} from 'react';
import styles from './listGroup.module.css';

export interface ListGroupProps {
  /** Anchor id so a settings index bar can scroll to this card. */
  id?: string;
  /** Numeric spec index printed before the caption, e.g. "01". */
  index?: string;
  /** Small caption above the card. */
  title?: string;
  /** Explanatory line rendered under the card. */
  hint?: string;
  children: ReactNode;
}

/** One settings card: caption, inset rows separated by hairlines, optional hint. */
export function ListGroup({id, index, title, hint, children}: ListGroupProps) {
  return (
    <section className={styles.group} id={id}>
      {title ? (
        <h2 className={styles.title}>
          {index != null ? (
            <span className={styles.index} aria-hidden="true">
              {index}
            </span>
          ) : null}
          {title}
        </h2>
      ) : null}
      <div className={styles.card}>{children}</div>
      {hint ? <p className={styles.hint}>{hint}</p> : null}
    </section>
  );
}
