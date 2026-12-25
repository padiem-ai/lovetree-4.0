// #3135 사이트맵이 쓰는 공개 트리 목록(GET /api/community/sitemap-shares) — 메모리 저장소 시험.
// 들어가고 빠지는 조건은 둘러보기 목록(discover)의 손님 조건과 같아야 한다. 빠져야 할 여덟 가지를 하나씩 넣어 견준다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTree } from '../src/domain.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryShareRepo } from '../server/testing/memory-share-repo.js';
import { createMemoryCommunityRepo } from '../server/testing/memory-community-repo.js';
import { createCommunityHandler, createCommunityService } from '../server/community-service.js';
import { ROLE_TESTER } from '../server/admin-roles.js';


const PRODUCT = 'lovetree-sitemap-test';
const CLOCK = '2026-12-01T00:00:00.000Z';
const YT = id => 'https://www.youtube.com/watch?v=' + id;

function treeOf(index) {
  const first = createTree({ subject: '윤슬', title: '트리 ' + index, note: '한마디', emotion: '설렘', date: '2026-11-01', url: YT('dQw4w9WgXc' + String(index % 10)) }, CLOCK);
  const second = { ...first.moments[0], id: 'moment-b-' + index, title: '순간 둘', url: YT('dQw4w9WgXc' + String(index % 10)), parentId: first.moments[0].id };
  return { ...first, id: 'tree-' + index, title: '트리 ' + index, moments: [first.moments[0], second] };
}

