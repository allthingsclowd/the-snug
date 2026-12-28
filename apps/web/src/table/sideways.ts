/** Whether the table is laid out side by side, as on an iPad held sideways, with your cards to its right. */
import { useSyncExternalStore } from 'react';

/** The same as in styles.css, under "An iPad held sideways". A phone on its side isn't tall enough for it. */
const query = () => window.matchMedia('(min-width: 900px) and (min-height: 560px) and (orientation: landscape)');

const listen = (changed: () => void) => {
  const q = query();
  q.addEventListener('change', changed);
  return () => q.removeEventListener('change', changed);
};

export const useSideways = (): boolean => useSyncExternalStore(listen, () => query().matches);
