import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

/**
 * Start an empty, throwaway Postgres for tests of raw SQL, which a mocked
 * client can't check. It never reads DATABASE_URL, so it can't reach a real
 * database.
 */
export async function startTestDatabase() {
  const server = spawn(
    process.execPath,
    [join(__dirname, 'pglite-server.mjs')],
    { stdio: ['pipe', 'pipe', 'pipe'] },
  );

  const port = await new Promise<number>((resolve, reject) => {
    let output = '';
    let errors = '';
    server.stderr.on('data', (chunk) => (errors += chunk));
    server.stdout.on('data', (chunk) => {
      output += chunk;
      const match = /port=(\d+)\n/.exec(output);
      if (match) {
        resolve(Number(match[1]));
      }
    });
    server.once('error', reject);
    server.once('exit', (code) =>
      reject(new Error(`test database exited with ${code}: ${errors}`)),
    );
  });

  const prisma = new PrismaClient({
    // PGlite serves one connection at a time.
    adapter: new PrismaPg({
      connectionString: `postgresql://postgres:postgres@127.0.0.1:${port}/postgres`,
      max: 1,
    }),
  });

  return {
    prisma,
    async stop() {
      await prisma.$disconnect();
      const exited = new Promise((resolve) => server.once('exit', resolve));
      server.kill();
      await exited;
    },
  };
}
