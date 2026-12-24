/** An answer to send back as it stands. Anything else that's thrown is a 500 with no detail. */
export class HttpError extends Error {
  override name = 'HttpError';
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Used for anything a person may not know exists: another group, its games, its people. */
export const notFound = (): HttpError => new HttpError(404, 'Not found');
export const forbidden = (message = 'Only the organiser can do that'): HttpError => new HttpError(403, message);
export const badRequest = (message: string): HttpError => new HttpError(400, message);
export const signedOut = (): HttpError => new HttpError(401, 'Please open your invite link again');

/** Another write got there first. The caller re-reads and tries again. */
export class Clash extends Error {
  override name = 'Clash';
}

/**
 * One short log line: what was being done, the kind of error, and where. Never the message, which can quote what
 * somebody typed, and never a stack trace. `SNUG_DEBUG=1` prints everything, for finding a fault on your own Mac.
 */
export function report(doing: string, error: unknown): void {
  if (process.env.SNUG_DEBUG === '1') return console.error(doing, error);
  const kind = error instanceof Error ? error.name : typeof error;
  const code = (error as { code?: unknown } | null)?.code;
  const at = error instanceof Error ? /([\w.-]+\.[cm]?[jt]s:\d+)(?::\d+)?\)?$/m.exec(error.stack ?? '')?.[1] : undefined;
  console.error(`${doing}: ${kind}${typeof code === 'string' ? ` ${code}` : ''}${at ? ` at ${at}` : ''}`);
}
