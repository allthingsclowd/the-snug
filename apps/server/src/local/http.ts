/** Small HTTP helpers the web server and the test panel share. */
import type { IncomingMessage, ServerResponse } from 'node:http';

export function json(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body ?? null));
}

export async function readBody(req: IncomingMessage, limit = 16_384): Promise<unknown> {
  if (req.method !== 'POST') return null;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > limit) throw new Error('Too big');
    chunks.push(chunk);
  }
  if (!size) return null;
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export const headersOf = (req: IncomingMessage): Record<string, string | undefined> =>
  Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k, Array.isArray(v) ? v.join(', ') : v]));

/** The address asked for, or null when it isn't one: `GET //` is enough to make `new URL` throw. */
export function urlOf(req: IncomingMessage): URL | null {
  try {
    return new URL(req.url ?? '/', 'http://local');
  } catch {
    return null;
  }
}
