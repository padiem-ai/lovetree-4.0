// #3213 체험 기록 서버 시험: 읽기·판 번호·409·여섯 칸 검사·작은 그림·표 없음·탈퇴 대기와 되살리기·프록시 길.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createV5KeepService, createV5KeepHandler, V5_KEEPS_TABLE, V5_KEEP_COLUMNS, V5_KEEP_LIMITS } from '../server/v5-keep-service.js';
import { createMemoryV5KeepsRepo } from '../server/testing/memory-v5-keeps-repo.js';
import { handlerForPath } from '../server/route-handler.mjs';
import { createProxy } from '../functions/_lib/proxy.js';
import { ACCOUNT_USER_TABLES } from '../server/db/account-postgres.js';
import { createMemoryAccountRepo } from '../server/testing/memory-account-repo.js';
import { createAccountService, subjectHash } from '../server/account-service.js';
import { ApiError } from '../server/errors.js';

const PRODUCT = 'lovetree-keep-test';
const ORIGIN = 'https://lovetree.example';
const principal = subjectId => ({ productId: PRODUCT, subjectId });
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const SVG = 'data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 8 8%27%3E%3Ccircle cx=%274%27 cy=%274%27 r=%273%27/%3E%3C/svg%3E';
const WEBP = 'data:image/webp;base64,UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=';

