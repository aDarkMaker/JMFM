/** Segmented filter switch: one shared pill slides between segments via transform. */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import styles from './segmented.module.css';

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  disabled?: boolean;
}

export interface SegmentedProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  size?: 'sm' | 'md';
  className?: string;
  style?: CSSProperties;
  ariaLabel?: string;
}

interface Box {
  left: number;
  width: number;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  size = 'md',
  className,
  style,
  ariaLabel,
}: SegmentedProps<T>) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const itemsRef = useRef(new Map<string, HTMLButtonElement>());
  const [box, setBox] = useState<Box | null>(null);
  // Transitions stay off until the first measurement lands, so the pill appears
  // in place on mount instead of sliding in from x=0.
  const [ready, setReady] = useState(false);

  const measure = useCallback(() => {
    const root = rootRef.current;
    const el = itemsRef.current.get(value);
    if (!root || !el) return;
    const rr = root.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    const left = er.left - rr.left - root.clientLeft;
    const width = er.width;
    setBox((prev) =>
      prev && Math.abs(prev.left - left) < 0.5 && Math.abs(prev.width - width) < 0.5
        ? prev
        : {left, width}
    );
  }, [value]);

  // Layout effect: the pill must already sit on the selected segment in the
  // same paint that renders the new selection.
  useLayoutEffect(() => {
    measure();
  }, [measure, options.length, size]);

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const root = rootRef.current;
    if (!root) return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(root);
    for (const el of itemsRef.current.values()) observer.observe(el);
    return () => observer.disconnect();
  }, [measure, options.length]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div
      ref={rootRef}
      className={[styles.segmented, styles[size], className ?? ''].filter(Boolean).join(' ')}
      style={style}
      role="tablist"
      aria-label={ariaLabel}
    >
      {box ? (
        <span
          className={[styles.indicator, ready ? styles.ready : ''].filter(Boolean).join(' ')}
          style={{transform: `translate3d(${box.left}px, 0, 0)`, width: `${box.width}px`}}
          aria-hidden
        />
      ) : null}
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => {
              if (el) itemsRef.current.set(option.value, el);
              else itemsRef.current.delete(option.value);
            }}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={option.disabled}
            className={[styles.item, active ? styles.active : ''].filter(Boolean).join(' ')}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
