import { fileURLToPath } from 'node:url';
import { createPool } from '../server/db/postgres.js';
import { createDiscoverProjectionRepo } from '../server/db/discover-projection-postgres.js';

export async function main(argv = process.argv.slice(2), env = process.env) {
  const url = String(env.LOVETREE_DATABASE_URL || '').trim();
  const productId = String(env.LOVETREE_PRODUCT_ID || 'lovetree-4-1').trim();
  if (!url || !productId || argv.some(arg => arg !== '--apply')) return false;
  const apply = argv.includes('--apply');
  const pool = await createPool(url);
  try {
    const counts = await createDiscoverProjectionRepo(pool).backfill({ productId, apply });
    console.log(JSON.stringify({ mode: apply ? 'apply' : 'preview', ...counts }));
    return true;
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().then(ok => {
    if (!ok) {
      console.error('DISCOVER_BACKFILL_ARGUMENTS_OR_ENV_MISSING');
      process.exitCode = 1;
    }
  }).catch(() => {
    console.error('DISCOVER_BACKFILL_FAILED');
    process.exitCode = 1;
  });
}
