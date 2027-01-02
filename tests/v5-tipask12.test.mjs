import test from 'node:test';
import assert from 'node:assert/strict';
import { createV5ShowAskHandler, createV5ShowAskService } from '../server/v5-show-ask-service.js';
import { createMemoryV5ShowAsksRepo } from '../server/testing/memory-v5-show-asks-repo.js';
import { authenticate, caller, people, PRODUCT, ORIGIN, relayed } from './helpers/v5-posts-3376.mjs';
import { createRateLimiter } from '../server/rate-limit.js';
const ASK = '/api/v5/show-asks', TIP = '/api/v5/tips';
const opts = { authenticate, productId: PRODUCT, allowedOrigins: [ORIGIN] };
test('공연 신청에 두 갈래를 더하고 본인만 읽고 삭제한다', async () => {
  const { admin } = people(), call = caller(createV5ShowAskHandler({ ...opts, service: createV5ShowAskService({ repo: createMemoryV5ShowAsksRepo(), admin, productId: PRODUCT }) }));
  for (const kind of ['cover', 'play']) {
    assert.equal((await call('', 'POST', ASK, { kind, what: '신청' })).status, 401);
    assert.equal((await call('alice', 'POST', ASK, { kind, what: '신청', subjectId: 'bob' })).status, 400);
    const sent = await call('alice', 'POST', ASK, { kind, what: '신청' });
    assert.equal(sent.status, 201);
    assert.equal(sent.body.ask.kind, kind);
    assert.equal((await call('bob', 'DELETE', ASK + '/' + sent.body.ask.id)).body.removed, false);
  }
  assert.equal((await call('alice', 'GET', ASK)).body.asks.length, 2);
  assert.equal((await call('bob', 'GET', ASK)).body.asks.length, 0);
});
test('제보는 손님도 보내고 식별값을 저장하지 않는다', async () => {
  const { createV5TipHandler, createV5TipService } = await import('../server/v5-tip-service.js');
  const rows = [], repo = { add: async row => { rows.push(row); return {}; } };
  const call = caller(createV5TipHandler({ ...opts, service: createV5TipService({ repo, productId: PRODUCT }) }));
  for (const who of ['', 'alice']) assert.equal((await call(who, 'POST', TIP, { ref: 'abc@12', kind: 'who', text: '' })).status, 201);
  assert.deepEqual(rows.map(({ id, ...row }) => row), Array(2).fill({ productId: PRODUCT, ref: 'abc@12', kind: 'who', text: '', most: 2000 }));
  assert.equal((await call('', 'POST', TIP, { ref: '', kind: 'want', text: 'sample@example.test 010-1234-5678' })).status, 201);
  assert.equal(rows.at(-1).text, '[이메일] [전화번호]');
  assert.equal((await call('alice', 'GET', TIP)).status, 405);
  assert.equal((await call('', 'POST', TIP, { ref: '', kind: 'want', text: '다음 문제' }, { origin: 'https://other.example' })).status, 403);
  for (const body of [{ ref: 'abc', kind: 'etc', text: '' }, { ref: '', kind: 'dead', text: '' }, { ref: 'abc', kind: 'bad', text: '' }, { ref: 'a'.repeat(61), kind: 'who', text: '' }, { ref: '', kind: 'want', text: '가'.repeat(201) }, { ref: 'abc', kind: 'dead', text: '', visitor: 'device' }]) assert.equal((await call('', 'POST', TIP, body)).status, 400);
  assert.equal(await relayed('POST', TIP), 200);
});
test('제보 표가 없거나 가득 차면 성공했다고 답하지 않는다', async () => {
  const { createV5TipHandler, createV5TipService } = await import('../server/v5-tip-service.js');
  for (const [reply, status] of [[{ missing: true }, 503], [{ full: true }, 429]]) {
    const service = createV5TipService({ productId: PRODUCT, repo: { add: async () => reply } });
    const call = caller(createV5TipHandler({ ...opts, service }));
    assert.equal((await call('', 'POST', TIP, { ref: '', kind: 'want', text: '다음 문제' })).status, status);
  }
  const limiter = createRateLimiter({ now: () => 1000 }), service = createV5TipService({ productId: PRODUCT, rateLimiter: limiter, repo: { add: async () => ({}) } });
  const call = caller(createV5TipHandler({ ...opts, service, rateLimiter: limiter }));
  for (let i = 0; i < 6; i++) assert.equal((await call('alice', 'POST', TIP, { ref: '', kind: 'want', text: '다음 문제' })).status, 201);
  assert.equal((await call('alice', 'POST', TIP, { ref: '', kind: 'want', text: '다음 문제' })).status, 429);
});

test('내 자료 내려받기: 본인 신청만 넣고 읽지 못하거나 회원이 바뀌면 멈춘다', async () => {
  const { ownAsks } = await import('../public/v51/own-asks.mjs');
  const { admin } = people(), handler = createV5ShowAskHandler({ ...opts, service: createV5ShowAskService({ repo: createMemoryV5ShowAsksRepo(), admin, productId: PRODUCT }) });
  const call = caller(handler);
  await call('alice', 'POST', ASK, { kind: 'cover', what: '내 신청' });
  await call('bob', 'POST', ASK, { kind: 'play', what: '남의 신청' });
  const file = {}, same = () => {};
  await ownAsks(file, same, async (url, options) => {
    assert.equal(url, ASK); assert.equal(options.credentials, 'same-origin');
    const result = await call('alice', 'GET', ASK);
    return Response.json(result.body, { status: result.status });
  });
  assert.deepEqual(file.showAsks.map(row => [row.kind,row.what]), [['cover','내 신청']]);
  const empty = {};
  await assert.rejects(ownAsks(empty, same, async () => new Response(null, { status: 500 })));
  assert.deepEqual(empty, {});
  let changed = false;
  await assert.rejects(ownAsks(empty, () => { if (changed) throw Error('session'); }, async () => { changed = true; return Response.json({ on: true, asks: [] }); }), /session/);
  assert.deepEqual(empty, {});
});
