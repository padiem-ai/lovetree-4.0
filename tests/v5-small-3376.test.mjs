// #3376 작은 것들: 다음 공연 투표 · 단짝 · 추천 트리 즐겨찾기, 공연 요청, 직캠 추천, 러비들이 멈춘 초.
// 남의 것 · 차단과 비공개 · 표가 없을 때 · 운영자만 하는 일을 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryV5PicksRepo } from '../server/testing/memory-v5-picks-repo.js';
import { createMemoryV5ShowAsksRepo } from '../server/testing/memory-v5-show-asks-repo.js';
import { createMemoryV5FanSeatsRepo } from '../server/testing/memory-v5-fan-seats-repo.js';
import { createV5PicksHandler, createV5PicksService, V5_PALS } from '../server/v5-picks-service.js';
import { createV5ShowAskHandler, createV5ShowAskService, V5_ASK_LIMITS } from '../server/v5-show-ask-service.js';
import { createV5FanSeatHandler, createV5FanSeatService, V5_SEAT_LIMITS } from '../server/v5-fan-seat-service.js';
import { createV5StopsHandler, createV5StopsService, gatherStops, readVideos } from '../server/v5-stops-service.js';
import { createCommunityService } from '../server/community-service.js';
import { ACCOUNT_USER_TABLES } from '../server/db/account-postgres.js';
import { FUTURE, ORIGIN, PRODUCT, authenticate, caller, people, relayed } from './helpers/v5-posts-3376.mjs';

const VOTE = '/api/v5/next-votes', PAL = '/api/v5/pals', STAR = '/api/v5/stars', ASK = '/api/v5/show-asks', SEAT = '/api/v5/fan-seats';
const ASK_ADMIN = '/api/admin/show-asks', SEAT_ADMIN = '/api/admin/fan-seats';
const STAGE = 'stage000001', FAN = 'fancam00001', codeOf = res => [res.status, res.body.error?.code];
function world({ missing = false, hasWorkspace } = {}) {
  const who = people(), on = { authenticate, productId: PRODUCT, allowedOrigins: [ORIGIN] }, { gate, handleRepo, admin, communityRepo } = who;
  const picks = createMemoryV5PicksRepo({ missing, hasWorkspace }), asks = createMemoryV5ShowAsksRepo({ missing, hasWorkspace }), seats = createMemoryV5FanSeatsRepo({ missing, hasWorkspace });
  const handlers = [
    [/^\/api\/v5\/(?:next-votes|pals|stars)$/, createV5PicksHandler({ ...on, service: createV5PicksService({ repo: picks, gate, productId: PRODUCT }) })],
    [/show-asks/, createV5ShowAskHandler({ ...on, service: createV5ShowAskService({ repo: asks, handleRepo, admin, productId: PRODUCT }) })],
    [/fan-seats/, createV5FanSeatHandler({ ...on, service: createV5FanSeatService({ repo: seats, gate, report: who.reporterWith(), handleRepo, admin, productId: PRODUCT }) })]
  ];
  const call = caller(request => handlers.find(([path]) => path.test(request.path))[1](request));
  const ops = createCommunityService({ communityRepo, shareRepo: {}, workspaceRepo: {}, productId: PRODUCT, admin, postStores: { seat: seats } });
  const sendSeat = async (account, video = FAN, more = {}) => call(account, 'POST', SEAT, { stage: STAGE, video, title: '왼쪽 자리', ...more });
  const approve = (id, state = 'ok') => call('admin', 'PUT', SEAT_ADMIN, { id, state });
  return { ...who, call, ops, picks, asks, seats, sendSeat, approve };
}

test('투표: 세 개까지, 다시 누르면 거둔다. 남에게는 수만 보인다', async () => {
  const w = world(), vote = (account, what, on = true) => w.call(account, 'PUT', VOTE, { what, on });
  assert.deepEqual((await vote('bob', '노래하나')).body, { on: true, votes: { 노래하나: 1 }, mine: ['노래하나'] });
  await vote('bob', '노래하나'); await vote('bob', 'b'); await vote('bob', 'c');
  assert.deepEqual(codeOf(await vote('bob', 'd')), [409, 'too_many_picks']);
  await vote('alice', '노래하나');
  const seen = (await w.call('', 'GET', VOTE + '?what=' + encodeURIComponent('노래하나,b,없는것'))).body;
  assert.deepEqual(seen, { on: true, votes: { 노래하나: 2, b: 1, 없는것: 0 }, mine: [] });
  assert.deepEqual((await vote('bob', 'b', false)).body, { on: true, votes: { b: 0 }, mine: ['c', '노래하나'] });
  assert.deepEqual((await w.call('alice', 'GET', VOTE)).body, { on: true, votes: {}, mine: ['노래하나'] }, '묻지 않은 항목의 이름은 나가지 않는다');
  for (const body of [{ what: '띄어 쓰기', on: true }, { what: '', on: true }, { what: 'a', on: 1 }, { what: 'a'.repeat(25), on: true }, { what: 'a', on: true, who: 'bob' }]) assert.deepEqual(codeOf(await w.call('bob', 'PUT', VOTE, body)), [400, 'invalid_pick']);
});

