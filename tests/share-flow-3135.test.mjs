// #3135 공유로 온 흐름. 사람별 줄 없이 합계만 더하는지, 화면이 길을 실패해도 깨지지 않는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ApiError } from '../server/errors.js';
import { createMemoryShareRepo } from '../server/testing/memory-share-repo.js';
import { createMemoryTreeVisibilityRepo } from '../server/testing/memory-tree-visibility-repo.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryShareFlowRepo } from '../server/testing/memory-share-flow-repo.js';
import { createMemoryAccountSeenRepo } from '../server/testing/memory-account-seen-repo.js';
import { createShareFlowService, createShareFlowHandler } from '../server/share-flow-service.js';
import { createRateLimiter } from '../server/rate-limit.js';
import { createShareFlow, FLOW_KEYS } from '../public/share-flow.js';
import { shareFlowSection } from '../src/admin-view.js';

const PRODUCT = 'lovetree';
const SHARE = 's'.repeat(24);
const OTHER = 'o'.repeat(24);
const CLOCK = Date.parse('2026-03-01T15:30:00Z');

function bag() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: (key) => { data.delete(key); }
  };
}

async function publish(box, { shareId = SHARE, subjectId = 'owner1', treeId = 'tree-1', title = '가져온 트리', visibility = 'public', status = 'active' } = {}) {
  await box.shareRepo.create({ productId: PRODUCT, shareId, subjectId, treeId, entryMomentId: 'moment-1', view: 'book', momentCount: 1 });
  if (status === 'revoked') await box.shareRepo.revoke({ productId: PRODUCT, subjectId, shareId });
  if (visibility === 'public') await box.visibilityRepo.set({ productId: PRODUCT, subjectId, treeId, visibility: 'public' });
  await box.workspaceRepo.commit({
    productId: PRODUCT, subjectId,
    doc: { version: 1, trees: [{ id: treeId, title }] },
    expectedRevision: 0, clientKey: `k-${shareId}`, requestHash: `h-${shareId}`
  });
}

function box() {
  const shareRepo = createMemoryShareRepo();
  const visibilityRepo = createMemoryTreeVisibilityRepo();
  const workspaceRepo = createMemoryWorkspaceRepo();
  const flowRepo = createMemoryShareFlowRepo();
  const seen = createMemoryAccountSeenRepo();
  const hidden = new Set();
  const communityRepo = { isHiddenShare: async ({ shareId }) => hidden.has(shareId) };
  const roles = new Map();
  const admin = {
    roleFor: async (principal) => {
      const role = roles.get(principal.subjectId);
      if (role === 'boom') throw new Error('role');
      return role ?? null;
    }
  };
  let clock = CLOCK;
  const service = createShareFlowService({
    repo: flowRepo, shareRepo, communityRepo, visibilityRepo, workspaceRepo, admin,
    firstSeenAtFor: (input) => seen.firstSeenAt(input),
    productId: PRODUCT, now: () => clock
  });
  return { shareRepo, visibilityRepo, workspaceRepo, flowRepo, seen, hidden, roles, admin, service, setNow(value) { clock = value; } };
}

