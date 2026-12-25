// #3213 회원이 고른 캐릭터(/api/v5/character): 본인만 쓰고, 일곱 가운데 하나만 받으며, 별명을 주는 공개 응답에만 나란히 나간다.
// 실제 PostgreSQL(칸 · 제약 · 마이그레이션)은 v5-character-3213-postgres 시험이 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server } from './helpers/v5-server-2840.mjs';
import { CHARACTER_IDS } from '../server/handles.js';
import { ACCOUNT_USER_TABLES } from '../server/db/account-postgres.js';
import { ALLOWED_PATHS } from '../functions/_lib/proxy.js';

const ROOT = new URL('../public', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), P = 'lovetree', NOW = Date.now(), DAY = 864e5;
const IDS = 'abcdefgh'.split(''), HANDLES = Object.fromEntries(IDS.map((x) => ['subject-' + x, 'tester_' + x]));
const begin = async (t, more = {}) => {
  const server = await startV5Server({ root: ROOT, handles: { ...HANDLES }, ...more }); t.after(() => server.close());
  const ask = (who, path, init = {}) => fetch(server.origin + path, { ...init, headers: { ...(who ? { cookie: 'lt5test=subject-' + who } : {}), origin: server.origin, ...(init.body ? { 'content-type': 'application/json' } : {}), ...(init.headers || {}) } });
  const json = async (who, path, init) => (await ask(who, path, init)).json();
  const pick = (who, characterId) => ask(who, '/api/v5/character', { method: 'PUT', body: JSON.stringify({ characterId }) });
  // 공개 트리 하나(에이티즈 여상 영상 n 개)
  const plant = async (x, n = 3, open = true) => {
    const id = 'subject-' + x, moments = Array.from({ length: n }, (_, i) => ({ id: x + 'm' + i, url: 'https://www.youtube.com/watch?v=' + ('v' + x + i).padEnd(11, 'a'), title: '에이티즈 여상 직캠', startSeconds: 1, endSeconds: 9, note: '', emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: new Date(NOW - (n - i) * DAY).toISOString(), parentId: i ? x + 'm0' : null }));
    const res = await ask(x, '/api/workspace', { method: 'PATCH', body: JSON.stringify({ expectedRevision: 0, clientKey: 'seed-' + x, expectedSubject: id, trees: { upsert: [{ id: 'tree-' + x, subject: '나', title: '트리', openView: 'book', coverMomentId: '', coverDesign: '', inbox: false, createdAt: '2026-12-20T00:00:00.000Z', updatedAt: '2026-12-20T00:00:00.000Z', moments }], remove: [] } }) });
    assert.equal(res.status, 200); if (open) await server.publish({ subjectId: id, treeId: 'tree-' + x, shareId: 'share' + x.repeat(20) });
  };
  return { server, ask, json, pick, plant };
};
// 응답 안의 모든 캐릭터가 별명 곁에 있는지 보고, [별명, 캐릭터] 를 모은다.
function facesIn(body) {
  const out = [];
  (function walk(v) {
    if (!v || typeof v !== 'object') return; if (Array.isArray(v)) return v.forEach(walk);
    if ('characterId' in v) { assert.equal(typeof v.handle, 'string', '별명 없이 캐릭터만 있다: ' + JSON.stringify(v).slice(0, 120)); assert.ok(v.handle); out.push([v.handle, v.characterId]); }
    if ('authorCharacterId' in v) { assert.ok(v.authorHandle); out.push([v.authorHandle, v.authorCharacterId]); }
    if (v.faces) for (const [handle, id] of Object.entries(v.faces)) { assert.ok(JSON.stringify({ ...v, faces: 0 }).includes('"' + handle + '"'), '줄에 없는 별명의 캐릭터'); out.push([handle, id]); }
    for (const [k, x] of Object.entries(v)) if (k !== 'faces') walk(x);
  })(body);
  for (const [, id] of out) assert.ok(CHARACTER_IDS.includes(id));
  return [...new Set(out.map((x) => x.join(' ')))].sort();
}

