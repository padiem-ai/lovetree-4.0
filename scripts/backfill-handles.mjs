import { fileURLToPath } from 'node:url';
import { createPool } from '../server/db/postgres.js';
import { createHandleRepo } from '../server/db/handles-postgres.js';
import { backfillHandles } from '../server/handles.js';

// 기존 회원 공개 아이디 백필 — 2026-11-30 대표 결정.
//  · 기본은 미리보기(만들지 않음): 남은 계정 수만 센다.
//  · --apply 로 한 번에 채운다. 이미 핸들이 있는 계정은 건너뛰므로 중간에 멈춰도 다시 실행하면 이어진다.
//  · 출력에는 계정 식별자를 남기지 않는다(만든 수·충돌 수만).
//  · 운영 실행은 CTO가 정한다. 이 스크립트는 시험과 준비까지만 맡는다.
const PRODUCT_ID = String(process.env.LOVETREE_PRODUCT_ID || 'lovetree-4-1').trim();

function readLimit(argv) {
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === '--limit') return Number(argv[index + 1]);
    if (value.startsWith('--limit=')) return Number(value.slice('--limit='.length));
  }
  return 0;
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  const url = String(env.LOVETREE_DATABASE_URL || '').trim();
  if (!url) {
    console.error('LOVETREE_DATABASE_URL_MISSING');
    return false;
  }
  const apply = argv.includes('--apply');
  const limit = readLimit(argv);
  const pool = await createPool(url);
  try {
    const result = await backfillHandles({
      repo: createHandleRepo(pool),
      productId: PRODUCT_ID,
      apply,
      limit
    });
    console.log(JSON.stringify({
      mode: apply ? 'apply' : 'preview',
      checked: result.checked,
      created: result.created,
      collisions: result.collisions
    }));
    return true;
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().then(ok => { if (!ok) process.exitCode = 1; }).catch(error => {
    console.error('HANDLE_BACKFILL_FAILED', error?.message || String(error));
    process.exitCode = 1;
  });
}