function post(body, { authenticate = async () => { throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.'); }, admin = null, clientIpTrusted = () => false, headers = {}, rateLimiter = null } = {}) {
  const world = arguments[1]?.world;
  const service = world?.service;
  const handler = createShareFlowHandler({
    authenticate, service, productId: PRODUCT, admin: admin || world?.admin || { roleFor: async () => null },
    clientIpTrusted, rateLimiter
  });
  return handler({ method: 'POST', path: '/api/share-flow', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
}

test('#3135 같은 날 같은 공유는 한 번, 주인 화면과 저장 막힘과 길 실패는 화면을 깨지 않는다', async () => {
  const id = SHARE;
  const calls = [];
  const storage = bag();
  const location = { pathname: '/v5/tree', search: `?t=${id}`, hash: '' };
  let mine = false;
  const flow = createShareFlow({
    location, storage, now: () => Date.parse('2026-03-01T03:00:00Z'), watch: false,
    readTreeMine: () => mine, readMember: () => false,
    fetchImpl: async (_url, init) => { calls.push(JSON.parse(init.body)); }
  });
  flow.scan();
  flow.scan();
  assert.equal(calls.filter((row) => row.step === 'open').length, 1, '같은 날 두 번째는 보내지 않는다');
  assert.equal(calls[0].surface, 'v5');
  assert.equal(calls[0].shareId, id);
  location.search = `?t=${OTHER}`;
  flow.scan();
  assert.equal(calls.filter((row) => row.step === 'open').length, 2, '다른 공유는 같은 날에도 한 번');
  mine = true;
  location.search = `?t=${'u'.repeat(24)}`;
  const before = calls.length;
  flow.scan();
  assert.equal(calls.length, before, '내 트리는 보내지 않는다');
  location.pathname = '/v51/tree';
  location.search = `?t=${id}`;
  mine = false;
  flow.scan();
  assert.equal(calls.at(-1).surface, 'v51', '5.1 은 5 로 세지 않는다');
  location.pathname = '/v41/';
  location.search = '';
  location.hash = `#share/${id}/book`;
  flow.scan();
  assert.equal(calls.at(-1).surface, 'v41');
  assert.equal(calls.at(-1).step, 'open');
  const blocked = createShareFlow({
    location: { pathname: '/v5/tree', search: `?t=${id}`, hash: '' },
    storage: { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } },
    fetchImpl: async () => { throw new Error('down'); },
    readTreeMine: () => false, watch: false
  });
  assert.doesNotThrow(() => blocked.scan());
  const rejected = createShareFlow({
    location: { pathname: '/v5/tree', search: `?t=${id}`, hash: '' },
    storage: bag(), fetchImpl: () => Promise.reject(new Error('down')),
    readTreeMine: () => false, watch: false
  });
  assert.doesNotThrow(() => rejected.scan());
});

test('#3135 7일 전과 뒤, 30일이 지나면 브라우저 값도 삭제한다', async () => {
  const storage = bag();
  let now = Date.parse('2026-03-01T03:00:00Z');
  const calls = [];
  const location = { pathname: '/v5/tree', search: `?t=${SHARE}`, hash: '' };
  const flow = createShareFlow({
    location, storage, now: () => now, watch: false, readTreeMine: () => false, readMember: () => false,
    fetchImpl: async (_url, init) => { calls.push(JSON.parse(init.body)); }
  });
  flow.scan();
  assert.equal(storage.getItem(FLOW_KEYS.day), '2026-03-01');
  assert.equal(storage.getItem(FLOW_KEYS.share), SHARE);
  now += 6 * 86400000;
  flow.scan();
  assert.equal(calls.filter((row) => row.step === 'return_7d').length, 0, '7일 전에는 보내지 않는다');
  now += 86400000;
  flow.scan();
  const back = calls.filter((row) => row.step === 'return_7d');
  assert.equal(back.length, 1);
  assert.equal(back[0].shareId, SHARE);
  assert.equal(storage.getItem(FLOW_KEYS.day), null);
  assert.equal(storage.getItem(FLOW_KEYS.share), null);
  assert.equal(storage.getItem(FLOW_KEYS.sent), '2026-03-01');
  flow.scan();
  assert.equal(calls.filter((row) => row.step === 'return_7d').length, 1, '다시 옴은 한 번');
  now = Date.parse('2026-03-01T03:00:00Z') + 30 * 86400000;
  location.pathname = '/v5/';
  location.search = '';
  flow.scan();
  for (const key of Object.values(FLOW_KEYS)) assert.equal(storage.getItem(key), null, key);
  assert.equal(calls.filter((row) => row.step === 'return_7d').length, 1, '30일에는 다시 보내지 않는다');
});

test('#3135 놀이 끝과 가입은 한 번이고, 주소 기록은 화면을 따라 보낸다', async () => {
  const storage = bag();
  const calls = [];
  let member = false;
  let showing = false;
  let result = null;
  const location = { pathname: '/v5/tree', search: `?t=${SHARE}`, hash: '' };
  const flow = createShareFlow({
    location, storage, now: () => Date.parse('2026-03-01T03:00:00Z'), watch: false,
    readTreeMine: () => false, readMember: () => member, readResult: () => result, readPlayDone: () => showing,
    fetchImpl: async (_url, init) => { calls.push(JSON.parse(init.body)); }
  });
  flow.scan();
  member = true;
  flow.scan();
  flow.scan();
  assert.equal(calls.filter((row) => row.step === 'signup').length, 1);
  assert.equal(calls.find((row) => row.step === 'signup').shareId, SHARE);
  location.pathname = '/v5/result';
  location.search = '';
  result = { clientKey: 'play-1', shareId: '' };
  flow.scan();
  flow.scan();
  assert.equal(calls.filter((row) => row.step === 'play_done' && row.shareId === '').length, 0, '공유 번호 없는 놀이는 빈 번호로 보내지 않는다');
  assert.equal(calls.filter((row) => row.step === 'play_done' && row.shareId === SHARE).length, 1, '오늘 연 공유 번호로 한 번');
  result = { clientKey: 'play-2', shareId: SHARE };
  flow.scan();
  assert.equal(calls.filter((row) => row.step === 'play_done' && row.shareId === SHARE).length, 2, '놀이 하나는 한 번');
  const bareCalls = [];
  const bare = createShareFlow({
    location: { pathname: '/v5/result', search: '', hash: '' },
    storage: bag(), now: () => Date.parse('2026-03-01T03:00:00Z'), watch: false,
    readTreeMine: () => false, readMember: () => false,
    readResult: () => ({ clientKey: 'play-x', shareId: '' }),
    fetchImpl: async (_url, init) => { bareCalls.push(JSON.parse(init.body)); }
  });
  bare.scan();
  bare.scan();
  assert.equal(bareCalls.length, 0, '오늘 공유를 열지 않았으면 다른 놀이는 세지 않는다');
  const oldBag = bag();
  oldBag.setItem(FLOW_KEYS.day, '2026-02-28');
  oldBag.setItem(FLOW_KEYS.share, SHARE);
  const oldCalls = [];
  const old = createShareFlow({
    location: { pathname: '/v5/result', search: '', hash: '' },
    storage: oldBag, now: () => Date.parse('2026-03-01T03:00:00Z'), watch: false,
    readTreeMine: () => false, readMember: () => false,
    readResult: () => ({ clientKey: 'play-y', shareId: '' }),
    fetchImpl: async (_url, init) => { oldCalls.push(JSON.parse(init.body)); }
  });
  old.scan();
  assert.equal(oldCalls.length, 0, '어제 연 공유로는 오늘 놀이를 세지 않는다');
  location.pathname = '/v41/';
  location.hash = `#visit/${SHARE}/book`;
  showing = true;
  flow.scan();
  flow.scan();
  assert.equal(calls.filter((row) => row.surface === 'v41' && row.step === 'play_done').length, 1);
  showing = false;
  flow.scan();
  showing = true;
  flow.scan();
  assert.equal(calls.filter((row) => row.surface === 'v41' && row.step === 'play_done').length, 2, '숨었다 다시 보이면 한 번 더');
  const hist = { pushState() {}, replaceState() {} };
  const loc = { pathname: '/v5/', search: '', hash: '' };
  const hooked = [];
  const wrapped = createShareFlow({
    location: loc, storage: bag(), historyRef: hist, watch: false, readTreeMine: () => false, readMember: () => false,
    fetchImpl: async (_url, init) => { hooked.push(JSON.parse(init.body)); }
  });
  wrapped.start();
  loc.pathname = '/v5/tree';
  loc.search = `?t=${SHARE}`;
  hist.pushState();
  assert.equal(hooked.filter((row) => row.step === 'open').length, 1);
});

test('#3135 서버는 정한 값만 받고, 주인·역할·비공개·취소·없는 공유·오래된 가입은 같은 응답으로 넘긴다', async () => {
  const world = box();
  await publish(world);
  await publish(world, { shareId: OTHER, subjectId: 'owner2', treeId: 'tree-2', title: '다른 트리' });
  const guest = () => post({ surface: 'v5', step: 'open', audience: 'member', shareId: SHARE }, { world });
  const counted = await guest();
  const skipped = await post({ surface: 'v5', step: 'open', audience: 'guest', shareId: OTHER }, {
    world, authenticate: async () => ({ productId: PRODUCT, subjectId: 'owner2' })
  });
  assert.deepEqual(counted.body, { ok: true });
  assert.deepEqual(skipped.body, counted.body, '세었는지 응답으로 알 수 없다');
  assert.equal(skipped.status, 200);
  const rows = await world.flowRepo.rowsFor();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].audience, 'guest', '손님이 회원이라고 적어도 서버가 정한다');
  assert.equal(rows[0].count, 1);
  assert.equal(rows[0].day, '2026-03-02', '한국 시각의 날짜');

  const memberOpen = await post({ surface: 'v5', step: 'open', audience: 'guest', shareId: SHARE }, {
    world, authenticate: async () => ({ productId: PRODUCT, subjectId: 'member1' })
  });
  assert.equal(memberOpen.status, 200);
  assert.equal((await world.flowRepo.rowsFor()).find((row) => row.audience === 'member')?.count, 1);

  for (const role of ['admin', 'ai_customer', 'tester', 'boom']) {
    world.roles.set('member1', role);
    const before = (await world.flowRepo.rowsFor()).reduce((sum, row) => sum + row.count, 0);
    const response = await post({ surface: 'v5', step: 'open', audience: 'member', shareId: SHARE }, {
      world, authenticate: async () => ({ productId: PRODUCT, subjectId: 'member1' })
    });
    assert.equal(response.status, 200);
    assert.equal((await world.flowRepo.rowsFor()).reduce((sum, row) => sum + row.count, 0), before, role);
  }
  world.roles.delete('member1');

  const hiddenId = 'h'.repeat(24);
  await publish(world, { shareId: hiddenId, subjectId: 'owner3', treeId: 'tree-3', title: '숨긴 트리' });
  world.hidden.add(hiddenId);
  const revokedId = 'r'.repeat(24);
  await publish(world, { shareId: revokedId, subjectId: 'owner4', treeId: 'tree-4', title: '취소 트리', status: 'revoked' });
  const privateId = 'p'.repeat(24);
  await publish(world, { shareId: privateId, subjectId: 'owner5', treeId: 'tree-5', title: '비공개 트리', visibility: 'private' });
  const beforeSkip = (await world.flowRepo.rowsFor()).reduce((sum, row) => sum + row.count, 0);
  for (const shareId of [hiddenId, revokedId, privateId, 'm'.repeat(24), '']) {
    const response = await post({ surface: 'v5', step: 'open', audience: 'guest', shareId }, { world });
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { ok: true });
  }
  assert.equal((await world.flowRepo.rowsFor()).reduce((sum, row) => sum + row.count, 0), beforeSkip, '열기는 빈 번호로도 세지 않는다');

  const played = await post({ surface: 'v5', step: 'play_done', audience: 'guest', shareId: '' }, { world });
  assert.equal(played.status, 200);
  assert.equal((await world.flowRepo.rowsFor()).some((row) => row.step === 'play_done'), false, '공유 번호 없는 놀이 끝은 저장하지 않는다');
  const cameBack = await post({ surface: 'v41', step: 'return_7d', audience: 'guest', shareId: '' }, { world });
  assert.equal(cameBack.status, 200);
  assert.equal((await world.flowRepo.rowsFor()).some((row) => row.step === 'return_7d'), false, '공유 번호 없는 다시 옴도 저장하지 않는다');
  const missed = await post({ surface: 'v51', step: 'play_done', audience: 'guest', shareId: privateId }, { world });
  assert.equal(missed.status, 200);
  assert.equal((await world.flowRepo.rowsFor()).some((row) => row.step === 'play_done'), false, '비공개 공유의 놀이도 세지 않는다');
  const countedPlay = await post({ surface: 'v5', step: 'play_done', audience: 'guest', shareId: SHARE }, { world });
  assert.equal(countedPlay.status, 200);
  assert.equal((await world.flowRepo.rowsFor()).find((row) => row.step === 'play_done' && row.shareId === SHARE)?.count, 1);

  for (const body of [
    { surface: 'v4', step: 'open', audience: 'guest', shareId: SHARE },
    { surface: 'v5', step: 'nope', audience: 'guest', shareId: SHARE },
    { surface: 'v5', step: 'open', audience: 'person', shareId: SHARE },
    { surface: 'v5', step: 'open', audience: 'guest', shareId: 'short' },
    { surface: 'v5', step: 'open', audience: 'guest', shareId: SHARE, email: 'a@b.c' }
  ]) {
    const response = await post(body, { world });
    assert.equal(response.status, 400, JSON.stringify(body));
  }
  assert.equal((await post('x'.repeat(513), { world })).status, 400);
  assert.equal((await world.flowRepo.rowsFor()).reduce((sum, row) => sum + row.count, 0), beforeSkip + 1);

  world.seen && await world.seen.recordSeen({ productId: PRODUCT, subjectId: 'oldmember', seenAt: new Date(CLOCK - 25 * 60 * 60 * 1000) });
  const stale = await post({ surface: 'v5', step: 'signup', audience: 'member', shareId: SHARE }, {
    world, authenticate: async () => ({ productId: PRODUCT, subjectId: 'oldmember' })
  });
  assert.equal(stale.status, 200);
  assert.equal((await world.flowRepo.rowsFor()).some((row) => row.step === 'signup'), false, '오래된 계정의 가입은 세지 않는다');
  const guestSignup = await post({ surface: 'v5', step: 'signup', audience: 'member', shareId: SHARE }, { world });
  assert.equal(guestSignup.status, 200);
  assert.equal((await world.flowRepo.rowsFor()).some((row) => row.step === 'signup'), false);
  await world.seen.recordSeen({ productId: PRODUCT, subjectId: 'newmember', seenAt: new Date(CLOCK) });
  const fresh = await post({ surface: 'v5', step: 'signup', audience: 'guest', shareId: SHARE }, {
    world, authenticate: async () => ({ productId: PRODUCT, subjectId: 'newmember' })
  });
  assert.equal(fresh.status, 200);
  assert.equal((await world.flowRepo.rowsFor()).find((row) => row.step === 'signup')?.audience, 'member');

  const broken = await post({ surface: 'v5', step: 'play_done', audience: 'guest', shareId: '' }, {
    world, authenticate: async () => { throw new Error('auth down'); }
  });
  assert.equal(broken.status, 200);
  const returned = await post({ surface: 'v41', step: 'return_7d', audience: 'guest', shareId: '' }, { world });
  assert.equal(returned.status, 200);
  assert.equal((await world.flowRepo.rowsFor()).some((row) => row.step === 'return_7d'), false);
});

