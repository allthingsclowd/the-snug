/**
 * The Snug on a public server, behind a proxy that does HTTPS and passes requests on: Caddy on the same machine, or
 * Traefik in a Kubernetes cluster.
 * There is no test panel. Everything it needs comes from the environment:
 *
 *   SNUG_URL   the https address people use, such as https://cards.example (required)
 *   SNUG_DATA  the folder for the database (required)
 *   PORT       where the proxy finds it (8080 if not set)
 *   SNUG_LISTEN   the address to listen on (127.0.0.1, this machine only, if not set)
 *   SNUG_PROXIES  proxies on other machines to believe about who is calling, such as 10.244.0.0/16
 *   SNUG_WEB   the built app (apps/web/dist if not set)
 *   SNUG_STUN  servers that help phones in a voice chat find each other, such as stun:stun.example:3478 (none if not set)
 *   SNUG_RELAY, SNUG_RELAY_SECRET  a relay for phones that can't reach each other, such as turns:turn.example:443?transport=tcp,
 *              and the secret it shares with this server
 *
 * Until somebody owns this server, each start writes a fresh one-time owner link to `owner-link` in the data folder,
 * readable by this server's own user and root. The link never goes to the log, which others may read.
 */
import { chmodSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { report } from '../apps/server/src/core/errors.ts';
import { trustedProxies } from '../apps/server/src/local/guard.ts';
import { iceServers } from '../apps/server/src/local/ice.ts';
import { startLocal } from '../apps/server/src/local/server.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function refuse(why: string): never {
  console.error(`The Snug did not start: ${why}`);
  process.exit(1);
}

// A fault nobody caught: say what kind, without anything personal, and let systemd start a clean copy.
for (const kind of ['uncaughtException', 'unhandledRejection'] as const) {
  process.on(kind, (error: unknown) => {
    report('stopping after a fault', error);
    process.exit(1);
  });
}

const given = process.env.SNUG_URL ?? '';
const site = URL.canParse(given) ? new URL(given) : null;
if (!site || site.protocol !== 'https:') refuse('SNUG_URL must be the https:// address people use');
if (site.pathname !== '/' || site.search || site.hash || site.username) refuse('SNUG_URL must be only https:// and a name');
const data = process.env.SNUG_DATA || refuse('SNUG_DATA must name the folder for the database');
const port = Number(process.env.PORT ?? 8080);
if (!Number.isInteger(port) || port < 0 || port > 65_535) refuse('PORT must be a number');
const web = process.env.SNUG_WEB || join(root, 'apps/web/dist');
if (!existsSync(join(web, 'index.html'))) refuse('the app has not been built (npm run build)');

const host = process.env.SNUG_LISTEN || '127.0.0.1';
if (!isIP(host)) refuse('SNUG_LISTEN must be an IP address');
const proxies = process.env.SNUG_PROXIES ?? '';
try {
  trustedProxies(proxies);
} catch (error) {
  refuse(`SNUG_PROXIES: ${(error as Error).message}`);
}

const list = (given = '') => given.split(',').map((x) => x.trim()).filter(Boolean);
const connectHelp = { stun: list(process.env.SNUG_STUN), relay: list(process.env.SNUG_RELAY), relaySecret: process.env.SNUG_RELAY_SECRET };
try {
  iceServers(connectHelp, 0);
} catch (error) {
  refuse(`SNUG_STUN or SNUG_RELAY: ${(error as Error).message}`);
}

const server = await startLocal({ data, port, host, proxies, web, voice: join(root, 'apps/web/voice'), testPanel: false, publicUrl: site.origin, connectHelp });

const linkFile = join(data, 'owner-link');
rmSync(linkFile, { force: true });
if (server.ownerSecret) {
  writeFileSync(linkFile, `${site.origin}/#/join/${server.ownerSecret}\n`, { mode: 0o600 });
  chmodSync(linkFile, 0o600);
  console.log(`Nobody owns this server yet. The one-time owner link is in ${linkFile}.`);
}
console.log(`The Snug is open on ${host}:${server.port} for ${site.origin}`);

let stopping = false;
const stop = async () => {
  if (stopping) return;
  stopping = true;
  await server.close();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
