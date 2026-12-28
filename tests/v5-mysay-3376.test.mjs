// #3376 나만 보는 공연 속마음을 계정의 체험 기록(says)에 두기: 받는 꼴과 한도, 옛 화면이 없애지 않기, 본인 말고는 어디로도 나가지 않기, 로그에 남지 않기.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createV5KeepService, createV5KeepHandler, V5_KEEP_LIMITS } from '../server/v5-keep-service.js';
import { createMemoryV5KeepsRepo } from '../server/testing/memory-v5-keeps-repo.js';
import { ApiError } from '../server/errors.js';
import { startV5Server } from './helpers/v5-server-2840.mjs';

const P = 'mysay-test', ORIGIN = 'https://lovetree.example', SHOW = '노래|방송|2026-12-01', SECRET = '아무도-못-보는-말-7319';
const say = (text = '한 줄', feel = '', at = 1000) => ({ at, text, feel });
function build(repo = createMemoryV5KeepsRepo()) {
  const handler = createV5KeepHandler({ service: createV5KeepService({ repo, productId: P }), productId: P, allowedOrigins: [ORIGIN],
    authenticate: async (r) => { if (!r.headers.account) throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.'); return { productId: P, subjectId: r.headers.account }; } });
  const call = (method, account, body) => handler({ method, path: '/api/v5/keep', headers: { account, origin: ORIGIN, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : '' });
  return { repo, call, get: async (who) => (await call('GET', who)).body, put: (who, data, rev) => call('PUT', who, { data, rev }) };
}

test('#3376 나만 보는 속마음: 공연마다 하나, 글 300자, 1,000개까지이고 빈 글과 모르는 칸은 받지 않는다', async () => {
  const w = build(); let rev = 0; const send = async (says) => { const r = await w.put('alice', { says }, rev); if (r.status === 200) rev = r.body.rev; return r.status; };
  assert.equal(await send({ [SHOW]: say('첫 줄\n둘째 줄', '설렘') }), 200);
  assert.equal(await send({ [SHOW]: say('', '웃음') }), 200, '느낌만 고른 것도 둔다');
  assert.equal(await send({ [SHOW]: say('가'.repeat(300)) }), 200);
  for (const [bad, why] of [[say('가'.repeat(301)), '301자'], [say(''), '빈 글'], [say('  '), '빈칸만'], [say('글', '슬픔'), '모르는 느낌'], [{ text: '글', feel: '' }, '때가 없음'], [{ ...say(), open: true }, '모르는 칸'], [say('글\u0000'), '제어 문자'], ['글', '글자만']]) assert.equal(await send({ [SHOW]: bad }), 400, why);
  assert.equal(await send({ ['가'.repeat(201)]: say() }), 400, '공연 이름은 200자까지');
  const many = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => ['노래' + i + '|방송|날', say()]));
  assert.equal(await send(many(V5_KEEP_LIMITS.says)), 200); assert.equal(await send(many(V5_KEEP_LIMITS.says + 1)), 400);
});

test('#3376 나만 보는 속마음: 이 칸을 모르는 옛 화면이 저장해도 남고, 빈 칸을 보내면 비워지며, 판이 어긋나면 덮지 않는다', async () => {
  const w = build(), stubs = { [SHOW]: { at: 1, n: 1, m: 1 } };
  await w.put('alice', { says: { [SHOW]: say(SECRET) } }, 0);
  const old = await w.put('alice', { stubs }, 1); assert.deepEqual([old.status, old.body.data.says[SHOW].text, old.body.data.stubs], [200, SECRET, stubs]);
  const stale = await w.put('alice', { stubs: {} }, 1); assert.equal(stale.status, 409); assert.equal((await w.get('alice')).data.says[SHOW].text, SECRET);
  assert.equal((await w.put('alice', { stubs, says: {} }, 2)).status, 200); assert.deepEqual((await w.get('alice')).data, { stubs, says: {} });
  // 남겨 둘 속마음과 더해 끝을 넘으면 저장하지 않는다(표의 한도 앞에서 멈춘다).
  const big = Object.fromEntries(Array.from({ length: 1000 }, (_, i) => ['노래' + i + '|방송|날', say('가'.repeat(300))])), full = Object.fromEntries(Array.from({ length: 1100 }, (_, i) => [String(i + 1), { at: 1, id: 'v', memo: 'a'.repeat(1000) }]));
  assert.equal((await w.put('bob', { says: big }, 0)).status, 200); const over = await w.put('bob', { moments: full }, 1); assert.equal(over.status, 413); assert.equal(Object.keys((await w.get('bob')).data.says).length, 1000);
});

test('#3376 나만 보는 속마음: 저장이 실패해도 서버 기록과 오류 답에 글이 남지 않는다', async () => {
  const lines = [], keep = {}; for (const k of ['log', 'info', 'warn', 'error', 'debug']) { keep[k] = console[k]; console[k] = (...a) => lines.push(a.map((x) => (x instanceof Error ? x.stack + x.message : typeof x === 'string' ? x : JSON.stringify(x))).join(' ')); }
  try {
    const broken = build({ read: async () => ({ missing: false, rev: 0, data: {} }), save: async () => { throw Object.assign(new Error('Failing row contains ' + SECRET), { code: '23514', detail: SECRET }); } });
    const w = build(), out = [await broken.put('alice', { says: { [SHOW]: say(SECRET) } }, 0), await w.put('alice', { says: { [SHOW]: say(SECRET.repeat(30)) } }, 0), await w.put('alice', { says: { [SHOW]: { ...say(SECRET), x: 1 } } }, 0), await w.put('', { says: { [SHOW]: say(SECRET) } }, 0), await w.put('alice', { says: { [SHOW]: say(SECRET) } }, 0)];
    assert.deepEqual(out.map((r) => r.status), [500, 400, 400, 401, 200]); for (const r of out.slice(0, 4)) assert.ok(!JSON.stringify(r).includes(SECRET));
  } finally { Object.assign(console, keep); }
  assert.ok(lines.length > 0, '실패는 적는다'); assert.deepEqual(lines.filter((x) => x.includes(SECRET)), []);
});

test('#3376 나만 보는 속마음: 다른 회원 · 손님 · 운영자가 부를 수 있는 길 어디에도 나오지 않고, 본인의 체험 기록에만 있다', async (t) => {
  const s = await startV5Server({ root: process.cwd() + '/public', roles: { 'subject-c': 'admin' }, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c' } }); t.after(() => s.close());
  const ask = async (who, method, path, body) => { const r = await fetch(s.origin + path, { method, headers: { accept: 'application/json', origin: s.origin, ...(who ? { cookie: 'lt5test=' + who } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: r.status, text: await r.text() }; };
  assert.equal((await ask('subject-a', 'PUT', '/api/v5/keep', { rev: 0, data: { says: { [SHOW]: say(SECRET, '설렘') } } })).status, 200);
  assert.ok((await ask('subject-a', 'GET', '/api/v5/keep')).text.includes(SECRET), '본인은 읽는다');
  const show = encodeURIComponent(SHOW), paths = ['/api/v5/keep', '/api/v5/keep?subject=subject-a', '/api/v5/keep?subjectId=subject-a', '/api/v5/show-says?show=' + show, '/api/v5/casts', '/api/v5/edits', '/api/v5/show-asks', '/api/v5/fan-seats', '/api/v5/pals', '/api/v5/stars', '/api/v5/next-votes?what=a', '/api/v5/dances', '/api/v5/stops?videos=dQw4w9WgXcQ:0',
    '/api/v5/plays', '/api/v5/lovees', '/api/v5/people', '/api/v5/kin', '/api/v5/discoveries', '/api/v5/cups', '/api/v5/story-books', '/api/v5/channels', '/api/v5/share-state', '/api/v5/tree-extras', '/api/workspace', '/api/public/moments', '/api/public/trees', '/api/community/people', '/api/community/me/news', '/api/community/me/acts', '/api/community/people/tester_a', '/api/community/people/tester_a/trees',
    '/api/admin/show-asks', '/api/admin/fan-seats', '/api/admin/customers', '/api/admin/customers/subject-a', '/api/community/admin/reports'];
  const seen = []; for (const who of ['', 'subject-b', 'subject-c']) for (const path of paths) { const r = await ask(who, 'GET', path); seen.push(r.status); assert.ok(!r.text.includes(SECRET), (who || '손님') + ' ' + path); }
  assert.ok(seen.filter((x) => x === 200).length > 40, '실제로 답한 길을 본다: ' + seen.filter((x) => x === 200).length);
  // 본인에게도 모두의 속마음 자리에는 없다: 공개 표에 간 적이 없다
  const own = JSON.parse((await ask('subject-a', 'GET', '/api/v5/show-says?show=' + show)).text); assert.deepEqual([own.on, own.mine, own.says], [true, null, []]);
});
