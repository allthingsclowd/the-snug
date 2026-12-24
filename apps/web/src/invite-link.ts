/**
 * The secret in whatever someone pasted: the link, the whole message it came in, or the end of the link by itself.
 * Some apps copy a link with its # as %23.
 * Null if there's no invite in it. Only the secret is taken, so a pasted link can never lead to another website.
 */
export function secretIn(pasted: string): string | null {
  return /(?:#|%23)(?:\/|%2F)(?:join|link)(?:\/|%2F)([\w-]{20,200})/i.exec(pasted)?.[1] ?? /^\s*([\w-]{20,200})\s*$/.exec(pasted)?.[1] ?? null;
}
