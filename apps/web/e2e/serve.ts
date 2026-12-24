/** A fresh Snug for the browser tests: nothing kept on disk, test panel on. */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startLocal } from '../../server/src/local/server.ts';

const web = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
await startLocal({ data: ':memory:', port: Number(process.argv[2] ?? 8095), host: '127.0.0.1', web, testPanel: true });
console.log('ready');
