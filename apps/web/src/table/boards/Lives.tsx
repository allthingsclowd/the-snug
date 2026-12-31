/** Lives left, as hearts, for the games where the last one left wins. */
export function Lives({ left, most }: { left: number; most: number }) {
  return (
    <span className="lives">
      <span aria-hidden="true">{'♥'.repeat(left)}<span className="gone">{'♡'.repeat(most - left)}</span></span>
      <span className="sr-only">{left === 1 ? '1 life' : `${left} lives`}</span>
    </span>
  );
}