// 빠져야 할 여덟 가지를 하나씩 넣고, 견줄 둘러보기 목록과 같은 저장소 조합을 돌려준다.
async function world({ publicTrees = 0 } = {}) {
  const workspaceRepo = createMemoryWorkspaceRepo();
  const workspace = createWorkspaceService({ repo: workspaceRepo, productId: PRODUCT });
  const shareRepo = createMemoryShareRepo();
  const visibility = new Map(), discover = new Map(), roles = new Map();
  const communityRepo = createMemoryCommunityRepo({
    roleFor: async ({ subjectId }) => roles.get(subjectId) || null,
    isPrivateTree: (productId, subjectId, treeId) => visibility.get(subjectId + '\0' + treeId) !== 'public',
    isDiscoverOn: (productId, subjectId, treeId) => discover.get(subjectId + '\0' + treeId) === true
  });
  const docs = new Map(), shares = [], pending = [], named = {};
  let seq = 0;
  const make = async (name, { privateTree = false, discoverOn = true, status = 'active', momentCount = 2, sanction = null, pendingDeletion = false, hidden = false, role = null, trees = 1 } = {}) => {
    const owner = 'owner-' + name;
    if (role) roles.set(owner, role);
    const mine = [];
    for (let i = 0; i < trees; i += 1) {
      seq += 1;
      const tree = treeOf(seq);
      mine.push(tree);
      if (!privateTree) visibility.set(owner + '\0' + tree.id, 'public');
      if (discoverOn) discover.set(owner + '\0' + tree.id, true);
      const shareId = ('s' + String(seq).padStart(23, '0')).slice(0, 24);
      shares.push({ productId: PRODUCT, shareId, subjectId: owner, treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', momentCount, status, createdAt: CLOCK });
      named[name + (trees > 1 ? i : '')] = shareId;
      if (hidden) pending.push(() => communityRepo.setShareHidden({ productId: PRODUCT, shareId, hidden: true, actorSubjectId: 'moderator' }));
      if (sanction) pending.push(() => communityRepo.applySanction({ productId: PRODUCT, subjectId: owner, kind: sanction, reason: '시험', actorSubjectId: 'moderator' }));
      if (pendingDeletion) communityRepo.setPendingDeletion({ productId: PRODUCT, subjectId: owner, pending: true });
    }
    docs.set(owner, mine);
  };
  for (let i = 0; i < publicTrees; i += 1) await make('open' + i);
  if (publicTrees === 0) {
    await make('visible1');
    await make('visible2');
    await make('private', { privateTree: true });
    await make('discoveroff', { discoverOn: false });
    await make('revoked', { status: 'revoked' });
    await make('fewmoments', { momentCount: 1 });
    await make('suspended', { sanction: 'suspend' });
    await make('pendingdel', { pendingDeletion: true });
    await make('hidden', { hidden: true });
    await make('tester', { role: ROLE_TESTER });
  }
  for (const [owner, trees] of docs) {
    await workspace.write({ productId: PRODUCT, subjectId: owner }, { state: { version: 1, trees }, expectedRevision: 0, clientKey: 'seed' });
  }
  communityRepo.seedShares(shares);
  for (const run of pending) await run();
  const admin = { roleFor: async ({ subjectId }) => roles.get(subjectId) || null };
  let id = 0;
  const service = createCommunityService({ communityRepo, shareRepo, workspaceRepo, productId: PRODUCT, admin, makeId: () => String(++id).padStart(24, 'c'), now: () => Date.parse(CLOCK) });
  const handle = createCommunityHandler({ authenticate: async () => null, service, productId: PRODUCT });
  return { service, handle, named, shares };
}

const get = (handle, path, query = {}) => handle({ method: 'GET', path, query: new URLSearchParams(query), headers: {}, body: '' });

test('#3135 새 길과 둘러보기 목록은 같은 공유 번호를 준다 — 빠져야 할 여덟 가지를 하나씩 본다', async () => {
  const { service, handle, named } = await world();
  const sitemap = await get(handle, '/api/community/sitemap-shares', { limit: '50' });
  assert.equal(sitemap.status, 200);
  assert.equal(sitemap.headers['cache-control'], 'no-store, max-age=0');
  const listed = await service.discover({ limit: 50 });
  const fromNew = sitemap.body.items.map(item => item.shareId).sort();
  const fromDiscover = listed.items.map(item => item.shareId).sort();
  assert.deepEqual(fromNew, fromDiscover, '새 길과 둘러보기 목록(손님)이 같은 공유 번호를 준다');
  assert.deepEqual(fromNew, [named.visible1, named.visible2].sort(), '공개된 둘만 남는다');
  for (const name of ['private', 'discoveroff', 'revoked', 'fewmoments', 'suspended', 'pendingdel', 'hidden', 'tester']) {
    assert.equal(fromNew.includes(named[name]), false, name + ' 이 빠진다');
  }
  // 돌려주는 것은 shareId 와 updatedAt 뿐이다 — 제목 · 회원 번호 · 이름은 없다.
  assert.deepEqual(Object.keys(sitemap.body).sort(), ['items', 'nextCursor']);
  for (const item of sitemap.body.items) assert.deepEqual(Object.keys(item).sort(), ['shareId', 'updatedAt']);
  assert.equal(JSON.stringify(sitemap.body).includes('owner-'), false, '회원 번호는 넣지 않는다');
  assert.equal(sitemap.body.nextCursor, null, '한 쪽에 다 들어가면 다음 쪽이 없다');
});

test('#3135 쪽을 넘길 때 겹치거나 빠지는 것이 없고, 5,000개가 넘어도 5,000개까지 준다', async () => {
  const { handle } = await world({ publicTrees: 5010 });
  const seen = new Set();
  let cursor = '';
  let requests = 0;
  for (;;) {
    const page = await get(handle, '/api/community/sitemap-shares', { limit: '1000', ...(cursor ? { cursor } : {}) });
    assert.equal(page.status, 200);
    requests += 1;
    for (const item of page.body.items) {
      assert.equal(seen.has(item.shareId), false, '겹치는 공유 번호가 없다: ' + item.shareId);
      seen.add(item.shareId);
    }
    cursor = page.body.nextCursor;
    if (!cursor) break;
    if (seen.size >= 5000) break;
  }
  assert.equal(seen.size, 5000, '5,000개까지 받는다');
  assert.equal(requests, 5, '1,000개씩 다섯 번');
  // 모든 공유 번호가 실제로 있는 번호다.
  const all = new Set((await world({ publicTrees: 5010 })).shares.map(s => s.shareId));
  for (const id of seen) assert.equal(all.has(id), true, '모르는 공유 번호가 없다');
});

test('#3135 limit 은 5,000 을 넘지 않고 잘못된 cursor 는 처음부터로 다룬다', async () => {
  const { handle } = await world();
  const big = await get(handle, '/api/community/sitemap-shares', { limit: '999999' });
  assert.equal(big.status, 200, 'limit 이 커도 오류가 아니다(둘러보기 목록과 같은 방식으로 맞춘다)');
  assert.equal(big.body.items.length, 2);
  for (const bad of ['', 'x'.repeat(200), 'no\0pe']) {
    const page = await get(handle, '/api/community/sitemap-shares', { limit: '50', cursor: bad });
    assert.equal(page.status, 200, '잘못된 cursor 도 오류가 아니다');
    assert.deepEqual(page.body.items.map(i => i.shareId).sort(), big.body.items.map(i => i.shareId).sort(), '처음부터 준다');
  }
  const zero = await get(handle, '/api/community/sitemap-shares', { limit: '0' });
  assert.equal(zero.status, 200);
  assert.equal(zero.body.items.length, 2, 'limit 이 0 이면 정한 기본값으로 본다(둘러보기 목록과 같이 0 을 오류로 보지 않는다)');
});

test('#3135 새 길은 손님이 읽는 둘러보기 목록과 같은 횟수 제한을 건다', async () => {
  const { service } = await world();
  const seen = [];
  const limiter = { rateWindows: async (key, windows) => { seen.push({ key, windows }); } };
  const handle = createCommunityHandler({ authenticate: async () => null, service, productId: PRODUCT, rateLimiter: limiter, clientIpTrusted: true });
  const request = path => handle({ method: 'GET', path, query: new URLSearchParams({ limit: '10' }), headers: { 'x-lovetree-client-ip': '203.0.113.9' }, body: '' });
  assert.equal((await request('/api/community/sitemap-shares')).status, 200);
  assert.equal((await request('/api/community/shares')).status, 200);
  assert.equal(seen.length, 2, '두 길 모두 횟수 제한을 건다');
  assert.deepEqual(seen[0].windows, seen[1].windows, '둘러보기 목록과 같은 창을 쓴다');
  assert.match(seen[0].key, /community-sitemap-shares/);
  assert.match(seen[1].key, /community-shares/);
});
