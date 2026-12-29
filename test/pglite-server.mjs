// Runs an in-memory Postgres with every migration applied, and prints the port
// it listens on. It is a process of its own because PGlite loads its files with
// dynamic imports, which Jest's sandbox doesn't support. See test-database.ts.
import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const migrations = new URL('../prisma/migrations/', import.meta.url);

const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

// Don't outlive the test run, even if it is killed.
process.stdin.resume();
process.stdin.on('end', () => process.exit());

const db = await PGlite.create();
const names = readdirSync(migrations, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();
for (const name of names) {
  await db.exec(
    readFileSync(new URL(`${name}/migration.sql`, migrations), 'utf8'),
  );
}

const port = await freePort();
await new PGLiteSocketServer({ db, host: '127.0.0.1', port }).start();
console.log(`port=${port}`);
