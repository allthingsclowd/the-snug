/** A sheet over the table for things that would otherwise make the game scroll. Escape or Close puts it away. */
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog ref={ref} className="sheet panel" aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <div className="row sheet-head">
        <h2>{title}</h2>
        <button type="button" onClick={onClose}>Close</button>
      </div>
      {children}
    </dialog>
  );
}