test('#3213 캐릭터 쓰기: 로그인한 본인만, Origin 확인, 일곱 가운데 하나만 받고, 처음은 고르지 않음이다', async (t) => {
  const { server, ask, json, pick } = await begin(t);
  assert.deepEqual([...ALLOWED_PATHS.get('/api/v5/character')].sort(), ['GET', 'PUT'], '앞단이 넘기는 길');
  assert.equal((await ask('', '/api/v5/character')).status, 401); assert.equal((await pick('', 'wave')).status, 401);
  assert.equal((await ask('a', '/api/v5/character', { method: 'PUT', body: JSON.stringify({ characterId: 'wave' }), headers: { origin: 'https://evil.example' } })).status, 403, '다른 출처');
  assert.equal((await ask('a', '/api/v5/character', { method: 'PUT', body: '{"characterId":"wave"}', headers: { 'content-type': 'text/plain' } })).status, 415);
  for (const method of ['POST', 'DELETE', 'PATCH']) assert.equal((await ask('a', '/api/v5/character', { method, body: '{}' })).status, 405, method);
  assert.deepEqual(await json('a', '/api/v5/character'), { characterId: null }, '처음은 고르지 않음');
  // 횟수 한도(10초에 열 번)에 걸리지 않게 회원을 바꿔 가며 보낸다.
  const BAD = ['tori', 'WAVE', 'lemon:wave', '', ' wave', 'wave ', 7, null, true, ['wave'], { id: 'wave' }];
  for (const [i, bad] of BAD.entries()) assert.equal((await pick('defgh'[i % 5], bad)).status, 400, JSON.stringify(bad));
  for (const [i, body] of ['{}', '[]', '"wave"', '{"characterId":"wave","subjectId":"subject-b"}', '{"characterId":"wave","handle":"tester_b"}', 'x'].entries())
    assert.equal((await ask('defgh'[i % 5], '/api/v5/character', { method: 'PUT', body })).status, 400, body);
  assert.equal((await ask('d', '/api/v5/character', { method: 'PUT', body: JSON.stringify({ characterId: 'x'.repeat(2000) }) })).status, 413);
  assert.deepEqual(server.characters, {}, '막힌 값은 하나도 저장되지 않았다');
  const res = await pick('a', 'heart'); assert.equal(res.status, 200); assert.match(res.headers.get('cache-control'), /no-store/); assert.deepEqual(await res.json(), { characterId: 'heart' });
  assert.deepEqual([await json('a', '/api/v5/character'), await json('b', '/api/v5/character')], [{ characterId: 'heart' }, { characterId: null }], '남의 것은 바뀌지 않는다');
  assert.deepEqual(await json('a', '/api/account/handle'), { handle: 'tester_a', source: 'auto', changedAt: null, characterId: 'heart' }, '내 공개 아이디를 읽을 때 함께 온다');
  assert.deepEqual(Object.keys(await json('b', '/api/account/handle')), ['handle', 'source', 'changedAt'], '고르지 않았으면 칸이 없다');
  // 일곱 모두 받고, 다시 고르면 바뀐다
  for (const id of CHARACTER_IDS) assert.deepEqual(await (await pick('b', id)).json(), { characterId: id });
  assert.equal(CHARACTER_IDS.length, 7); assert.deepEqual(server.characters, { 'subject-a': 'heart', 'subject-b': 'rewind' });
  // 한꺼번에 여러 번은 막는다(10초에 열 번)
  let last; for (let i = 0; i < 12; i += 1) last = await pick('c', 'wave'); assert.equal(last.status, 429);
});

test('#3213 캐릭터 쓰기: 글쓰기 제한 · 정지 중에는 바꾸지 못하고, 풀리면 된다', async (t) => {
  const { server, pick, json } = await begin(t);
  assert.equal((await pick('a', 'wave')).status, 200);
  for (const kind of ['restrict_write', 'suspend', 'suspend_permanent']) {
    await server.communityRepo.applySanction({ productId: P, subjectId: 'subject-a', kind, actorSubjectId: 'mod' });
    const res = await pick('a', 'heart'); assert.equal(res.status, 403, kind); assert.equal((await res.json()).error.code, 'member_write_restricted');
  }
  assert.deepEqual(await json('a', '/api/v5/character'), { characterId: 'wave' }, '읽기는 된다');
  await server.communityRepo.applySanction({ productId: P, subjectId: 'subject-a', kind: 'lift', actorSubjectId: 'mod' });
  assert.equal((await pick('a', 'heart')).status, 200);
});

