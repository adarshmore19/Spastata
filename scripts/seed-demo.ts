import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';

/**
 * Deterministic CLI wrapper for idempotent Supabase PostgreSQL demo seeding and safe resets.
 * Usage:
 *   npm run seed:demo
 *   npm run reset:demo
 */
async function main() {
  const isReset = process.argv.includes('--reset');
  const rootDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

  const server = await createServer({
    root: rootDir,
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'silent',
  });

  try {
    const mod = await server.ssrLoadModule('/api/_demoStore.ts');
    const result = await mod.runDemoDatabaseSeedOrReset({ reset: isReset });
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await server.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
