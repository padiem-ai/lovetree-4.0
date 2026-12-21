// #3021 6번(동생 데이터 변경 목록 v1 — 취향 월드컵 작품): 월드컵·참여 기록 HTTP·권한·공개 규칙·마이그레이션.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server } from './helpers/v5-server-2840.mjs';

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
const post = (who, path, body, headers = {}) => who.fetchAs(path, { method: 'POST', headers: { 'content-type': 'application/json', origin: new URL(who.origin).origin, ...headers }, body: JSON.stringify(body) });
const put = (who, path, body) => who.fetchAs(path, { method: 'PUT', headers: { 'content-type': 'application/json', origin: new URL(who.origin).origin }, body: JSON.stringify(body) });
const del = (who, path) => who.fetchAs(path, { method: 'DELETE', headers: { origin: new URL(who.origin).origin } });

const linkCandidate = n => ({ kind: 'link', videoId: 'dQw4w9WgXc' + n, start: n, end: n + 5 });
const fourLinks = () => [linkCandidate(0), linkCandidate(1), linkCandidate(2), linkCandidate(3)];

async function withServer(fn, options = {}) {
  const server = await startV5Server({ root: ROOT + 'public', handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c' }, ...options });
  const a = await boot(server.origin); a.origin = server.origin; await a.login();
  const b = await boot(server.origin); b.origin = server.origin; await b.login('subject-b');
  const c = await boot(server.origin); c.origin = server.origin; await c.login('subject-c');
  const guest = await boot(server.origin); guest.origin = server.origin;
  try { await fn({ server, a, b, c, guest }); } finally { await server.close(); }
}

test('#3021 6번 취향 월드컵: 만들기·고치기·지우기는 만든 사람만(401·403·Origin 403), 후보는 4~64개, 기본 비공개·link 는 목록에 없음·public 만 목록', async () => withServer(async ({ a, b, c, guest }) => {
  const make = (who, body) => post(who, '/api/v5/cups', { title: '내 최고의 무대', topic: '2026년 무대', field: 'music', candidates: fourLinks(), ...body });
  assert.equal((await make(guest, {})).status, 401, '비로그인 401');
  const raw = await fetch(new URL('/api/v5/cups', a.origin), { method: 'POST', headers: { 'content-type': 'application/json', cookie: cookie(a) }, body: JSON.stringify({ title: '제목', candidates: fourLinks() }) });
  assert.equal(raw.status, 403, 'Origin 없는 쓰기 403');
  // 후보 수: 4개 미만·64개 초과는 400.
  assert.equal((await make(a, { candidates: [linkCandidate(0), linkCandidate(1), linkCandidate(2)] })).status, 400, '후보 3개 400');
  assert.equal((await make(a, { candidates: [] })).status, 400);
  const many = Array.from({ length: 65 }, (_, i) => linkCandidate(i % 10));
  assert.equal((await make(a, { candidates: many })).status, 400, '후보 65개 400');
  const sixtyFour = (await make(c, { candidates: Array.from({ length: 64 }, (_, i) => linkCandidate(i % 10)) })).status;
  assert.equal(sixtyFour, 201, '후보 64개는 된다');
  // 값 목록 밖은 400.
  assert.equal((await make(b, { field: 'sport' })).status, 400, '분야 값 목록 밖 400');
  assert.equal((await make(b, { visibility: 'world' })).status, 400);
  assert.equal((await make(b, { title: '' })).status, 400);
  assert.equal((await make(c, { candidates: [{ kind: 'nope', videoId: 'dQw4w9WgXcQ' }, linkCandidate(1), linkCandidate(2), linkCandidate(3)] })).status, 400, '후보 종류 값 목록 밖 400');
  assert.equal((await make(c, { candidates: [{ kind: 'link', videoId: 'not a link' }, linkCandidate(1), linkCandidate(2), linkCandidate(3)] })).status, 400, '영상 주소 아님 400');
  assert.equal((await make(a, { recommended: true })).status, 403, '일반 사용자는 러브트리 추천을 못 켠다');
  // 만들기: 저장은 비공개 기본, 후보 열쇠 c1..c4, 수는 실제 기록만(0).
  const created = await make(a, {});
  assert.equal(created.status, 201);
  const cup = (await created.json()).cup;
  assert.equal(cup.visibility, 'private', '저장은 비공개 기본');
  assert.equal(cup.recommended, false);
  assert.deepEqual([cup.title, cup.topic, cup.field], ['내 최고의 무대', '2026년 무대', 'music']);
  assert.deepEqual(cup.candidates.map(x => x.key), ['c1', 'c2', 'c3', 'c4']);
  assert.match(cup.cupId, /^[A-Za-z0-9_-]{16,40}$/);
  assert.deepEqual(cup.counts, { plays: 0 }, '숫자는 실제 기록만');
  // 비공개: 남은 못 읽고 목록에도 없다.
  assert.equal((await b.fetchAs('/api/v5/cups/' + cup.cupId)).status, 404, 'private 은 남에게 안 보인다');
  assert.deepEqual((await (await b.fetchAs('/api/v5/cups')).json()).cups, [], 'private 은 목록에 없다');
  assert.equal((await (await a.fetchAs('/api/v5/cups/' + cup.cupId)).json()).cup.cupId, cup.cupId, '만든 사람은 읽는다');
  assert.equal((await (await a.fetchAs('/api/v5/cups?scope=mine')).json()).cups.length, 1, '내 목록에는 보인다');
  // 공개 범위 바꾸기: 남은 403, 올린 사람만.
  const cid = '/api/v5/cups/' + cup.cupId;
  assert.equal((await put(b, cid, { title: '남이 고침' })).status, 403, '남 403');
  assert.equal((await del(b, cid)).status, 403, '남 지우기 403');
  assert.equal((await put(guest, cid, { title: '비로그인' })).status, 401, '비로그인 401');
  const toLink = await put(a, cid, { visibility: 'link' });
  assert.equal(toLink.status, 200); assert.equal((await toLink.json()).cup.visibility, 'link');
  assert.equal((await b.fetchAs(cid)).status, 200, 'link 는 번호를 아는 사람이 연다');
  assert.deepEqual((await (await b.fetchAs('/api/v5/cups')).json()).cups, [], 'link 는 목록에 없다');
  const toPublic = await put(a, cid, { visibility: 'public' });
  assert.equal((await toPublic.json()).cup.visibility, 'public');
  const list = await (await b.fetchAs('/api/v5/cups')).json();
  assert.equal(list.cups.length, 1, 'public 만 목록에 나온다');
  // #3021 6번: 분야별 목록 — field 를 주면 그 분야만, 값 목록 밖은 400.
  const lifeCup = await make(a, { title: '생활만', field: 'life', visibility: 'public' });
  assert.equal(lifeCup.status, 201);
  const musicList = await (await b.fetchAs('/api/v5/cups?field=music')).json();
  assert.deepEqual(musicList.cups.map(x => x.title), ['내 최고의 무대'], 'field=music 은 음악 분야만');
  assert.equal(musicList.cups.length, 1);
  const lifeList = await (await b.fetchAs('/api/v5/cups?field=life')).json();
  assert.deepEqual(lifeList.cups.map(x => x.title), ['생활만'], 'field=life 는 생활여행 분야만');
  const gameList = await (await b.fetchAs('/api/v5/cups?field=game')).json();
  assert.deepEqual(gameList.cups, [], 'field=game 은 빈 목록');
  assert.equal((await b.fetchAs('/api/v5/cups?field=sport')).status, 400, '분야 값 목록 밖 400');
  const list2 = await (await b.fetchAs('/api/v5/cups')).json();
  assert.equal(list2.cups.length, 2, 'field 없으면 전체 공개 목록');
  assert.deepEqual(list2.cups.find(x => x.title === '내 최고의 무대').owner, { handle: 'tester_a' }, '공개 응답에는 공개 아이디만');
  assert.equal(JSON.stringify(list).includes('subject-a'), false, '내부 계정 번호 없음');
  // 지우기: 만든 사람만.
  assert.equal((await del(a, cid)).status, 200);
  assert.equal((await a.fetchAs(cid)).status, 404, '지운 뒤 없음');
}));

test('#3021 6번 취향 월드컵 후보: 내 트리 순간 참조는 만든 사람에게만, 남에게는 영상·구간만 싣는다', async () => withServer(async ({ a, b, guest }) => {
  const ws = await a.fetchAs('/api/workspace');
  const revision = Number((await ws.json())?.revision) || 0;
  const saved = await a.fetchAs('/api/workspace', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', origin: a.origin },
    body: JSON.stringify({ expectedRevision: revision, clientKey: 'seed-cup-tree', expectedSubject: 'subject-a', trees: { upsert: [{ id: 'treeA', subject: '나', title: '공개 트리', openView: 'book', coverMomentId: '', coverDesign: '', inbox: false, createdAt: '2026-12-20T00:00:00.000Z', updatedAt: '2026-12-20T00:00:00.000Z', moments: [{ id: 'momA', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: '영상 제목', startSeconds: 4, endSeconds: 12, note: '', emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: '2026-12-20T00:00:00.000Z', parentId: null }] }], remove: [] } })
  });
  assert.equal(saved.status, 200);
  // 내 트리에 없는 순간은 400.
  assert.equal((await post(a, '/api/v5/cups', { title: '남의 순간', candidates: [{ kind: 'moment', treeId: 'treeA', momentId: 'nope' }, linkCandidate(1), linkCandidate(2), linkCandidate(3)] })).status, 400, '내 트리에 없는 순간 400');
  // 순간 참조 + 링크 섞기.
  const created = await post(a, '/api/v5/cups', { title: '순간 후보', visibility: 'public', candidates: [{ kind: 'moment', treeId: 'treeA', momentId: 'momA' }, linkCandidate(1), linkCandidate(2), linkCandidate(3)] });
  assert.equal(created.status, 201);
  const cup = (await created.json()).cup;
  assert.deepEqual([cup.candidates[0].kind, cup.candidates[0].treeId, cup.candidates[0].momentId, cup.candidates[0].videoId, cup.candidates[0].start, cup.candidates[0].end], ['moment', 'treeA', 'momA', 'dQw4w9WgXcQ', 4, 12], '순간 참조에서 영상·구간을 채운다');
  // 남의 공개 읽기에는 트리·순간 참조가 없고 영상·구간만 온다.
  const seen = await (await b.fetchAs('/api/v5/cups/' + cup.cupId)).json();
  assert.equal(seen.cup.candidates.length, 4);
  assert.deepEqual(Object.keys(seen.cup.candidates[0]).sort(), ['end', 'key', 'start', 'videoId'], '남에게는 영상·구간만');
  assert.equal(JSON.stringify(seen).includes('treeA'), false, '남에게 트리 번호를 싣지 않는다');
  assert.equal(JSON.stringify(seen).includes('momA'), false, '남에게 순간 번호를 싣지 않는다');
  // 게스트도 읽는다(공개).
  assert.equal((await guest.fetchAs('/api/v5/cups/' + cup.cupId)).status, 200);
}));

test('#3021 6번 취향 월드컵 참여 기록: 로그인한 사람 누구나, 우승·경로는 후보 열쇠만, 한 사람 한 줄·수는 실제 기록만, 원본 대진은 안 바뀐다', async () => withServer(async ({ a, b, c, guest }) => {
  const created = await post(a, '/api/v5/cups', { title: '참여해 봐', field: 'all', visibility: 'public', candidates: fourLinks() });
  const cup = (await created.json()).cup;
  const cid = '/api/v5/cups/' + cup.cupId;
  const play = (who, body) => post(who, cid + '/plays', body);
  // 비로그인 401 · Origin 없는 쓰기 403.
  assert.equal((await play(guest, { winner: 'c1', path: ['c1'] })).status, 401, '비로그인 401');
  const noOrigin = await fetch(new URL(cid + '/plays', b.origin), { method: 'POST', headers: { 'content-type': 'application/json', cookie: cookie(b) }, body: JSON.stringify({ winner: 'c1' }) });
  assert.equal(noOrigin.status, 403, 'Origin 403');
  // 값 검사: 후보 열쇠가 아닌 우승·경로는 400.
  assert.equal((await play(b, { winner: 'c9' })).status, 400, '후보에 없는 열쇠 400');
  assert.equal((await play(b, { winner: '' })).status, 400);
  assert.equal((await play(b, { winner: 'c1', path: ['c1', 'c9'] })).status, 400, '경로에 후보 밖 열쇠 400');
  assert.equal((await play(b, { winner: 'c1', path: 'c1' })).status, 400);
  // 참여: 우승·선택 경로, 수는 실제로 남은 줄만.
  const first = await play(b, { winner: 'c2', path: ['c1', 'c3', 'c2'] });
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), { cupId: cup.cupId, winner: 'c2', path: ['c1', 'c3', 'c2'], counts: { plays: 1 } });
  // 같은 사람 다시 하면 수가 늘지 않고 우승·경로가 새 값으로 맞춰진다.
  const again = await play(b, { winner: 'c4', path: ['c4'] });
  assert.deepEqual((await again.json()).counts, { plays: 1 }, '한 사람 한 월드컵 한 줄');
  // 다른 사람이 참여하면 수가 오른다.
  const second = await play(c, { winner: 'c1', path: ['c1'] });
  assert.deepEqual((await second.json()).counts, { plays: 2 });
  // 월드컵을 읽으면 참여 수가 실제 기록과 같고, 원본 대진(후보 목록)은 그대로다.
  const after = (await (await b.fetchAs(cid)).json()).cup;
  assert.deepEqual(after.counts, { plays: 2 }, '참여 수는 실제 기록만');
  assert.deepEqual(after.candidates.map(x => x.key), ['c1', 'c2', 'c3', 'c4'], '원본 대진은 안 바뀐다');
  // 공개 목록에도 같은 수가 보인다.
  const list = await (await guest.fetchAs('/api/v5/cups')).json();
  assert.equal(list.cups[0].counts.plays, 2);
  // 비공개 월드컵에는 남이 참여할 수 없다(404).
  const hidden = (await (await post(a, '/api/v5/cups', { title: '비밀 월드컵', candidates: fourLinks() })).json()).cup;
  assert.equal((await post(b, '/api/v5/cups/' + hidden.cupId + '/plays', { winner: 'c1' })).status, 404, '비공개 월드컵은 남이 못 찾는다');
  assert.equal((await (await a.fetchAs('/api/v5/cups/' + hidden.cupId + '/plays', { method: 'POST', headers: { 'content-type': 'application/json', origin: a.origin }, body: JSON.stringify({ winner: 'c1' }) })).json()).counts.plays, 1, '만든 사람은 자기 비공개 월드컵에 참여한다');
}));

