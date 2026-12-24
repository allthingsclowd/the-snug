/** Time left on an invite, counting down. */
import { useEffect, useState } from 'react';

/** Milliseconds left now, given what was left when the server said so. The phone's own clock may be wrong, but it ticks. */
export function useLeft(left: number): number {
  const [end, setEnd] = useState(() => Date.now() + left);
  const [now, setNow] = useState(Date.now);
  useEffect(() => { setEnd(Date.now() + left); setNow(Date.now()); }, [left]);
  const over = now >= end;
  useEffect(() => {
    if (over) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [over, end]);
  return Math.max(0, end - now);
}

const DAY = 86_400_000;
export function inWords(ms: number): string {
  if (ms >= 2 * DAY) return `${Math.floor(ms / DAY)} days`;
  if (ms >= 3_600_000) return `${Math.round(ms / 3_600_000)} hours`;
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** "3:12 left", or `over` once there is none. */
export function Left({ left, over = 'Ran out' }: { left: number; over?: string }) {
  const ms = useLeft(left);
  return <span className="left" role="timer">{ms > 0 ? `${inWords(ms)} left` : over}</span>;
}