test('단짝: 하나만 고르고, 다섯 사람이 되기 전에는 나눈 수를 주지 않는다', async () => {
  const w = world(), pick = (account, pal) => w.call(account, 'PUT', PAL, { pal });
  await pick('bob', 'wave');
  assert.deepEqual((await pick('bob', 'heart')).body, { on: true, mine: 'heart', total: 1, pals: null });
  for (const account of ['alice', 'carol', 'ai']) await pick(account, 'wave');
  assert.equal((await w.call('', 'GET', PAL)).body.pals, null);
  const five = (await pick('admin', 'wave')).body;
  assert.deepEqual([five.total, five.pals.wave, five.pals.heart, Object.keys(five.pals).length], [5, 4, 1, V5_PALS.length]);
  assert.deepEqual((await pick('bob', null)).body, { on: true, mine: null, total: 4, pals: null });
  assert.deepEqual(codeOf(await pick('bob', 'nobody')), [400, 'invalid_pick']);
});

test('추천 트리 즐겨찾기: 내 것만 읽고 바뀐다. 로그인해야 한다', async () => {
  const w = world(), star = (account, key, on = true) => w.call(account, 'PUT', STAR, { key, on });
  assert.deepEqual((await star('bob', 's0')).body, { key: 's0', on: true });
  await star('bob', 'tree-b'); await star('alice', 's0'); await star('alice', 's0', false);
  assert.deepEqual((await w.call('bob', 'GET', STAR)).body, { on: true, stars: ['tree-b', 's0'] });
  assert.deepEqual((await w.call('alice', 'GET', STAR)).body, { on: true, stars: [] });
  assert.equal((await w.call('', 'GET', STAR)).status, 401);
  assert.deepEqual(codeOf(await star('bob', '../x')), [400, 'invalid_pick']);
});

test('공연 요청: 쓴 회원과 운영자만 본다. 남의 요청은 삭제하지 못한다', async () => {
  const w = world(), sent = await w.call('bob', 'POST', ASK, { kind: 'open', what: ' 그 노래  2026 ' });
  assert.equal(sent.status, 201);
  const { ask } = sent.body;
  assert.deepEqual([ask.kind, ask.what, ask.state, Object.keys(ask)], ['open', '그 노래  2026', 'wait', ['id', 'kind', 'what', 'state', 'at']]);
  assert.equal((await w.call('bob', 'POST', ASK, { kind: 'open', what: '그 노래  2026' })).body.ask.id, ask.id, '같은 요청은 하나다');
  assert.deepEqual((await w.call('alice', 'GET', ASK)).body, { on: true, asks: [] });
  assert.deepEqual((await w.call('alice', 'DELETE', ASK + '/' + ask.id)).body, { removed: false });
  assert.equal((await w.call('bob', 'GET', ASK)).body.asks.length, 1);
  for (const account of ['alice', 'bob', 'tess']) {
    assert.equal((await w.call(account, 'GET', ASK_ADMIN)).status, 403, account);
    assert.equal((await w.call(account, 'PUT', ASK_ADMIN, { id: ask.id, state: 'ok' })).status, 403, account);
  }
  assert.equal((await w.call('', 'GET', ASK_ADMIN)).status, 401);
  assert.deepEqual((await w.call('admin', 'GET', ASK_ADMIN)).body.asks.map(row => [row.id, row.handle]), [[ask.id, 'bob_h']]);
  assert.deepEqual((await w.call('admin', 'PUT', ASK_ADMIN, { id: ask.id, state: 'ok' })).body, { id: ask.id, state: 'ok' });
  assert.deepEqual(codeOf(await w.call('admin', 'PUT', ASK_ADMIN, { id: 'ak.' + 'z'.repeat(24), state: 'ok' })), [404, 'ask_not_found']);
  assert.equal((await w.call('bob', 'GET', ASK)).body.asks[0].state, 'ok');
  assert.deepEqual((await w.call('bob', 'DELETE', ASK + '/' + ask.id)).body, { removed: true });
  for (const body of [{ kind: 'open', what: '가' }, { kind: 'etc', what: '노래' }, { kind: 'sync', what: '가'.repeat(201) }, { kind: 'open', what: '노래', state: 'ok' }]) assert.deepEqual(codeOf(await w.call('bob', 'POST', ASK, body)), [400, 'invalid_ask']);
  for (let i = 0; i < V5_ASK_LIMITS.perDay; i += 1) await w.call('carol', 'POST', ASK, { kind: 'open', what: '요청 ' + i });
  assert.deepEqual(codeOf(await w.call('carol', 'POST', ASK, { kind: 'open', what: '하나 더' })), [429, 'too_many_asks']);
});