test('#3213 캐릭터 읽기: 별명을 주는 공개 응답에만 별명과 나란히 나가고, 고르지 않은 회원은 값이 없다', async (t) => {
  const { server, ask, json, pick, plant } = await begin(t, { realFeed: true });      // 공개 순간과 사람 목록도 운영과 같은 처리기가 답한다
  for (const x of ['a', 'b', 'c', 'd']) await plant(x, x === 'b' ? 5 : 3);
  const READS = ['/api/v5/lovees', '/api/community/ranks?kind=lovees&span=week', '/api/community/ranks?kind=moments&span=all', '/api/community/people?limit=12', '/api/public/people/tester_b', '/api/community/me/follows',
    '/api/community/my-news', '/api/community/person-fans?person=yeosang', '/api/public/moments?limit=30&orientation=all', '/api/community/shares/' + 'share' + 'b'.repeat(20) + '/moments/bm0/comments', '/api/v5/people?person=yeosang', '/api/community/me/planted'];
  const all = async (who) => { const out = {}; for (const path of READS) { const res = await ask(who, path); out[path] = res.status === 200 ? await res.json() : { status: res.status }; } return out; };
  // 사이: a 가 b · c 를 팔로우하고, c · d 가 a 를 팔로우한다. b 의 순간에 a · c 가 마음과 댓글을 남긴다. c · d 가 여상을 모은다.
  const put = (who, path, body) => ask(who, path, { method: body === undefined ? 'PUT' : 'POST', ...(body === undefined ? {} : { body: JSON.stringify(body) }), headers: { 'idempotency-key': 'face-test-' + who + '-' + String(path.length).padStart(4, '0') } });
  for (const [who, whom] of [['a', 'b'], ['a', 'c'], ['c', 'a'], ['d', 'a'], ['c', 'b']]) assert.equal((await put(who, '/api/community/follows/tester_' + whom)).status, 200, who + whom);
  const B = '/api/community/shares/share' + 'b'.repeat(20) + '/moments/bm0';
  for (const who of ['a', 'c']) { assert.equal((await ask(who, B + '/reaction', { method: 'PUT', body: JSON.stringify({ kind: 'heart' }) })).status, 200); assert.equal((await put(who, B + '/comments', { body: who + ' 의 댓글' })).status, 201); }
  for (const who of ['c', 'd']) assert.equal((await ask(who, '/api/v5/collects', { method: 'PUT', body: JSON.stringify({ person: 'yeosang', on: true }) })).status, 200);
  const before = await all('a');
  assert.deepEqual(Object.values(before).flatMap(facesIn), [], '아무도 고르지 않았으면 어느 응답에도 캐릭터가 없다');
  assert.equal(JSON.stringify(before).includes('characterId'), false); assert.equal(JSON.stringify(before).includes('"faces"'), false);
  for (const [who, id] of [['a', 'wave'], ['b', 'heart'], ['c', 'rewind']]) assert.equal((await pick(who, id)).status, 200);
  const after = await all('a'), seen = Object.fromEntries(Object.entries(after).map(([path, body]) => [path.split('?')[0].replace(/share.{20}\/moments\/bm0/, 'S'), facesIn(body)]));
  assert.deepEqual(seen, {
    '/api/v5/lovees': ['tester_a wave', 'tester_b heart', 'tester_c rewind'],
    '/api/community/ranks': ['tester_b heart'],
    '/api/community/people': ['tester_a wave', 'tester_b heart', 'tester_c rewind'],
    '/api/public/people/tester_b': ['tester_a wave', 'tester_b heart', 'tester_c rewind'],
    '/api/community/me/follows': ['tester_b heart', 'tester_c rewind'],
    '/api/community/my-news': ['tester_c rewind'],
    '/api/community/person-fans': ['tester_b heart', 'tester_c rewind'],
    '/api/public/moments': ['tester_b heart', 'tester_c rewind'],
    '/api/community/shares/S/comments': ['tester_a wave', 'tester_c rewind'],
    '/api/v5/people': ['tester_c rewind'],
    '/api/community/me/planted': ['tester_b heart', 'tester_c rewind']
  });
  // 캐릭터를 뺀 나머지는 전과 글자까지 같다(고르지 않은 d 는 어디에도 값이 없다)
  // (읽은 때와 섞는 차례처럼 물을 때마다 달라지는 것은 빼고 견준다)
  const strip = (v) => { const out = JSON.parse(JSON.stringify(v, (k, x) => (['characterId', 'authorCharacterId', 'faces', 'lastReadAt'].includes(k) ? undefined : x))); out[READS[8]].items.sort((x, y) => (x.id < y.id ? -1 : 1)); return out; };
  assert.deepEqual(strip(after), strip(before)); assert.equal(JSON.stringify(after).includes('tester_d'), true);
  assert.doesNotMatch(JSON.stringify(after), /subject-[a-h]/, '내부 번호가 없다');
  // 손님에게도 같은 규칙이다
  assert.deepEqual(facesIn(await json('', READS[8])), ['tester_a wave', 'tester_b heart', 'tester_c rewind']);

  // 새로 새는 것이 없다: 나만 보기 · 차단 · 제재 · 탈퇴 대기인 회원은 별명이 나가지 않는 곳에 캐릭터도 나가지 않는다.
  await plant('e', 3, false); await pick('e', 'laugh'); await plant('f'); await pick('f', 'sleep'); await plant('g'); await pick('g', 'glasses'); await plant('h'); await pick('h', 'phones');
  await server.communityRepo.blockOwner({ productId: P, blockerSubjectId: 'subject-f', blockedSubjectId: 'subject-a' });
  await server.communityRepo.applySanction({ productId: P, subjectId: 'subject-g', kind: 'suspend_permanent', actorSubjectId: 'mod' });
  server.communityRepo.setPendingDeletion({ productId: P, subjectId: 'subject-h' });
  await server.visibilityRepo.set({ productId: P, subjectId: 'subject-c', treeId: 'tree-c', visibility: 'private' });
  const shut = await all('a'), text = JSON.stringify(shut);
  for (const [who, id] of [['e', 'laugh'], ['f', 'sleep'], ['g', 'glasses'], ['h', 'phones']]) { assert.equal(text.includes('tester_' + who), false, who + ' 의 별명'); assert.equal(text.includes(':"' + id + '"'), false, who + ' 의 캐릭터'); }
  for (const path of ['/api/v5/lovees', '/api/community/ranks?kind=lovees&span=week', '/api/community/people?limit=12', '/api/community/person-fans?person=yeosang', '/api/public/moments?limit=30&orientation=all'])
    assert.equal(JSON.stringify(shut[path]).includes('tester_c'), false, '나만 보기로 돌린 c: ' + path);
  Object.values(shut).forEach(facesIn);
});

