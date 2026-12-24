/** Who is really calling, and how often: what the server checks before anything else when it faces the internet. */
import type { IncomingMessage } from 'node:http';
import { BlockList, isIP } from 'node:net';

export const fromLoopback = (req: IncomingMessage): boolean => {
  const ip = req.socket.remoteAddress ?? '';
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
};

const last = (header: string | string[] | undefined): string => String(header ?? '').split(',').at(-1)!.trim();
const plain = (ip: string): string => ip.replace(/^::ffff:/, '');

/**
 * The proxies whose word is taken for who is calling and how: always this machine's own, and any ranges given as
 * "10.244.0.0/16, 192.168.1.10/32". Anybody else can write what they like in those headers and is not believed.
 */
export function trustedProxies(ranges = ''): (ip: string) => boolean {
  const list = new BlockList();
  list.addSubnet('127.0.0.0', 8, 'ipv4');
  list.addAddress('::1', 'ipv6');
  for (const range of ranges.split(',').map((r) => r.trim()).filter(Boolean)) {
    const [ip = '', bits = ''] = range.split('/');
    const kind = isIP(ip);
    const n = Number(bits);
    // 0 bits is the whole internet: never what anyone means.
    if (!kind || !/^\d{1,3}$/.test(bits) || n < 8 || n > (kind === 4 ? 32 : 128)) throw new Error(`Not a range of addresses: ${range}`);
    list.addSubnet(ip, n, kind === 4 ? 'ipv4' : 'ipv6');
  }
  return (ip) => {
    const a = plain(ip);
    const kind = isIP(a);
    return kind !== 0 && list.check(a, kind === 4 ? 'ipv4' : 'ipv6');
  };
}
const loopbackOnly = trustedProxies();

/** Came over HTTPS: straight to this server over TLS, or through a trusted proxy that says so. */
export function overTls(req: IncomingMessage, trusted = loopbackOnly): boolean {
  if ((req.socket as { encrypted?: boolean }).encrypted === true) return true;
  return trusted(req.socket.remoteAddress ?? '') && last(req.headers['x-forwarded-proto']) === 'https';
}

/**
 * The caller's address. Each proxy adds the address it was called from to the end of `x-forwarded-for`, so read it from
 * the end, past our own proxies: the first other address is the caller. Anything before that, the caller could have
 * written. An IPv6 home has a whole /64 to itself, so it counts as one address.
 */
export function clientAddress(req: IncomingMessage, trusted = loopbackOnly): string {
  let ip = plain(req.socket.remoteAddress || 'unknown');
  const hops = String(req.headers['x-forwarded-for'] ?? '').split(',').map((h) => plain(h.trim())).filter(Boolean);
  while (trusted(ip) && hops.length) ip = hops.pop()!;
  if (!ip.includes(':')) return ip.slice(0, 64);
  const [head = '', tail] = ip.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const full = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return full.slice(0, 4).join(':').slice(0, 64);
}

/** Allows `burst` at once and then `perMinute`, for each address. Kept in memory: a restart forgives everyone. */
export function rateLimit(burst: number, perMinute: number, now: () => number = Date.now) {
  const seen = new Map<string, { left: number; at: number }>();
  const MOST = 20_000;
  const left = (key: string): number => {
    const s = seen.get(key);
    return s ? Math.min(burst, s.left + ((now() - s.at) / 60_000) * perMinute) : burst;
  };
  return {
    /** Is there nothing left for this address? Uses nothing up. */
    spent: (key: string): boolean => left(key) < 1,
    /** Uses one up. False when there was none. */
    take(key: string): boolean {
      const n = left(key);
      seen.delete(key);
      // Never more than so many addresses remembered: the ones quiet the longest go first.
      if (seen.size >= MOST) seen.delete(seen.keys().next().value!);
      seen.set(key, { left: n < 1 ? n : n - 1, at: now() });
      return n >= 1;
    },
  };
}

/** The one public address this server answers to, and its limits. A whole family may share one home address. */
export function publicGuard(publicUrl: string) {
  const site = new URL(publicUrl);
  if (site.protocol !== 'https:') throw new Error('The public address must start with https://');
  return {
    site,
    hosts: new Set([site.host, `${site.host}:443`]),
    requests: rateLimit(1200, 600),
    invites: rateLimit(30, 5),
    signIns: rateLimit(30, 10),
  };
}
export type Guard = ReturnType<typeof publicGuard>;