test('직캠 추천: 운영자가 확인하기 전에는 보낸 사람만 본다. 확인과 거두기는 운영자만 한다', async () => {
  const w = world(), sent = await w.sendSeat('bob', FAN, { song: '노래', gap: 1.234 });
  assert.deepEqual([sent.status, sent.body.state], [201, 'wait']);
  const { id } = sent.body, list = account => w.call(account, 'GET', SEAT + '?stage=' + STAGE).then(res => res.body);
  assert.deepEqual((await list('alice')).seats, []);
  assert.deepEqual((await list('bob')).mine.map(row => [row.id, row.state, row.gap]), [[id, 'wait', 1.23]]);
  assert.deepEqual((await w.sendSeat('alice')).body, { state: 'wait', had: true }, '먼저 보낸 사람이 누구인지는 말하지 않는다');
  assert.deepEqual(codeOf(await w.call('alice', 'POST', SEAT + '/' + id + '/reports', { why: 'rude' })), [404, 'seat_not_found'], '확인 전의 것은 있는지도 모른다');
  for (const account of ['alice', 'bob', 'tess']) {
    assert.equal((await w.call(account, 'PUT', SEAT_ADMIN, { id, state: 'ok' })).status, 403, account);
    assert.equal((await w.call(account, 'GET', SEAT_ADMIN)).status, 403, account);
  }
  assert.deepEqual((await w.call('admin', 'GET', SEAT_ADMIN)).body.seats.map(row => [row.id, row.handle, row.hidden]), [[id, 'bob_h', false]]);
  await w.approve(id);
  const seat = (await list('alice')).seats[0];
  assert.deepEqual([seat.id, seat.handle, seat.title, seat.song, seat.own], [id, 'bob_h', '왼쪽 자리', '노래', false]);
  const guest = (await list('')).seats[0];
  assert.deepEqual(Object.keys(guest), ['id', 'stage', 'video', 'title', 'song', 'gap', 'own', 'at'], '손님에게는 누가 보냈는지 주지 않는다');
  assert.deepEqual((await w.call('alice', 'DELETE', SEAT + '/' + id)).body, { removed: false }, '남의 것은 삭제하지 못한다');
  await w.approve(id, 'no');
  assert.deepEqual((await list('alice')).seats, []);
  await w.approve(id);
  assert.deepEqual((await w.call('bob', 'DELETE', SEAT + '/' + id)).body, { removed: true });
  assert.deepEqual((await list('alice')).seats, []);
});

test('직캠 추천: 차단 · 정지 · 탈퇴 대기한 회원의 것은 보이지 않고, 신고와 운영 숨김이 이어진다', async () => {
  const w = world(), { id } = (await w.sendSeat('bob')).body, seen = async account => (await w.call(account, 'GET', SEAT)).body.seats.length;
  await w.approve(id);
  await w.block('bob', 'alice'); assert.deepEqual([await seen('alice'), await seen('carol')], [0, 1]); await w.unblock('bob', 'alice');
  await w.sanction('bob', 'suspend', FUTURE); assert.deepEqual([await seen('alice'), await seen('')], [0, 0]); await w.sanction('bob', 'lift');
  w.communityRepo.setPendingDeletion({ productId: PRODUCT, subjectId: 'bob', pending: true }); assert.equal(await seen('alice'), 0);
  w.communityRepo.setPendingDeletion({ productId: PRODUCT, subjectId: 'bob', pending: false });
  assert.deepEqual(codeOf(await w.call('bob', 'POST', SEAT + '/' + id + '/reports', { why: 'rude' })), [400, 'cannot_report_own_seat']);
  const report = await w.call('alice', 'POST', SEAT + '/' + id + '/reports', { why: 'copy' });
  assert.equal(report.status, 201);
  assert.deepEqual([await seen('alice'), await seen('carol')], [0, 1]);
  const row = (await w.ops.reports({ subjectId: 'admin' })).find(item => item.id === report.body.id);
  assert.deepEqual([row.targetKind, row.post], ['seat', { missing: false, text: '왼쪽 자리', stage: STAGE, video: FAN, gap: 0 }]);
  assert.equal((await w.ops.moderate({ subjectId: 'admin' }, report.body.id, { status: 'resolved', visibility: 'hidden' })).hidden, true);
  assert.equal(await seen('carol'), 0);
  assert.equal((await w.call('bob', 'GET', SEAT)).body.mine[0].hidden, true);
  await w.approve(id);
  assert.equal(await seen('carol'), 0, '신고로 가린 것은 다시 확인해도 풀리지 않는다');
});

