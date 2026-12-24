/** `node scripts/backup.ts [name]`: copies the database in $SNUG_DATA. systemd runs it each night on the server. */
import { backUp } from '../apps/server/src/local/backup.ts';

const data = process.env.SNUG_DATA;
const name = process.argv[2];
if (!data || (name && !/^[\w-]{1,40}$/.test(name))) {
  console.error('Usage: SNUG_DATA=<folder> node scripts/backup.ts [name]');
  process.exit(1);
}
console.log(`Copied to ${backUp(data, name ? { name } : {})}`);