const sample = () => ({
  stubs: { '노래|방송|2026-12-01': { at: 1700000000000, last: 1700000001000, n: 2, m: 3 } },
  moments: { '1700000000000': { at: 1700000000000, id: 'dQw4w9WgXcQ', start: 3, hit: 4.5, end: 9, feel: '설렘', memo: '내 속마음', line: '한 줄', seat: 'a1', songAt: 2.5 } },
  seats: { '무대|곳|2026-12-01\na1': { v: 'dQw4w9WgXcQ', name: '앞자리' } },
  chars: { 'my1': { id: 'my1', name: '내 캐릭터', look: { base: 'sky', style: 'sky', hair: '#17141a' }, v: 2, icon: PNG } },
  dances: { '1700000002000': { at: 1700000002000, name: '춤 이름', yt: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', dev: 'dev1' } },
  taste: { v: { on: ['p:레미', 'f:kpop'], off: ['m:3'] } },
  says: { '노래|방송|2026-12-01': { at: 1700000003000, text: '나만 보는 말', feel: '뭉클' } },
  hearts: { 'c-abc|k-1': { at: 1700000004000 } }
});

function build({ missing = false } = {}) {
  const repo = createMemoryV5KeepsRepo({ missing, now: () => '2026-12-01T00:00:00.000Z' });
  const service = createV5KeepService({ repo, productId: PRODUCT, now: () => Date.parse('2026-12-01T00:00:00.000Z') });
  const authenticate = async request => {
    const subjectId = request.headers?.account;
    if (!subjectId) throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.');
    return principal(subjectId);
  };
  const handler = createV5KeepHandler({ authenticate, service, productId: PRODUCT, allowedOrigins: [ORIGIN] });
  return { repo, service, handler };
}
const call = (handler, method, path, { body, account, origin = ORIGIN, key } = {}) => handler({
  method, path, query: new URLSearchParams(),
  headers: {
    ...(account ? { account } : {}),
    ...(origin ? { origin } : {}),
    ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    ...(key ? { 'idempotency-key': key } : {})
  },
  body: body !== undefined ? JSON.stringify(body) : ''
});

test('#3213 내 체험 기록 읽기·쓰기와 판 번호, 판이 어긋나면 409 와 지금 값', async () => {
  const { handler } = build();
  assert.equal((await call(handler, 'GET', '/api/v5/keep')).status, 401, '로그인 없이는 읽지 못한다');
  const empty = await call(handler, 'GET', '/api/v5/keep', { account: 'alice' });
  assert.deepEqual([empty.status, empty.body], [200, { data: {}, rev: 0 }]);
  const data = sample();
  const put = await call(handler, 'PUT', '/api/v5/keep', { account: 'alice', body: { data, rev: 0 } });
  assert.equal(put.status, 200);
  assert.deepEqual([put.body.rev, put.body.data], [1, data]);
  assert.deepEqual((await call(handler, 'GET', '/api/v5/keep', { account: 'alice' })).body, { data, rev: 1 });
  // 다른 기기가 낡은 판(0)으로 보내면 409 와 지금 값(판 1 · 지금 내용)을 돌려주고 덮지 않는다.
  const later = { ...data, stubs: { ...data.stubs, '다른|무대|2026-12-02': { at: 1700000009999, last: 1700000009999, n: 1, m: 1 } } };
  const stale = await call(handler, 'PUT', '/api/v5/keep', { account: 'alice', body: { data: later, rev: 0 } });
  assert.equal(stale.status, 409);
  assert.deepEqual([stale.body.error.code, stale.body.error.rev, stale.body.error.data], ['keep_conflict', 1, data]);
  assert.deepEqual((await call(handler, 'GET', '/api/v5/keep', { account: 'alice' })).body.data, data, '어긋난 쓰기는 덮지 않는다');
  const next = await call(handler, 'PUT', '/api/v5/keep', { account: 'alice', body: { data: later, rev: 1 } });
  assert.deepEqual([next.status, next.body.rev, next.body.data], [200, 2, later]);
  // 다른 회원은 자기 것만 본다.
  assert.deepEqual((await call(handler, 'GET', '/api/v5/keep', { account: 'bob' })).body, { data: {}, rev: 0 });
  assert.equal((await call(handler, 'PUT', '/api/v5/keep', { account: 'alice', body: { data: later, rev: 1 }, origin: '' })).status, 403, '쓰기는 출처가 있어야 한다');
  assert.equal((await call(handler, 'PUT', '/api/v5/keep', { account: 'alice', body: { data: later } })).status, 400, '판 번호가 있어야 한다');
  assert.equal((await call(handler, 'PUT', '/api/v5/keep', { account: 'alice', body: { data: later, rev: -1 } })).status, 400);
  assert.equal((await call(handler, 'POST', '/api/v5/keep', { account: 'alice', body: {} })).status, 405);
});

test('#3376 친구 · 추천 트리의 공감은 본인 기록에만 남고, 그 칸을 모르는 화면이 저장해도 지워지지 않는다', async () => {
  const { handler } = build(), put = (data, rev, account = 'alice') => call(handler, 'PUT', '/api/v5/keep', { account, body: { data, rev } });
  assert.equal((await put({ hearts: { 'g-a|m1': { at: 1 } } }, 0)).status, 200);
  const old = await put({ stubs: {} }, 1);
  assert.deepEqual([old.status, old.body.data.hearts], [200, { 'g-a|m1': { at: 1 } }]);
  assert.deepEqual((await put({ hearts: {} }, 2)).body.data.hearts, {}, '빈 칸을 보내면 비운다');
  for (const bad of [{ 'g-a|m1': {} }, { 'g-a|m1': { at: 1, n: 3 } }, { 'g-a|m1': 1 }]) assert.equal((await put({ hearts: bad }, 3)).status, 400, JSON.stringify(bad));
  assert.deepEqual((await call(handler, 'GET', '/api/v5/keep', { account: 'bob' })).body.data, {});
});

test('#3213 받는 내용은 여덟 칸만, 칸마다 모양과 길이, 작은 그림은 그림 자료와 크기', async () => {
  const { handler } = build();
  let rev = 0;
  const send = async data => {
    const res = await call(handler, 'PUT', '/api/v5/keep', { account: 'alice', body: { data, rev } });
    if (res.status === 200) rev = res.body.rev;
    return res;
  };
  assert.equal((await send(sample())).status, 200);
  assert.deepEqual(Object.keys(sample()).sort(), [...V5_KEEP_COLUMNS].sort());
  // 모르는 칸(최근 본 것·찾은 말을 보내려는 경우 포함)
  for (const extra of ['seen', 'found', 'recent', 'words']) {
    assert.equal((await send({ ...sample(), [extra]: { a: 1 } })).status, 400, extra);
  }
  assert.equal((await send({ stubs: [] })).status, 400, '칸은 객체여야 한다');
  assert.equal((await send({ moments: { 1700000000000: { at: 1700000000000 } } })).status, 400, '순간에는 영상 번호가 있어야 한다');
  assert.equal((await send({ stubs: { 'k': { at: 1, n: 1, m: 5 } } })).status, 400, '티켓 종이는 1~4');
  assert.equal((await send({ seats: { '한줄': { v: 'dQw4w9WgXcQ', name: '자리' } } })).status, 400, '자리 열쇠에는 공연과 자리가 줄로 나뉜다');
  assert.equal((await send({ taste: { v: { on: ['ok'], off: [3] } } })).status, 400, '취향은 글자만');
  assert.equal((await send({ taste: { other: { on: [] } } })).status, 400);
  assert.equal((await send({ moments: { 'abc': { at: 1, id: 'x' } } })).status, 400, '순간 열쇠는 남긴 때(숫자)');
  assert.equal((await send({ chars: { c: { id: 'c', name: '이름', icon: 'https://example.com/a.png' } } })).status, 400, '작은 그림은 그림 자료만');
  assert.equal((await send({ chars: { c: { id: 'c', name: '이름', icon: 'data:text/html;base64,PHNjcmlwdD48L3NjcmlwdD4=' } } })).status, 400);
  assert.equal((await send({ chars: { c: { id: 'c', name: '이름', icon: 'data:image/png;base64,' + 'A'.repeat(70000) } } })).status, 400, '작은 그림은 64KB까지');
  assert.equal((await send({ chars: { c: { id: 'c', name: '이름', icon: SVG } } })).status, 200, 'SVG 그림 자료');
  assert.equal((await send({ chars: { c: { id: 'c', name: '이름', icon: WEBP } } })).status, 200, 'WebP 그림 자료');
  assert.equal((await send({ chars: { c: { id: 'c', name: '이름', icon: 'data:image/svg+xml,%3Csvg%3E%3Cscript%3Ex%3C/script%3E%3C/svg%3E' } } })).status, 400, '그림 안에 스크립트 금지');
  // 글자 수와 개수
  assert.equal((await send({ moments: { 1700000000000: { at: 1700000000000, id: 'x', memo: '가'.repeat(V5_KEEP_LIMITS.text + 1) } } })).status, 400);
  const tooMany = {}; for (let i = 0; i < V5_KEEP_LIMITS.entries + 1; i += 1) tooMany[String(1700000000000 + i)] = { at: 1700000000000 + i, id: 'x' };
  assert.equal((await send({ moments: tooMany })).status, 400, '칸마다 3,000개까지');
  // 2MB 넘기
  const big = { moments: {} };
  for (let i = 0; i < 700; i += 1) big.moments[String(1700000000000 + i)] = { at: 1700000000000 + i, id: 'x', memo: '가'.repeat(1500) };
  const huge = await send(big);
  assert.equal(huge.status, 413);
  assert.equal(huge.body.error.code, 'keep_too_large');
});

test('#3213 표가 아직 없으면 읽기도 쓰기도 503 이고 다른 화면은 계속 돈다', async () => {
  const { handler } = build({ missing: true });
  const read = await call(handler, 'GET', '/api/v5/keep', { account: 'alice' });
  const write = await call(handler, 'PUT', '/api/v5/keep', { account: 'alice', body: { data: sample(), rev: 0 } });
  for (const res of [read, write]) {
    assert.equal(res.status, 503);
    assert.equal(res.body.error.code, 'v5_keep_unavailable');
    assert.equal(res.body.error.message, '아직 체험 기록을 저장할 수 없어요.');
  }
  assert.equal(V5_KEEPS_TABLE, 'lovetree_v5_keeps');
  assert.equal(handlerForPath('/api/v5/keep'), 'v5Keep');
  assert.deepEqual(handlerForPath('/api/v5/keep/more'), 'storage');
});

test('#3213 중계는 /api/v5/keep 의 GET·PUT 만 넘긴다', async () => {
  const env = { LOVETREE_API_ORIGIN: 'https://api.lovetree.example' };
  for (const [method, allowed] of [['GET', true], ['PUT', true], ['POST', false], ['DELETE', false]]) {
    const calls = [];
    const proxy = createProxy({ fetcher: async (url, init) => { calls.push([url, init.method, init.headers.get('cookie')]); return Response.json({ data: {}, rev: 0 }); } });
    const body = method === 'PUT' ? JSON.stringify({ data: {}, rev: 0 }) : null;
    const request = new Request(ORIGIN + '/api/v5/keep', { method, headers: { 'content-type': 'application/json', cookie: 'session=fixture' }, ...(body ? { body } : {}) });
    const response = await proxy({ request, env });
    assert.equal(response.status, allowed ? 200 : 405, method);
    assert.deepEqual(calls, allowed ? [[env.LOVETREE_API_ORIGIN + '/api/v5/keep', method, 'session=fixture']] : []);
  }
});

test('#3213 탈퇴 대기에는 체험 기록이 남고 되살리면 그대로이며 실제 삭제에서 함께 사라진다', async () => {
  assert.ok(ACCOUNT_USER_TABLES.some(entry => entry.table === 'lovetree_v5_keeps' && entry.where === 'subject_id = $2'));
  const repo = createMemoryAccountRepo();
  const USER = 'keep-user', OTHER = 'keep-other';
  for (const subject of [USER, OTHER]) {
    repo.seed('lovetree_workspaces', { productId: PRODUCT, subjects: [subject] });
    repo.seed('lovetree_v5_keeps', { productId: PRODUCT, subjects: [subject] });
  }
  const account = createAccountService({ repo, productId: PRODUCT, now: () => new Date('2026-12-01T00:00:00.000Z') });
  const pending = await account.deleteAccount(principal(USER), { confirm: '탈퇴합니다' });
  assert.equal(pending.pendingDeletion, true);
  assert.equal(repo.rowCount('lovetree_v5_keeps', USER), 1, '대기 중에는 지우지 않는다');
  assert.equal(await account.restorePending(principal(USER)), true);
  assert.equal(repo.rowCount('lovetree_v5_keeps', USER), 1, '되살리면 그대로 남는다');
  await account.deleteAccount(principal(USER), { confirm: '탈퇴합니다' });
  const done = await account.finalizeExpiredPendingSubject({ subjectId: USER });
  assert.equal(done.deleted, true);
  assert.equal(repo.rowCount('lovetree_v5_keeps', USER), 0, '실제 삭제에서 함께 지운다');
  assert.equal(repo.rowCount('lovetree_v5_keeps', OTHER), 1, '다른 회원의 것은 남는다');
  assert.equal(subjectHash(USER).length, 64);
});