test('직캠 추천: 영상 번호가 아니거나 길거나 범위 밖이면 받지 않고, 기다리는 것은 스무 개까지다', async () => {
  const w = world();
  for (const more of [{ video: STAGE }, { video: 'https://a.b' }, { stage: 'x' }, { title: '가'.repeat(15) }, { gap: 14400 }, { gap: '1' }, { own: 1 }, { state: 'ok' }]) assert.deepEqual(codeOf(await w.sendSeat('bob', FAN, more)), [400, 'invalid_seat'], JSON.stringify(more));
  for (let i = 0; i < V5_SEAT_LIMITS.waiting; i += 1) assert.equal((await w.sendSeat('bob', 'fan' + String(i).padStart(8, '0'))).status, 201);
  assert.deepEqual(codeOf(await w.sendSeat('bob', 'onemore0001')), [429, 'too_many_seats']);
});

const WRITES = [['PUT', VOTE, { what: 'a', on: true }], ['PUT', PAL, { pal: 'wave' }], ['PUT', STAR, { key: 's0', on: true }], ['POST', ASK, { kind: 'open', what: '노래' }], ['POST', SEAT, { stage: STAGE, video: FAN }]];
test('쓰기는 로그인한 회원만, 우리 화면에서만 된다. 쓰기 제한 중에는 투표 · 단짝 · 직캠이 막히고 거두기는 된다', async () => {
  const w = world();
  for (const [method, path, body] of WRITES) {
    assert.equal((await w.call('', method, path, body)).status, 401, path);
    assert.deepEqual(codeOf(await w.call('bob', method, path, body, { origin: 'https://other.example' })), [403, 'origin_forbidden'], path);
  }
  await w.call('bob', 'PUT', VOTE, { what: 'a', on: true });
  await w.sanction('bob', 'restrict_write', FUTURE);
  for (const [method, path, body] of [WRITES[0], WRITES[1], WRITES[4]]) assert.deepEqual(codeOf(await w.call('bob', method, path, body)), [403, 'member_write_restricted'], path);
  assert.equal((await w.call('bob', 'PUT', VOTE, { what: 'a', on: false })).status, 200);
  assert.equal((await w.call('bob', 'PUT', PAL, { pal: null })).status, 200);
});

test('표가 아직 없으면 읽기는 꺼짐, 쓰기는 503 이다. 기록을 저장한 적 없는 회원은 409 다', async () => {
  const w = world({ missing: true }), read = async (account, path) => (await w.call(account, 'GET', path)).body;
  assert.deepEqual([await read('bob', VOTE + '?what=a'), await read('bob', PAL), await read('bob', STAR), await read('bob', ASK), await read('bob', SEAT), await read('admin', ASK_ADMIN), await read('admin', SEAT_ADMIN)], [
    { on: false, votes: {}, mine: [] }, { on: false, mine: null, total: 0, pals: null }, { on: false, stars: [] }, { on: false, asks: [] }, { on: false, seats: [], mine: [] }, { on: false, asks: [] }, { on: false, seats: [] }]);
  for (const [method, path, body] of WRITES) assert.equal((await w.call('bob', method, path, body)).status, 503, path);
  const fresh = world({ hasWorkspace: () => false });
  for (const [method, path, body] of WRITES) assert.deepEqual(codeOf(await fresh.call('bob', method, path, body)), [409, 'workspace_required'], path);
});

