#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
import { maskAccountEmail } from '../public/v41/account-email-format.mjs';

const ROLES = new Map([
  ['admin', '관리자'],
  ['ai_customer', '명예회원'],
  ['tester', '시험 계정']
]);

export function parseAccountsRecentArgs(argv) {
  const args = { limit: 20, email: null, since: null };
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i];
    const value = argv[i + 1]?.trim() ?? '';
    if (flag === '--limit') {
      if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 2_147_483_647) {
        throw new Error('--limit에는 양의 정수를 넣어 주세요.');
      }
      args.limit = Number(value);
    } else if (flag === '--email') {
      if (!/^[^@\s]+@[^@\s]+$/.test(value)) throw new Error('--email에는 찾을 메일 주소를 넣어 주세요.');
      args.email = value;
    } else if (flag === '--since') {
      const date = new Date(value);
      if (!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(value)
        || !Number.isFinite(+date) || new Date(value.slice(0, 10)).toISOString().slice(0, 10) !== value.slice(0, 10)) {
        throw new Error('--since에는 연도-월-일이나 시간대가 있는 시각을 넣어 주세요.');
      }
      args.since = date;
    } else {
      throw new Error('쓰는 법: accounts-recent.mjs [--limit 개수] [--email 메일] [--since 날짜]');
    }
  }
  return args;
}

export async function runAccountsRecent({ args, repo, productId, print }) {
  const rows = await repo.listRecent({ ...args, productId });
  print('계정 앞 12자 · 공개 아이디 · 메일 · 역할 · 처음 본 시각 · 마지막 본 시각');
  for (const row of rows) {
    print([
      row.subjectId.slice(0, 12),
      row.handle || '없음',
      maskAccountEmail(row.email) || '없음',
      ROLES.get(row.role) ?? '일반',
      row.firstSeenAt || '없음',
      row.lastSeenAt || '없음'
    ].join(' · '));
  }
  if (!rows.length) print('조건에 맞는 계정이 없어요.');
}

async function main() {
  let args;
  try {
    args = parseAccountsRecentArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  const { LOVETREE_DATABASE_URL: databaseUrl, LOVETREE_PRODUCT_ID: productId } = process.env;
  if (!databaseUrl || !productId) {
    console.error('데이터베이스 연결과 제품 설정을 확인해 주세요.');
    return 2;
  }
  const { createPool } = await import('../server/db/postgres.js');
  const { createAccountSeenRepo } = await import('../server/db/account-seen-postgres.js');
  const pool = await createPool(databaseUrl, { max: 2 });
  try {
    await runAccountsRecent({ args, repo: createAccountSeenRepo(pool), productId, print: line => console.log(line) });
    return 0;
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    process.exitCode = await main();
  } catch {
    console.error('계정 기록을 읽지 못했어요.');
    process.exitCode = 2;
  }
}
