/** Range slider on the Forge 2px track with an ember fill up to the thumb. */
import type {CSSProperties} from 'react';
import styles from './slider.module.css';

export interface SliderProps {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
  ariaLabel: string;
  disabled?: boolean;
}

export function Slider({
  value,
  min = 0,
  max = 100,
  step = 1,
  onChange,
  ariaLabel,
  disabled = false,
}: SliderProps) {
  const span = max - min;
  const ratio = span > 0 ? Math.min(1, Math.max(0, (value - min) / span)) : 0;
  return (
    <input
      className={styles.slider}
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      disabled={disabled}
      aria-label={ariaLabel}
      onChange={(e) => onChange(Number(e.target.value))}
      // The fill is a gradient stop, so it has to ride the value inline; it
      // tracks the thumb 1:1 and never needs interpolating.
      style={{'--fill': `${ratio * 100}%`} as CSSProperties}
    />
  );
}
