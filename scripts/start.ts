/**
 * `npm start`: builds the app if needed, starts The Snug on this Mac's Wi-Fi address, and prints the link and a QR
 * code for phones. `npm run dev` rebuilds first every time.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { startLocal } from '../apps/server/src/local/server.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const web = join(root, 'apps/web');
const dist = join(web, 'dist');
const port = Number(process.env.PORT ?? 8080);

function newest(dir: string): number {
  let t = 0;
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name === 'dist-solo') continue;
    const p = join(dir, name);
    const s = statSync(p);
    t = Math.max(t, s.isDirectory() ? newest(p) : s.mtimeMs);
  }
  return t;
}

const sources = Math.max(newest(join(web, 'src')), newest(join(root, 'packages')));
if (process.argv.includes('--dev') || !existsSync(join(dist, 'index.html')) || statSync(join(dist, 'index.html')).mtimeMs < sources) {
  console.log('Building the app…');
  execFileSync('npm', ['run', 'build', '--workspace=@snug/web'], { cwd: root, stdio: 'inherit' });
}

/** The address phones on the same Wi-Fi can reach. */
function wifiAddress(): string {
  const all = networkInterfaces();
  const order = ['en0', 'en1', ...Object.keys(all)];
  for (const name of order) {
    for (const a of all[name] ?? []) if (a.family === 'IPv4' && !a.internal) return a.address;
  }
  return 'localhost';
}

const server = await startLocal({ data: process.env.SNUG_DATA ?? join(root, 'data'), port, host: '0.0.0.0', web: dist, testPanel: true });
const base = `http://${wifiAddress()}:${server.port}`;

console.log('\nThe Snug is open.\n');
if (server.ownerSecret) {
  const link = `${base}/#/join/${server.ownerSecret}`;
  console.log('First time: open this link on your own phone (on this Wi-Fi) and tap "Sit down". It works once.\n');
  console.log(await QRCode.toString(link, { type: 'terminal', small: true }));
  console.log(`  ${link}\n`);
} else {
  console.log(`Phones on this Wi-Fi: ${base}\n`);
  console.log(await QRCode.toString(base, { type: 'terminal', small: true }));
}
console.log(`Test panel (this Mac only): http://localhost:${server.port}/test`);
console.log('Messages are not locked end to end yet. Plain Wi-Fi only: no microphone until HTTPS.\n');
console.log('Press Ctrl+C to stop.');

const stop = async () => {
  await server.close();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