test('#3213 내 차단 목록: 본인에게만, 고른 회원만 별명 곁에 캐릭터가 있고, 별명이 없는 회원은 캐릭터도 없다', async (t) => {
  const { server, ask, json, pick } = await begin(t, { handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c' } });
  for (const x of 'bcd') await server.communityRepo.blockOwner({ productId: P, blockerSubjectId: 'subject-a', blockedSubjectId: 'subject-' + x });
  const list = async (who) => (await json(who, '/api/community/me/blocks')).items.sort((x, y) => (String(x.handle) < String(y.handle) ? -1 : 1)), before = await list('a');
  assert.deepEqual([before.length, before.slice(0, 2)], [3, [{ handle: 'tester_b' }, { handle: 'tester_c' }]]); assert.deepEqual(Object.keys(before[2]).sort(), ['ref', 'unnamed']);
  assert.equal((await pick('c', 'rewind')).status, 200);
  assert.deepEqual(await list('a'), [{ handle: 'tester_b' }, { handle: 'tester_c', characterId: 'rewind' }, before[2]], '고른 c 만 칸이 있고 나머지는 전과 같다');
  assert.deepEqual(await list('b'), [], '남의 차단 목록은 보이지 않는다'); assert.equal((await ask('', '/api/community/me/blocks')).status, 401);
});

test('#3213 칸이 아직 없는 서버(마이그레이션 전): 읽기는 전과 같고 쓰기는 저장할 수 없다고 답한다', async (t) => {
  const { ask, json, pick, plant } = await begin(t, { realFeed: true, characterColumn: false, characters: { 'subject-a': 'wave' } });
  await plant('a'); await plant('b');
  assert.deepEqual(await json('a', '/api/v5/character'), { characterId: null });
  const res = await pick('a', 'heart'); assert.equal(res.status, 503); assert.equal((await res.json()).error.code, 'v5_character_unavailable');
  for (const path of ['/api/v5/lovees', '/api/community/ranks?kind=lovees&span=week', '/api/public/moments?limit=30&orientation=all', '/api/account/handle']) {
    const got = await ask('b', path); assert.equal(got.status, 200, path); assert.equal(JSON.stringify(await got.json()).includes('characterId'), false, path);
  }
});

test('#3213 탈퇴하면 캐릭터도 함께 삭제된다: 캐릭터가 든 공개 아이디 표가 계정 삭제 목록에 있다', () => {
  assert.ok(ACCOUNT_USER_TABLES.some((entry) => entry.table === 'lovetree_account_handles' && entry.where === 'subject_id = $2'));
});
