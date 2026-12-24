/** The coach's recordings: MP3 files from one folder, in parts when asked, because an iPhone won't play them otherwise. */
import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { json } from './http.ts';

const NAME = /^(?:[\w-][\w.-]*\/)*[\w-][\w.-]*\.mp3$/;

/** The real file for a path under /voice/, or null. Nothing hidden, nothing outside the folder, no links out of it. */
async function find(root: string, rest: string) {
  let name: string;
  try {
    name = decodeURIComponent(rest);
  } catch {
    return null;
  }
  if (!NAME.test(name)) return null;
  try {
    const top = await realpath(root);
    const path = await realpath(join(top, name));
    if (!path.startsWith(top + sep)) return null;
    const s = await stat(path);
    return s.isFile() ? { path, size: s.size, etag: `"${s.size.toString(36)}-${Math.floor(s.mtimeMs).toString(36)}"` } : null;
  } catch {
    return null;
  }
}

/** One `bytes=` range. Null means send it all; 'past' means it starts beyond the end. */
function rangeOf(header: string | undefined, size: number): { start: number; end: number } | 'past' | null {
  const m = /^bytes=(\d{0,15})-(\d{0,15})$/.exec(header ?? '');
  if (!m || (!m[1] && !m[2])) return null;
  if (!m[1]) {
    const n = Math.min(Number(m[2]), size);
    return n === 0 ? 'past' : { start: size - n, end: size - 1 };
  }
  const start = Number(m[1]);
  const end = m[2] ? Number(m[2]) : size - 1;
  if (m[2] && end < start) return null;
  return start >= size ? 'past' : { start, end: Math.min(end, size - 1) };
}

/** Answers one request for a recording. The caller has already checked the person is signed in. */
export async function serveVoice(req: IncomingMessage, res: ServerResponse, root: string | null, rest: string): Promise<void> {
  const file = root ? await find(root, rest) : null;
  if (!file) return json(res, 404, { error: 'Not found' });
  res.setHeader('Content-Type', 'audio/mpeg');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, max-age=2592000');
  res.setHeader('ETag', file.etag);
  if (req.headers['if-none-match'] === file.etag) {
    res.statusCode = 304;
    res.end();
    return;
  }
  const whole = req.headers['if-range'] !== undefined && req.headers['if-range'] !== file.etag;
  const range = whole ? null : rangeOf(req.headers.range, file.size);
  if (range === 'past') {
    res.statusCode = 416;
    res.setHeader('Content-Range', `bytes */${file.size}`);
    res.end();
    return;
  }
  const { start, end } = range ?? { start: 0, end: file.size - 1 };
  if (range) {
    res.statusCode = 206;
    res.setHeader('Content-Range', `bytes ${start}-${end}/${file.size}`);
  }
  res.setHeader('Content-Length', end - start + 1);
  if (req.method === 'HEAD' || file.size === 0) {
    res.end();
    return;
  }
  try {
    await pipeline(createReadStream(file.path, { start, end }), res);
  } catch {
    // The phone hung up part way, as they do when skipping. Nothing to answer.
    res.destroy();
  }
}