test('#3135 합계만 더하고, 탈퇴하면 공유 번호를 비운 줄로 합치고, 동시에 100번을 더한다', async () => {
  const world = box();
  await publish(world);
  await Promise.all(Array.from({ length: 100 }, () => world.service.record({ principal: null, surface: 'v5', step: 'open', shareId: SHARE })));
  const packed = await world.flowRepo.rowsFor();
  assert.equal(packed.length, 1);
  assert.equal(packed[0].count, 100);
  assert.deepEqual(Object.keys(packed[0]).sort(), ['audience', 'count', 'day', 'shareId', 'step', 'surface']);
  await world.flowRepo.add({ day: packed[0].day, surface: 'v5', step: 'open', audience: 'guest', shareId: '', subjectId: 'nope', email: 'a@b.c' });
  await world.flowRepo.add({ day: packed[0].day, surface: 'v5', step: 'open', audience: 'guest', shareId: OTHER });
  await world.flowRepo.add({ day: packed[0].day, surface: 'v5', step: 'open', audience: 'guest', shareId: OTHER });
  assert.equal(await world.flowRepo.fold([SHARE]), 1);
  const folded = await world.flowRepo.rowsFor();
  assert.equal(folded.some((row) => row.shareId === SHARE), false);
  assert.equal(folded.find((row) => row.shareId === '')?.count, 101);
  assert.equal(folded.find((row) => row.shareId === OTHER)?.count, 2, '다른 공유는 그대로');
  const total = folded.reduce((sum, row) => sum + row.count, 0);
  assert.equal(total, 103);
  const foldedView = await world.service.overview();
  assert.equal(foldedView.surfaces.find((row) => row.surface === 'v5').steps.open, 103, '번호를 비운 합계도 흐름에 남는다');
  await world.service.record({ principal: null, surface: 'v5', step: 'play_done', shareId: '' });
  await world.service.record({ principal: null, surface: 'v5', step: 'return_7d', shareId: '' });
  const afterEmpty = await world.service.overview();
  assert.equal(afterEmpty.surfaces.find((row) => row.surface === 'v5').steps.open, 103);
  assert.equal(afterEmpty.surfaces.find((row) => row.surface === 'v5').steps.play_done, 0);
  assert.equal(afterEmpty.surfaces.find((row) => row.surface === 'v5').steps.return_7d, 0);

  const quiet = box();
  quiet.flowRepo.add = async () => false;
  const handler = createShareFlowHandler({
    authenticate: async () => { throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.'); },
    service: quiet.service, productId: PRODUCT, admin: quiet.admin
  });
  // service above still points at the original repo. Build a service whose add returns false.
  const missing = createShareFlowService({
    repo: { async add() { return false; }, async totals() { return []; }, async topOpens() { return []; } },
    shareRepo: quiet.shareRepo, communityRepo: { isHiddenShare: async () => false }, visibilityRepo: quiet.visibilityRepo,
    workspaceRepo: quiet.workspaceRepo, admin: quiet.admin, productId: PRODUCT, now: () => CLOCK
  });
  await publish(quiet);
  const skipped = await createShareFlowHandler({
    authenticate: async () => { throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.'); },
    service: missing, productId: PRODUCT, admin: quiet.admin
  })({ method: 'POST', path: '/api/share-flow', headers: {}, body: JSON.stringify({ surface: 'v5', step: 'open', audience: 'guest', shareId: SHARE }) });
  assert.deepEqual(skipped, { status: 200, body: { ok: true }, headers: { 'cache-control': 'no-store' } });
  assert.equal(handler === handler, true);

  const throwing = createShareFlowService({
    repo: { async add() { throw new Error(`db ${SHARE}`); }, async totals() { throw new Error('db'); }, async topOpens() { return []; } },
    shareRepo: quiet.shareRepo, communityRepo: { isHiddenShare: async () => false }, visibilityRepo: quiet.visibilityRepo,
    workspaceRepo: quiet.workspaceRepo, admin: quiet.admin, productId: PRODUCT, now: () => CLOCK
  });
  const warnings = [];
  const orig = console.warn;
  console.warn = (...args) => { warnings.push(args.join(' ')); };
  try {
    const response = await createShareFlowHandler({
      authenticate: async () => { throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.'); },
      service: throwing, productId: PRODUCT, admin: quiet.admin
    })({ method: 'POST', path: '/api/share-flow', headers: {}, body: JSON.stringify({ surface: 'v5', step: 'open', audience: 'guest', shareId: SHARE }) });
    assert.equal(response.status, 200);
  } finally { console.warn = orig; }
  assert.equal(warnings.some((line) => line.includes(SHARE)), false, '실패 기록에 공유 번호가 없다');
});

test('#3135 횟수는 메모리의 IP 로만 막고, 표와 응답에 IP·회원 번호를 넣지 않는다', async () => {
  const world = box();
  await publish(world);
  const keys = [];
  const limiter = { async rateWindows(key) { keys.push(key); } };
  const ip = '203.0.113.8';
  await post({ surface: 'v5', step: 'open', audience: 'guest', shareId: SHARE }, {
    world,
    authenticate: async () => ({ productId: PRODUCT, subjectId: 'member9' }),
    clientIpTrusted: () => true,
    headers: { 'x-lovetree-client-ip': ip },
    rateLimiter: limiter
  });
  assert.equal(keys.length, 1);
  assert.equal(keys[0].includes(ip), true);
  assert.equal(keys[0].includes('member9'), false, '회원 번호로 막지 않는다');
  assert.equal(JSON.stringify(await world.flowRepo.rowsFor()).includes(ip), false);
  assert.equal(JSON.stringify(await world.flowRepo.rowsFor()).includes('member9'), false);
  const limited = createRateLimiter({ now: () => CLOCK });
  let blocked = null;
  for (let i = 0; i < 61; i += 1) {
    const response = await post({ surface: 'v5', step: 'play_done', audience: 'guest', shareId: '' }, {
      world, clientIpTrusted: () => true, headers: { 'x-lovetree-client-ip': ip }, rateLimiter: limited
    });
    if (response.status === 429) blocked = response;
  }
  assert.equal(blocked?.status, 429);
  assert.equal(JSON.stringify(blocked.body).includes(ip), false);
});

test('#3135 운영센터는 최근 30일을 판별로 보여주고, 비율은 20 미만이면 숨긴다', async () => {
  const world = box();
  await publish(world, { title: '많이 온 트리' });
  await publish(world, { shareId: OTHER, subjectId: 'owner2', treeId: 'tree-2', title: '<가져온>' });
  for (let i = 0; i < 20; i += 1) await world.service.record({ principal: null, surface: 'v5', step: 'open', shareId: SHARE });
  for (let i = 0; i < 10; i += 1) await world.service.record({ principal: null, surface: 'v5', step: 'play_done', shareId: SHARE });
  for (let i = 0; i < 3; i += 1) await world.service.record({ principal: null, surface: 'v51', step: 'open', shareId: OTHER });
  await world.service.record({ principal: null, surface: 'v41', step: 'open', shareId: '' });
  const flow = await world.service.overview();
  assert.equal(flow.surfaces.find((row) => row.surface === 'v5').steps.open, 20);
  assert.equal(flow.surfaces.find((row) => row.surface === 'v51').steps.open, 3);
  assert.equal(flow.surfaces.find((row) => row.surface === 'v41').steps.open, 0, '열기는 빈 번호를 더하지 않는다');
  assert.equal(flow.top[0].title, '많이 온 트리');
  assert.equal(flow.top[0].count, 20);
  assert.equal('shareId' in flow.top[0], false);
  const html = shareFlowSection({ ok: true, payload: { flow } });
  assert.equal(html.includes('<b>0</b>'), true);
  assert.equal(html.includes('열기에 견준 비율'), true);
  assert.equal(html.includes('<small>50%</small>'), true);
  const joined = shareFlowSection({
    ok: true,
    payload: { flow: { surfaces: [{ surface: 'v5', steps: { open: 20, play_done: 4, signup: 10, return_7d: 0 } }], top: [] } }
  });
  assert.equal(joined.includes('열기에 견준 비율'), true);
  assert.equal(joined.includes('<small>20%</small>'), true, '놀이 끝도 열기에 견준다');
  assert.equal(joined.includes('<small>50%</small>'), true, '가입은 놀이 끝이 아니라 열기에 견준다');
  assert.equal(joined.includes('<small>0%</small>'), true);
  assert.equal(html.includes('&lt;가져온&gt;'), true);
  assert.equal(html.includes(SHARE), false);
  assert.equal(html.includes('open'), false);
  const small = shareFlowSection({
    ok: true,
    payload: { flow: { surfaces: [{ surface: 'v5', steps: { open: 19, play_done: 10, signup: 0, return_7d: 0 } }], top: [{ title: '', count: 19 }] } }
  });
  assert.equal(small.includes('<small>'), false, '나누는 수가 20보다 작으면 비율이 없다');
  assert.equal(small.includes('이름 없음'), true);
  assert.equal(small.includes('<p>0</p>'), false);
  const empty = shareFlowSection({ ok: true, payload: { flow: { surfaces: [], top: [] } } });
  assert.equal(empty.includes('<b>0</b>'), true);
  assert.equal(empty.includes('<p>0</p>'), true);
  const failed = shareFlowSection({ ok: false, payload: null });
  assert.equal(failed.includes('불러오지 못했어요'), true);
  assert.equal(failed.includes('공유로 온 흐름'), true);

  const handler = createShareFlowHandler({
    authenticate: async () => ({ productId: PRODUCT, subjectId: 'who' }),
    service: world.service, productId: PRODUCT, admin: world.admin
  });
  world.roles.set('who', null);
  assert.equal((await handler({ method: 'GET', path: '/api/admin/share-flow', headers: {}, body: '' })).status, 403);
  world.roles.set('who', 'tester');
  assert.equal((await handler({ method: 'GET', path: '/api/admin/share-flow', headers: {}, body: '' })).status, 403);
  world.roles.set('who', 'admin');
  const allowed = await handler({ method: 'GET', path: '/api/admin/share-flow', headers: {}, body: '' });
  assert.equal(allowed.status, 200);
  assert.equal(JSON.stringify(allowed.body).includes(SHARE), false);
  assert.equal((await handler({ method: 'GET', path: '/api/share-flow', headers: {}, body: '' })).status, 405);
  assert.equal((await handler({ method: 'POST', path: '/api/share-flow', headers: {}, body: '' })).status, 400);
});

test('#3135 닫히거나 비공개가 된 공유는 제목 없이 지금은 공개되지 않은 공유라고 보인다', async () => {
  const world = box();
  await publish(world, { title: '비밀 제목' });
  for (let i = 0; i < 4; i += 1) await world.service.record({ principal: null, surface: 'v5', step: 'open', shareId: SHARE });
  await world.shareRepo.revoke({ productId: PRODUCT, subjectId: 'owner1', shareId: SHARE });
  let loads = 0;
  const original = world.workspaceRepo.load.bind(world.workspaceRepo);
  world.workspaceRepo.load = async (input) => { loads += 1; return original(input); };
  const closed = await world.service.overview();
  assert.equal(closed.top[0].title, '지금은 공개되지 않은 공유');
  assert.equal(closed.top[0].count, 4);
  assert.equal(JSON.stringify(closed).includes('비밀 제목'), false);
  assert.equal(loads, 0, '닫힌 공유의 제목은 읽지 않는다');

  const priv = box();
  await publish(priv, { title: '가린 제목' });
  await priv.service.record({ principal: null, surface: 'v5', step: 'open', shareId: SHARE });
  await priv.visibilityRepo.set({ productId: PRODUCT, subjectId: 'owner1', treeId: 'tree-1', visibility: 'private' });
  let privLoads = 0;
  const privLoad = priv.workspaceRepo.load.bind(priv.workspaceRepo);
  priv.workspaceRepo.load = async (input) => { privLoads += 1; return privLoad(input); };
  const hiddenTitle = await priv.service.overview();
  assert.equal(hiddenTitle.top[0].title, '지금은 공개되지 않은 공유');
  assert.equal(JSON.stringify(hiddenTitle).includes('가린 제목'), false);
  assert.equal(privLoads, 0);

  const concealed = box();
  await publish(concealed, { shareId: OTHER, subjectId: 'owner2', treeId: 'tree-2', title: '숨긴 제목' });
  await concealed.service.record({ principal: null, surface: 'v5', step: 'open', shareId: OTHER });
  concealed.hidden.add(OTHER);
  let hidLoads = 0;
  const hidLoad = concealed.workspaceRepo.load.bind(concealed.workspaceRepo);
  concealed.workspaceRepo.load = async (input) => { hidLoads += 1; return hidLoad(input); };
  const hid = await concealed.service.overview();
  assert.equal(hid.top[0].title, '지금은 공개되지 않은 공유');
  assert.equal(JSON.stringify(hid).includes('숨긴 제목'), false);
  assert.equal(hidLoads, 0);
  const html = shareFlowSection({ ok: true, payload: { flow: hid } });
  assert.equal(html.includes('지금은 공개되지 않은 공유'), true);
  assert.equal(html.includes('숨긴 제목'), false);
});

test('#3135 표 정의에 사람을 알 수 있는 칸이 없고, 4.1 문구 파일을 건드리지 않는 자리만 읽는다', () => {
  const migration = readFileSync(new URL('../server/db/migrations/share-flow-261223.sql', import.meta.url), 'utf8');
  const schema = readFileSync(new URL('../server/db/schema.sql', import.meta.url), 'utf8');
  const service = readFileSync(new URL('../server/share-flow-service.js', import.meta.url), 'utf8');
  for (const sql of [migration, schema]) {
    const start = sql.indexOf('CREATE TABLE IF NOT EXISTS lovetree_share_flow');
    const create = sql.slice(start, sql.indexOf('COMMENT ON TABLE lovetree_share_flow', start));
    assert.match(create, /PRIMARY KEY \(product_id, day, surface, step, audience, share_id\)/);
    assert.equal(/subject_id|email|user_agent|\bip\b|hash/i.test(create), false);
  }
  assert.equal(/\bvisit\b|share-visits|recordVisit/i.test(service), false);
  assert.equal(schema.split('CREATE TABLE IF NOT EXISTS lovetree_share_flow').length, 2);
});

test('#3135 답은 세기를 기다리지 않고, 많이 밀리면 버리지 않고 다 센 뒤에 답한다', async () => {
  const asked = [];
  let done = 0;
  const service = { record: input => new Promise(resolve => { asked.push(() => { done += 1; resolve(true); }); assert.equal(input.shareId, SHARE); }) };
  const handler = createShareFlowHandler({
    authenticate: async () => { throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.'); }, service, productId: PRODUCT, answerFirst: true
  });
  const send = () => handler({ method: 'POST', path: '/api/share-flow', headers: {}, body: JSON.stringify({ surface: 'v51', step: 'open', audience: 'guest', shareId: SHARE }) });
  for (let i = 0; i < 200; i += 1) assert.deepEqual((await send()).body, { ok: true });
  assert.deepEqual([asked.length, done], [200, 0], '아직 하나도 다 세지 않았는데 모두 답했다');
  let answered = false;
  const last = send().then(() => { answered = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(answered, false, '밀린 것이 많으면 기다린다');
  const idle = handler.waitForIdle();
  for (const finish of asked) finish();
  await Promise.all([last, idle]);
  assert.equal(done, 201, '버린 것이 없다');
});