test('멈춘 초: 앞뒤 3초를 모아 사람이 많은 자리부터 셋을 주고, 한 사람은 한 자리에서 한 번만 센다', () => {
  const rows = [[10, 'a'], [11, 'a'], [12, 'b'], [13, 'c'], [50, 'a'], [52, 'b'], [90, 'a'], [120, 'b'], [150, 'c']].map(([at, who]) => ({ at, who }));
  const got = gatherStops(rows);
  assert.deepEqual(got.map(spot => spot.n), [3, 2, 1]);
  assert.ok(Math.abs(got[0].at - 11) <= 3 && Math.abs(got[1].at - 51) <= 3);
  assert.deepEqual(gatherStops([]), []);
  const many = Array.from({ length: 20000 }, (_, i) => ({ at: i % 300, who: 'm' + i % 997 })), from = Date.now();
  assert.equal(gatherStops(many).length, 3);
  assert.ok(Date.now() - from < 2000, '순간이 많아도 오래 걸리지 않는다');
  assert.deepEqual([...readVideos('stage000001:1.5,fancam00001')], [['stage000001', 1.5], ['fancam00001', 0]]);
  for (const bad of ['', 'x', 'stage000001:1:2', 'stage000001:글', Array.from({ length: 61 }, (_, i) => 'v' + String(i).padStart(10, '0')).join()]) assert.throws(() => readVideos(bad), error => error.code === 'invalid_videos');
});

test('멈춘 초: 지금 볼 수 있는 트리의 순간만 세고, 답에는 초와 사람 수만 있다', async () => {
  let shares, now = 0, reads = 0;
  const tree = (subjectId, more = {}) => ({ subjectId, treeId: 'tree-' + subjectId, shareId: 'share-' + subjectId, ...more });
  const all = [tree('a'), tree('b'), tree('c'), tree('closed')], stop = (subjectId, momentId, startSeconds, more = {}) => ({ subjectId, treeId: 'tree-' + subjectId, momentId, startSeconds, endSeconds: startSeconds + 8, url: 'https://www.youtube.com/watch?v=' + STAGE, mark: null, title: '새면 안 되는 제목', ...more });
  const repo = { candidates: async () => { reads += 1; return all; }, stops: async () => [stop('a', 'a1', 30), stop('b', 'b1', 31), stop('b', 'b2', 80), stop('c', 'c1', 32), stop('closed', 'x1', 30), stop('a', 'a2', 30, { url: 'https://www.youtube.com/watch?v=othervideo1' })] };
  const call = caller(createV5StopsHandler({ authenticate, productId: PRODUCT, service: createV5StopsService({ repo, productId: PRODUCT, now: () => now, communityRepo: { listPublicTagShares: async () => shares } }) }));
  const ask = async (account = '', gap = '') => (await call(account, 'GET', '/api/v5/stops?videos=' + STAGE + gap)).body;
  shares = all.slice(0, 3);
  assert.deepEqual(await ask(), { on: true, spots: [{ at: 30, n: 3 }, { at: 80, n: 1 }] });
  assert.equal((await ask('bob', ':10')).spots[0].at, 20, '노래의 처음을 맞춘 초로 준다');
  shares = [tree('a', { viewerHiddenOwner: true }), tree('b', { hiddenMomentIds: ['b1'] }), tree('c', { viewerHiddenMoments: ['c1'] })];
  assert.deepEqual((await ask('bob')).spots, [{ at: 80, n: 1 }], '볼 수 있는지는 물을 때마다 다시 본다');
  shares = [];
  assert.deepEqual(await ask(), { on: true, spots: [] });
  assert.equal(reads, 1, '같은 재료는 1분 동안 한 번만 읽는다');
  now = 61_000; await ask(); assert.equal(reads, 2);
  assert.equal((await call('', 'GET', '/api/v5/stops?videos=zz')).status, 400);
});

test('중계는 약속한 길과 방법만 넘기고, 새 표 셋은 계정 삭제 목록에서 기록보다 먼저다', async () => {
  const ask = ASK + '/ak.' + 'a'.repeat(24), seat = SEAT + '/fs.' + 'a'.repeat(24);
  for (const [method, path, status] of [['GET', VOTE, 200], ['PUT', VOTE, 200], ['POST', VOTE, 405], ['GET', PAL, 200], ['PUT', STAR, 200], ['POST', ASK, 200], ['DELETE', ask, 200], ['GET', ask, 405], ['POST', SEAT, 200], ['DELETE', seat, 200],
    ['POST', seat + '/reports', 200], ['DELETE', SEAT + '/abc', 404], ['PUT', SEAT_ADMIN, 200], ['DELETE', SEAT_ADMIN, 405], ['GET', ASK_ADMIN, 200], ['GET', '/api/v5/stops?videos=' + STAGE, 200], ['POST', '/api/v5/stops', 405]]) assert.equal(await relayed(method, path), status, method + ' ' + path);
  const at = name => ACCOUNT_USER_TABLES.findIndex(row => row.table === name);
  for (const name of ['lovetree_v5_picks', 'lovetree_v5_show_asks', 'lovetree_v5_fan_seats']) assert.ok(at(name) >= 0 && at(name) < at('lovetree_workspaces'), name);
});
