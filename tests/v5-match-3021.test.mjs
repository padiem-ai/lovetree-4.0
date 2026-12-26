// #3021 7번(동생 데이터 변경 목록 v1 — 닮은 러비 매칭): 매칭 참여 동의·매칭에 쓸 트리 고르기(동의 칸만 먼저).
// 저장·읽기만 시험한다 — 매칭 계산·결과 API 는 구조가 바뀔 수 있어 만들지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startV5Server } from './helpers/v5-server-2840.mjs';
import { ACCOUNT_USER_TABLES } from '../server/db/account-postgres.js';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const cookie = who => [...who.jar].map(([k, v]) => `${k}=${v}`).join('; ');
async function boot(origin) {
  const jar = new Map();
  const fetchAs = (path, init = {}) => fetch(new URL(path, origin), { ...init, headers: { ...(init.headers || {}), cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } });
  const login = async (as = '') => {
    const res = await fetch(new URL('/auth/login?next=%2Fv5%2F' + (as ? '&as=' + as : ''), origin), { redirect: 'manual' });
    const set = res.headers.getSetCookie?.() || [];
    for (const line of set) { const [pair] = line.split(';'); const [k, v] = pair.split('='); if (v) jar.set(k, v); }
  };
  return { jar, fetchAs, login };
}
const put = (who, path, body) => who.fetchAs(path, { method: 'PUT', headers: { 'content-type': 'application/json', origin: new URL(who.origin).origin }, body: JSON.stringify(body) });
const moment = (key, extra = {}) => ({ id: key, url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: '영상', startSeconds: 3, endSeconds: 9, note: '비밀 메모', emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: '2026-12-20T00:00:00.000Z', parentId: null, ...extra });
const treeOf = (id, moments) => ({ id, subject: '나', title: '트리 ' + id, openView: 'book', coverMomentId: '', coverDesign: '', inbox: false, createdAt: '2026-12-20T00:00:00.000Z', updatedAt: '2026-12-20T00:00:00.000Z', moments });

