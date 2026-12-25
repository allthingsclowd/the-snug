/**
 * What phones in a voice chat may ask for help with finding each other. Whoever runs the server chooses it; with nothing
 * chosen, only phones on the same network, or with nothing in between them, can connect.
 */
import { createHmac } from 'node:crypto';
import type { IceServer } from '../core/ports.ts';

export interface ConnectHelp {
  /** Servers that tell a phone which address the internet sees it at: "stun:stun.example:3478". */
  stun?: string[];
  /** Relays, which pass the sealed sound on when two phones can't reach each other: "turns:turn.example:443?transport=tcp". */
  relay?: string[];
  /** Shared with the relay (coturn's `static-auth-secret`), and never sent to a phone. */
  relaySecret?: string;
}

/** How long a phone may go on using a relay. Longer than a night's cards. */
const LASTS = 12 * 3_600_000;

const STUN = /^stuns?:[\w.-]+(?::(?<port>\d+))?$/;
const RELAY = /^turns?:[\w.-]+(?::(?<port>\d+))?(?:\?transport=(?:udp|tcp))?$/;
/** A phone given one it can't use won't make any connection at all, even to a phone beside it. */
const check = (urls: string[], shape: RegExp): string[] => {
  for (const url of urls) {
    const found = shape.exec(url);
    const port = Number(found?.groups?.port ?? 3478);
    if (!found || port < 1 || port > 65_535) throw new Error(`Not an address phones can use: ${url}`);
  }
  return urls;
};

/** Throws at once if any of it is no good, and not in the middle of somebody's evening. */
export function iceServers({ stun = [], relay = [], relaySecret }: ConnectHelp): (now: number) => IceServer[] {
  const found: IceServer[] = stun.length ? [{ urls: check(stun, STUN) }] : [];
  if (!relay.length) return () => found;
  if (!relaySecret) throw new Error('A relay needs the secret it shares with this server');
  const urls = check(relay, RELAY);
  return (now) => {
    // How coturn lets people in without a list of them: the name is when it stops working, and the password is that name
    // signed with the secret.
    const username = `${Math.floor((now + LASTS) / 1000)}:snug`;
    return [...found, { urls, username, credential: createHmac('sha1', relaySecret).update(username).digest('base64') }];
  };
}
