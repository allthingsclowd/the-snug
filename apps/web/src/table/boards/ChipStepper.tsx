/** Choosing how many chips: fewer, a button that says exactly what will happen, more. */
import type { ReactNode } from 'react';

export function ChipStepper({ value, min, max, step = 1, busy, onChange, onSend, children }: {
  value: number;
  min: number;
  max: number;
  step?: number;
  busy: boolean;
  onChange: (value: number) => void;
  onSend: (value: number) => void;
  /** What the button says. */
  children: ReactNode;
}) {
  const by = `${step} ${step === 1 ? 'chip' : 'chips'}`;
  return (
    <div className="chip-stepper">
      <button type="button" className="less" aria-label={`${by} less`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}><span aria-hidden="true">−</span></button>
      <button type="button" className="primary" disabled={busy} onClick={() => onSend(value)}>{children}</button>
      <button type="button" className="more" aria-label={`${by} more`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}><span aria-hidden="true">+</span></button>
    </div>
  );
}