test('#3021 6번 취향 월드컵 공개 규칙: 차단한 사이는 목록·읽기·참여에서 빠지고, 운영만 러브트리 추천을 켠다', async () => {
  // 운영(admin)만 '러브트리 추천'을 켤 수 있다.
  const server = await startV5Server({ root: ROOT + 'public', handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' }, roles: { 'subject-a': 'admin' } });
  const a = await boot(server.origin); a.origin = server.origin; await a.login();
  const b = await boot(server.origin); b.origin = server.origin; await b.login('subject-b');
  try {
    const made = await post(a, '/api/v5/cups', { title: '운영 추천 월드컵', visibility: 'public', recommended: true, candidates: fourLinks() });
    assert.equal(made.status, 201, '운영은 추천을 켤 수 있다');
    const cup = (await made.json()).cup;
    assert.equal(cup.recommended, true);
    const cid = '/api/v5/cups/' + cup.cupId;
    // 일반 사용자(다른 사람의 월드컵)는 추천을 못 켠다 — 고치기 자체가 403.
    assert.equal((await put(b, cid, { recommended: true })).status, 403, '남은 고치지도 못한다');
    // 차단: 목록·읽기·참여에서 빠진다.
    await server.communityRepo.blockOwner({ productId: 'lovetree', blockerSubjectId: 'subject-b', blockedSubjectId: 'subject-a' });
    assert.deepEqual((await (await b.fetchAs('/api/v5/cups')).json()).cups, [], '차단한 사이 목록에서 빠진다');
    assert.equal((await b.fetchAs(cid)).status, 404, '차단한 사이 하나 읽기 404');
    assert.equal((await post(b, cid + '/plays', { winner: 'c1' })).status, 404, '차단한 사이 참여 404');
    await server.communityRepo.unblockOwner({ productId: 'lovetree', blockerSubjectId: 'subject-b', blockedSubjectId: 'subject-a' });
    assert.equal((await (await b.fetchAs('/api/v5/cups')).json()).cups.length, 1, '차단을 풀면 다시 보인다');
    // 추천을 내리기(운영).
    const off = await put(a, cid, { recommended: false });
    assert.equal((await off.json()).cup.recommended, false);
  } finally { await server.close(); }
});

// ── 실제 PostgreSQL 시험: 6번 마이그레이션(월드컵·참여 기록 표) ────────────────
const url = process.env.LOVETREE_TEST_DATABASE_URL || '';
test('#3021 6번 마이그레이션: 두 번 적용해도 같고 후보 4~64·분야·열쇠 제약이 맞으며 되돌린 뒤 다시 적용된다', { skip: url ? false : 'isolated PostgreSQL test database is not configured' }, async () => {
  const { randomUUID } = await import('node:crypto');
  const { readFile } = await import('node:fs/promises');
  const { createPool } = await import('../server/db/postgres.js');
  const { assertIsolatedTestDatabase } = await import('../server/testing/isolated-test-database.js');
  const client = await createPool(url);
  const schema = 'v5cups_' + randomUUID().replaceAll('-', '');
  const migration = await readFile(new URL('../server/db/migrations/v5-cups-261221.sql', import.meta.url), 'utf8');
  const rollback = await readFile(new URL('../server/db/rollbacks/v5-cups-261221-rollback.sql', import.meta.url), 'utf8');
  const candidates = JSON.stringify([{ key: 'c1', kind: 'link', treeId: '', momentId: '', videoId: 'dQw4w9WgXcQ', start: 0, end: 4 }, { key: 'c2', kind: 'link', treeId: '', momentId: '', videoId: 'dQw4w9WgXcQ', start: 4, end: 8 }, { key: 'c3', kind: 'link', treeId: '', momentId: '', videoId: 'dQw4w9WgXcQ', start: 8, end: 12 }, { key: 'c4', kind: 'link', treeId: '', momentId: '', videoId: 'dQw4w9WgXcQ', start: 12, end: 16 }]);
  try {
    await assertIsolatedTestDatabase(client);
    await client.query(`CREATE SCHEMA ${schema}`);
    await client.query(`SET search_path TO ${schema}`);
    await client.query('CREATE TABLE lovetree_workspaces (product_id text NOT NULL, subject_id text NOT NULL, PRIMARY KEY (product_id, subject_id))');
    await client.query(migration);
    await client.query(migration);
    const cols = (await client.query("SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'lovetree_v5_cups' ORDER BY ordinal_position", [schema])).rows.map(r => r.column_name);
    assert.deepEqual(cols, ['product_id', 'cup_id', 'subject_id', 'title', 'topic', 'field', 'candidates', 'visibility', 'recommended', 'created_at', 'updated_at']);
    const playCols = (await client.query("SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'lovetree_v5_cup_plays' ORDER BY ordinal_position", [schema])).rows.map(r => r.column_name);
    assert.deepEqual(playCols, ['product_id', 'cup_id', 'subject_id', 'winner', 'path', 'created_at', 'updated_at']);
    await client.query("INSERT INTO lovetree_workspaces (product_id, subject_id) VALUES ('lovetree', 's'), ('lovetree', 't')");
    await client.query("INSERT INTO lovetree_v5_cups (product_id, cup_id, subject_id, title, topic, field, candidates, visibility, recommended) VALUES ('lovetree', 'cup00000000000000001', 's', '제목', '주제', 'music', $1::jsonb, 'private', false)", [candidates]);
    // 후보 수 제약: 3개·65개는 거부된다.
    await assert.rejects(client.query("INSERT INTO lovetree_v5_cups (product_id, cup_id, subject_id, title, candidates) VALUES ('lovetree', 'cup00000000000000002', 's', '제목', $1::jsonb)", [JSON.stringify([1, 2, 3])]), /lovetree_v5_cups_candidates_shape/);
    await assert.rejects(client.query("INSERT INTO lovetree_v5_cups (product_id, cup_id, subject_id, title, candidates) VALUES ('lovetree', 'cup00000000000000003', 's', '제목', $1::jsonb)", [JSON.stringify(Array.from({ length: 65 }, () => ({})))]), /lovetree_v5_cups_candidates_shape/);
    await assert.rejects(client.query("INSERT INTO lovetree_v5_cups (product_id, cup_id, subject_id, title, field, candidates) VALUES ('lovetree', 'cup00000000000000004', 's', '제목', 'sport', $1::jsonb)", [candidates]), /lovetree_v5_cups_field_check/);
    await assert.rejects(client.query("INSERT INTO lovetree_v5_cups (product_id, cup_id, subject_id, title, visibility, candidates) VALUES ('lovetree', 'cup00000000000000005', 's', '제목', 'world', $1::jsonb)", [candidates]), /lovetree_v5_cups_visibility_check/);
    // 참여 기록: 한 사람 한 월드컵, 우승 열쇠 형식, 월드컵을 지우면 함께 사라진다.
    await client.query("INSERT INTO lovetree_v5_cup_plays (product_id, cup_id, subject_id, winner, path) VALUES ('lovetree', 'cup00000000000000001', 't', 'c2', '[\"c1\",\"c2\"]'::jsonb)");
    await assert.rejects(client.query("INSERT INTO lovetree_v5_cup_plays (product_id, cup_id, subject_id, winner, path) VALUES ('lovetree', 'cup00000000000000001', 't', 'c2', '[]'::jsonb)"), /duplicate key/, '한 사람 한 월드컵 한 줄');
    await assert.rejects(client.query("INSERT INTO lovetree_v5_cup_plays (product_id, cup_id, subject_id, winner, path) VALUES ('lovetree', 'cup00000000000000001', 'u', '우승', '[]'::jsonb)"), /lovetree_v5_cup_plays_winner_len/);
    await client.query("DELETE FROM lovetree_v5_cups WHERE product_id = 'lovetree' AND cup_id = 'cup00000000000000001'");
    assert.equal((await client.query("SELECT count(*)::int AS n FROM lovetree_v5_cup_plays")).rows[0].n, 0, '월드컵을 지우면 참여 기록도 사라진다');
    await client.query(rollback);
    assert.equal((await client.query("SELECT to_regclass($1) AS t", [schema + '.lovetree_v5_cups'])).rows[0].t, null);
    assert.equal((await client.query("SELECT to_regclass($1) AS t", [schema + '.lovetree_v5_cup_plays'])).rows[0].t, null);
    await client.query(migration);
    assert.equal((await client.query("SELECT to_regclass($1) AS t", [schema + '.lovetree_v5_cups'])).rows[0].t !== null, true);
  } finally {
    try { await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); } catch {}
    await client.end?.();
  }
});