async function withServer(fn, options = {}) {
  const server = await startV5Server({ root: ROOT + 'public', handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' }, ...options });
  const a = await boot(server.origin); a.origin = server.origin; await a.login();
  const b = await boot(server.origin); b.origin = server.origin; await b.login('subject-b');
  const guest = await boot(server.origin); guest.origin = server.origin;
  try { await fn({ server, a, b, guest }); } finally { await server.close(); }
}
const seedTrees = async (who, subject, trees) => {
  const ws = await who.fetchAs('/api/workspace');
  const revision = Number((await ws.json())?.revision) || 0;
  const res = await who.fetchAs('/api/workspace', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', origin: who.origin },
    body: JSON.stringify({ expectedRevision: revision, clientKey: 'seed-match-' + revision, expectedSubject: subject, trees: { upsert: trees, remove: [] } })
  });
  assert.equal(res.status, 200, '시험 트리 저장');
};

test('#3021 7번 닮은 러비 매칭: 참여 동의는 기본 꺼짐·본인만 읽고 쓴다(401·403), 공개한 내 트리만 남고 비공개 트리는 빠진다', async () => withServer(async ({ server, a, b, guest }) => {
  // 비로그인 401 · Origin 없는 쓰기 403.
  assert.equal((await guest.fetchAs('/api/v5/match-prefs')).status, 401, '비로그인 읽기 401');
  assert.equal((await guest.fetchAs('/api/v5/match-prefs', { method: 'PUT', headers: { 'content-type': 'application/json', origin: guest.origin }, body: JSON.stringify({ matchOn: true }) })).status, 401, '비로그인 쓰기 401');
  const noOrigin = await fetch(new URL('/api/v5/match-prefs', a.origin), { method: 'PUT', headers: { 'content-type': 'application/json', cookie: cookie(a) }, body: JSON.stringify({ matchOn: true }) });
  assert.equal(noOrigin.status, 403, 'Origin 403');
  // 기본은 꺼짐·빈 목록.
  assert.deepEqual(await (await a.fetchAs('/api/v5/match-prefs')).json(), { matchOn: false, treeIds: [] }, '기본 꺼짐');
  // 값 모양 검사.
  assert.equal((await put(a, '/api/v5/match-prefs', { matchOn: 'yes' })).status, 400, '동의 값은 참·거짓만');
  assert.equal((await put(a, '/api/v5/match-prefs', { treeIds: 'treeOpen' })).status, 400, '트리 목록은 배열만');
  assert.equal((await put(a, '/api/v5/match-prefs', { treeIds: ['bad id!'] })).status, 400, '트리 번호 형식 400');
  assert.equal((await put(a, '/api/v5/match-prefs', { other: 1 })).status, 400, '모르는 칸 400');
  // a 의 트리 둘: treeOpen 은 공개, treeLock 은 비공개. 메모도 들어 있다.
  await seedTrees(a, 'subject-a', [treeOf('treeOpen', [moment('momOpen')]), treeOf('treeLock', [moment('momLock')])]);
  await server.visibilityRepo.set({ productId: 'lovetree', subjectId: 'subject-a', treeId: 'treeOpen', visibility: 'public' });
  // 동의 켜기 + 트리 고르기: 공개한 내 트리만 남는다(비공개·남의·없는 번호는 조용히 빠진다).
  const saved = await put(a, '/api/v5/match-prefs', { matchOn: true, treeIds: ['treeOpen', 'treeLock', 'not-mine'] });
  assert.equal(saved.status, 200);
  assert.deepEqual(await saved.json(), { matchOn: true, treeIds: ['treeOpen'] }, '공개한 내 트리만 남는다');
  assert.deepEqual(await (await a.fetchAs('/api/v5/match-prefs')).json(), { matchOn: true, treeIds: ['treeOpen'] }, '저장한 값이 그대로 읽힌다');
  // 메모 내용은 매칭 값에 저장하지 않는다(트리 번호만).
  const stored = server.consentsRepo.all();
  assert.equal(JSON.stringify(stored).includes('비밀 메모'), false, '메모 내용을 매칭 값에 저장하지 않는다');
  assert.equal(JSON.stringify(stored).includes('treeLock'), false, '비공개 트리 번호는 저장하지 않는다');
  // 매칭 대상 목록(동의한 계정만): 켠 동안 들어가고, 끄면 빠진다.
  let list = await server.consentsRepo.listMatchable({ productId: 'lovetree' });
  assert.deepEqual(list, [{ subjectId: 'subject-a', treeIds: ['treeOpen'] }], '동의한 계정만 매칭 대상 목록에 있다');
  // 남(b)의 동의는 따로다 — a 의 동의를 읽거나 바꿀 길이 없다.
  assert.deepEqual(await (await b.fetchAs('/api/v5/match-prefs')).json(), { matchOn: false, treeIds: [] }, '남의 동의는 기본 꺼짐 그대로');
  // 공개 범위만 바꾸기: 트리 목록은 그대로.
  assert.deepEqual(await (await put(a, '/api/v5/match-prefs', { matchOn: false })).json(), { matchOn: false, treeIds: ['treeOpen'] }, '끄면 동의만 꺼진다');
  list = await server.consentsRepo.listMatchable({ productId: 'lovetree' });
  assert.deepEqual(list, [], '매칭 동의를 끄면 목록에서 빠진다');
  // 다시 켜고 트리를 비공개로 돌리면 읽을 때 빠진다.
  await put(a, '/api/v5/match-prefs', { matchOn: true });
  assert.deepEqual(await (await a.fetchAs('/api/v5/match-prefs')).json(), { matchOn: true, treeIds: ['treeOpen'] }, '고른 트리 목록은 남아 있다');
  await server.visibilityRepo.set({ productId: 'lovetree', subjectId: 'subject-a', treeId: 'treeOpen', visibility: 'private' });
  assert.deepEqual(await (await a.fetchAs('/api/v5/match-prefs')).json(), { matchOn: true, treeIds: [] }, '비공개로 돌린 트리는 매칭에 쓰지 않는다');
  list = await server.consentsRepo.listMatchable({ productId: 'lovetree' });
  assert.deepEqual(list, [{ subjectId: 'subject-a', treeIds: ['treeOpen'] }], '저장된 줄은 남고 읽을 때 공개 트리만 쓴다');
}));

test('#3021 5·6·7번 탈퇴 정리: 새 표 넷이 탈퇴 정리 목록과 스키마에 함께 있다', () => {
  const schema = readFileSync(new URL('../server/db/schema.sql', import.meta.url), 'utf8');
  const tables = ['lovetree_v5_country_consents', 'lovetree_v5_cups', 'lovetree_v5_cup_plays', 'lovetree_v5_match_prefs'];
  for (const table of tables) {
    assert.ok(ACCOUNT_USER_TABLES.some(entry => entry.table === table && entry.where === 'subject_id = $2'), '탈퇴 정리 목록에 ' + table + ' 이 있다');
    assert.ok(schema.includes('CREATE TABLE IF NOT EXISTS ' + table), '스키마에 ' + table + ' 이 있다');
  }
  // 자식(참여 기록)을 먼저 지우도록 순서가 맞다.
  const order = ACCOUNT_USER_TABLES.map(entry => entry.table);
  assert.ok(order.indexOf('lovetree_v5_cup_plays') < order.indexOf('lovetree_v5_cups'), '참여 기록을 월드컵보다 먼저 지운다');
});

// ── 실제 PostgreSQL 시험: 7번 마이그레이션(매칭 참여 동의 표) ────────────────
const url = process.env.LOVETREE_TEST_DATABASE_URL || '';
test('#3021 7번 마이그레이션: 두 번 적용해도 같고 트리 목록 모양 제약이 맞으며 되돌린 뒤 다시 적용되고, 작업공간을 지우면 함께 지워진다', { skip: url ? false : 'isolated PostgreSQL test database is not configured' }, async () => {
  const { randomUUID } = await import('node:crypto');
  const { readFile } = await import('node:fs/promises');
  const { createPool } = await import('../server/db/postgres.js');
  const { assertIsolatedTestDatabase } = await import('../server/testing/isolated-test-database.js');
  const client = await createPool(url);
  const schema = 'v5match_' + randomUUID().replaceAll('-', '');
  const migration = await readFile(new URL('../server/db/migrations/v5-match-261221.sql', import.meta.url), 'utf8');
  const rollback = await readFile(new URL('../server/db/rollbacks/v5-match-261221-rollback.sql', import.meta.url), 'utf8');
  try {
    await assertIsolatedTestDatabase(client);
    await client.query(`CREATE SCHEMA ${schema}`);
    await client.query(`SET search_path TO ${schema}`);
    await client.query('CREATE TABLE lovetree_workspaces (product_id text NOT NULL, subject_id text NOT NULL, PRIMARY KEY (product_id, subject_id))');
    await client.query(migration);
    await client.query(migration);
    const cols = (await client.query("SELECT column_name, is_nullable, column_default FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'lovetree_v5_match_prefs' ORDER BY ordinal_position", [schema])).rows;
    assert.deepEqual(cols.map(r => r.column_name), ['product_id', 'subject_id', 'match_on', 'tree_ids', 'created_at', 'updated_at']);
    assert.equal(cols.find(r => r.column_name === 'match_on').column_default, 'false', '매칭 동의 기본은 꺼짐');
    assert.equal(cols.find(r => r.column_name === 'tree_ids').column_default, "'[]'::jsonb", '트리 목록 기본은 빈 배열');
    await client.query("INSERT INTO lovetree_workspaces (product_id, subject_id) VALUES ('lovetree', 's'), ('lovetree', 't')");
    // 기본값만 넣으면 꺼짐·빈 목록.
    await client.query("INSERT INTO lovetree_v5_match_prefs (product_id, subject_id) VALUES ('lovetree', 's')");
    const row = (await client.query("SELECT match_on, tree_ids FROM lovetree_v5_match_prefs WHERE subject_id = 's'")).rows[0];
    assert.deepEqual([row.match_on, row.tree_ids], [false, []]);
    // 모양 제약: 배열이 아니거나 50개를 넘으면 거부된다.
    await assert.rejects(client.query("INSERT INTO lovetree_v5_match_prefs (product_id, subject_id, tree_ids) VALUES ('lovetree', 'bad1', '\"treeA\"'::jsonb)"), /lovetree_v5_match_prefs_trees_shape/);
    await client.query("INSERT INTO lovetree_v5_match_prefs (product_id, subject_id, match_on, tree_ids) VALUES ('lovetree', 't', true, $1::jsonb)", [JSON.stringify(Array.from({ length: 51 }, (_, i) => 'tree' + i))]).then(
      () => assert.fail('51개는 거부되어야 한다'),
      error => assert.match(String(error.message), /lovetree_v5_match_prefs_trees_shape/)
    );
    await client.query("UPDATE lovetree_v5_match_prefs SET match_on = true, tree_ids = '[\"treeOpen\"]'::jsonb WHERE product_id = 'lovetree' AND subject_id = 's'");
    assert.equal((await client.query("SELECT count(*)::int AS n FROM lovetree_v5_match_prefs WHERE match_on = true")).rows[0].n, 1);
    // 탈퇴(작업공간 삭제) 때 함께 지워진다.
    await client.query("DELETE FROM lovetree_workspaces WHERE product_id = 'lovetree' AND subject_id = 's'");
    assert.equal((await client.query("SELECT count(*)::int AS n FROM lovetree_v5_match_prefs WHERE subject_id = 's'")).rows[0].n, 0, '작업공간을 지우면 매칭 동의도 함께 지워진다');
    await client.query(rollback);
    await client.query(rollback); // 두 번 실행해도 안전하다
    assert.equal((await client.query("SELECT to_regclass($1) AS t", [schema + '.lovetree_v5_match_prefs'])).rows[0].t, null);
    await client.query(migration);
    assert.equal((await client.query("SELECT to_regclass($1) AS t", [schema + '.lovetree_v5_match_prefs'])).rows[0].t !== null, true);
  } finally {
    try { await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); } catch {}
    await client.end?.();
  }
});
