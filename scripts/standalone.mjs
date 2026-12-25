// Run after npm run build, only for a separate Cloudflare Workers + D1 deployment.
import { readFile, writeFile } from 'node:fs/promises';
const dir = new URL('../dist/server/', import.meta.url);
const config = JSON.parse(await readFile(new URL('wrangler.json', dir), 'utf8'));
const database_id = process.env.CALENDAR_D1_ID;
if (!database_id || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(database_id)) {
  throw new Error('Set CALENDAR_D1_ID to the UUID of the standalone spreadcalendar D1 database.');
}
config.name = config.topLevelName = 'spreadcalendar';
config.d1_databases = [{ binding:'DB', database_name:'spreadcalendar', database_id, migrations_dir:'../../drizzle' }];
config.workers_dev = true;
await writeFile(new URL('standalone.json', dir), JSON.stringify(config,null,2));
