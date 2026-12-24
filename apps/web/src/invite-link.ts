/**
 * The secret in whatever someone pasted: the link, the whole message it came in, or the end of the link by itself.
 * Null if there's no invite in it. Only the secret is taken, so a pasted link can never lead to another website.
 */
export function secretIn(pasted: string): string | null {
  return /#\/(?:join|link)\/([\w-]{20,200})/.exec(pasted)?.[1] ?? /^\s*([\w-]{20,200})\s*$/.exec(pasted)?.[1] ?? null;
}
