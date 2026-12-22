import test from 'node:test';
import assert from 'node:assert/strict';
// 2026-11-30 #1813 새 트리는 나만 보기: 공유하기를 눌러야 공유 행이 생긴다. 저장 성공 뒤에는 순간 수(moment_count)만 동기화한다(자동 공유 행은 더 만들지 않는다).
// #2729: 링크 생성은 트리 공개 행을 만들지 않는다. 활성 링크의 읽기와 트리 공개·둘러보기 소개는 서로 다른 동의다.
// 2026-11-16 대표 결정으로 '둘러보기 소개'는 기본 꼬짐이 됐다 — 고객이 켜야 둘러보기·다른 팬 보기에 나오고(무료),
// 마이그레이션은 지금 나오던 트리를 켜짐으로 채운다. 이 파일의 나열 시험은 그 결정을 따른다.
import { createTree, addMoment, removeMoment } from '../src/domain.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryShareRepo } from '../server/testing/memory-share-repo.js';
import { createMemoryShareShowPendingRepo } from '../server/testing/memory-share-show-pending-repo.js';
import { createMemoryTreeVisibilityRepo } from '../server/testing/memory-tree-visibility-repo.js';
import { createMemoryTreeDiscoverRepo } from '../server/testing/memory-tree-discover-repo.js';
import { createMemoryCommunityRepo } from '../server/testing/memory-community-repo.js';
import { createShareHandler, createShareService } from '../server/share-service.js';
import { createCommunityHandler, createCommunityService } from '../server/community-service.js';
import { ROLE_TESTER } from '../server/admin-roles.js';
import { ApiError } from '../server/errors.js';
import { createRateLimiter, REQUEST_RATE_LIMITS } from '../server/rate-limit.js';

const PRODUCT = 'lovetree-test', CLOCK = '2026-11-01T00:00:00.000Z';
const MEDIA = 'https://front.test/api/media/123e4567-e89b-42d3-a456-426614174000.jpg';
const principal = subjectId => ({ productId: PRODUCT, subjectId });

function treeWithMoments(count, { url = '' } = {}) {
  let tree = createTree({ subject: '윤슬', title: '첫 장면', note: '기록', emotion: '설렘', date: '2026-11-01', url }, CLOCK);
  for (let i = 1; i < count; i += 1) {
    tree = addMoment(tree, { subject: '윤슬', title: `순간 ${i + 1}`, note: '기록', emotion: '위로', date: '2026-11-02', url }, tree.moments[0].id, CLOCK);
  }
  return tree;
}

async function setup({ roles = {}, stageIndex = null, handleRepo = null, rateLimiter = null } = {}) {
  const workspaceRepo = createMemoryWorkspaceRepo();
  const shareRepo = createMemoryShareRepo();
  const visibilityRepo = createMemoryTreeVisibilityRepo();
  const discoverRepo = createMemoryTreeDiscoverRepo();
  const communityRepo = createMemoryCommunityRepo({
    // #538: 메모리 모형도 비공개 트리를 둘러보기에서 뺀다(PostgreSQL SQL 은 NOT EXISTS 로 같은 조건).
    isPrivateTree: (productId, subjectId, treeId) => visibilityRepo.isPrivate(productId, subjectId, treeId),
    // 2026-11-16 대표 결정: 소개가 켜진 트리만 둘러보기·다른 팬 보기 후보다(PostgreSQL SQL 은 EXISTS 로 같은 조건).
    isDiscoverOn: (productId, subjectId, treeId) => discoverRepo.isOn(productId, subjectId, treeId)
  });
  let n = 0;
  const pendingShowSync = createMemoryShareShowPendingRepo();
  const shareService = createShareService({
    shareRepo, workspaceRepo, visibilityRepo, discoverRepo, stageIndex, pendingShowSync, productId: PRODUCT,
    makeId: () => String(++n).padStart(24, 'a'), rateLimiter,
    // #2990: 서재의 '둘러보기에 보임' 표시가 쓰는 listed 를 둘러보기 목록과 같은 판정으로 계산한다.
    exploreListed: input => communityService.discoverListed(input)
  });
  const workspace = createWorkspaceService({
    repo: workspaceRepo, productId: PRODUCT,
    onCommit: ({ subjectId, changedTreeIds }) => shareService.afterSave(subjectId, changedTreeIds),
    onAccess: ({ subjectId }) => shareService.retryPendingVisibleSync(subjectId).catch(() => {})
  });
  const communityService = createCommunityService({
    communityRepo, shareRepo, workspaceRepo, visibilityRepo, stageIndex, handleRepo, productId: PRODUCT,
    admin: { roleFor: async value => roles[value.subjectId] ?? (value.subjectId === 'admin' ? 'admin' : null) },
    makeId: () => String(++n).padStart(24, 'c')
  });
  const authenticate = async request => {
    const account = request.headers?.account;
    if (!account) throw new ApiError(401, 'unauthenticated', 'login');
    return principal(account);
  };
  const shareHandle = createShareHandler({ authenticate, service: shareService, productId: PRODUCT });
  const communityHandle = createCommunityHandler({ authenticate, service: communityService, productId: PRODUCT });
  const request = (handle, method, path, body, account, key) => handle({
    method, path,
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(account ? { account } : {}), ...(key ? { 'idempotency-key': key } : {}) },
    body: body ? JSON.stringify(body) : ''
  });
  // 둘러보기 목록: 메모리 모형은 공유 행 목록을 시드로 받으므로, 저장 훅 뒤의 실제 행을 그대로 먹인다.
  const browse = async (viewer = null) => {
    communityRepo.seedShares(await shareRepo.list({ productId: PRODUCT, subjectId: 'alice' }));
    const response = await request(communityHandle, 'GET', '/api/community/shares', null, viewer);
    return response.body;
  };
  // 둘러보기 소개 켜기(2026-11-16 대표 결정 — 기본 꼬짐, 고객이 켠다). 실제 API 경로를 그대로 밟는다.
  const discoverOn = async (tree, who = 'alice') =>
    request(shareHandle, 'PUT', `/api/trees/${tree.id}/discover`, { discover: true }, who);
  return { workspace, workspaceRepo, shareRepo, visibilityRepo, discoverRepo, shareService, shareHandle, communityHandle, request, browse, discoverOn, pendingShowSync, waitForShowSync: () => shareService.waitForShowSync() };
}

// 주인이 '공유하기'를 누른 것과 같은 길(미리보기 → 만들기)로 공유 행을 만든다.
// 나열 시험은 공개 상태를 명시적으로 먼저 켠다. 링크 생성 자체가 공개 상태를 켜지는 않는다(#2729).
async function ownerShareId(h, tree, who = 'alice', { publicTree = true } = {}) {
  if (publicTree) await h.shareService.setTreeVisibility(who, tree.id, 'public');
  const input = { treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book' };
  const preview = await h.request(h.shareHandle, 'POST', '/api/shares/preview', input, who);
  const made = await h.request(h.shareHandle, 'POST', '/api/shares', { ...input, previewToken: preview.body.preview.previewToken }, who);
  assert.equal(made.status, 201);
  return made.body.share.id;
}

test('#2729 비공개 트리의 생성·재시도·기존 링크·회수·오류에서 공개와 소개 상태가 그대로다', async () => {
  const h = await setup();
  const tree = treeWithMoments(3);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-private-link' });
  await h.waitForShowSync();
  const status = async () => (await h.shareService.getTreeVisibility('alice', tree.id));
  const initial = await status();
  assert.equal(initial.visibility, 'private');
  assert.equal(initial.discover, false);
  const input = { treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book' };

  const otherPreview = await h.request(h.shareHandle, 'POST', '/api/shares/preview', input, 'bob');
  assert.equal(otherPreview.status, 404, '다른 계정은 주인 문서로 미리보기를 만들 수 없다');
  const invalid = await h.request(h.shareHandle, 'POST', '/api/shares', { ...input, previewToken: 'invalid' }, 'alice');
  assert.equal(invalid.status, 409, '미리보기 없는 생성 시도는 오류로 끝난다');
  assert.deepEqual(await h.shareRepo.list({ productId: PRODUCT, subjectId: 'alice' }), [], '실패한 요청은 링크를 만들지 않는다');
  assert.deepEqual(await status(), initial, '실패 전후의 두 설정이 같다');

  const preview = await h.request(h.shareHandle, 'POST', '/api/shares/preview', input, 'alice');
  assert.deepEqual(await status(), initial, '미리보기만 보고 생성을 취소해도 두 설정이 같다');
  const payload = { ...input, previewToken: preview.body.preview.previewToken };
  const made = await h.request(h.shareHandle, 'POST', '/api/shares', payload, 'alice');
  assert.equal(made.status, 201);
  assert.equal(made.body.treeId, tree.id);
  assert.equal(made.body.visibility, 'private');
  assert.equal(made.body.discover, false);
  assert.deepEqual(await status(), initial, '생성 후에도 나만 보기·소개 꺼짐이다');
  assert.equal((await h.request(h.shareHandle, 'GET', `/api/public/shares/${made.body.share.id}`)).status, 200, '링크 소지자는 읽을 수 있다');
  assert.deepEqual((await h.browse()).items, [], '둘러보기에는 나오지 않는다');

  const replay = await h.request(h.shareHandle, 'POST', '/api/shares', payload, 'alice');
  assert.equal(replay.status, 201);
  assert.equal(replay.body.share.id, made.body.share.id, '같은 요청 재시도는 같은 링크를 돌려준다');
  assert.equal(replay.body.visibility, 'private');
  assert.equal(replay.body.discover, false);
  assert.deepEqual(await status(), initial, '재시도도 두 설정을 바꾸지 않는다');

  const samePreview = await h.request(h.shareHandle, 'POST', '/api/shares/preview', input, 'alice');
  const same = await h.request(h.shareHandle, 'POST', '/api/shares', { ...input, previewToken: samePreview.body.preview.previewToken }, 'alice');
  assert.equal(same.status, 409);
  assert.equal(same.body.error.code, 'share_mode_taken', '같은 방식의 진행 중 링크는 하나다');
  const videoInput = { ...input, mode: 'video' };
  const videoPreview = await h.request(h.shareHandle, 'POST', '/api/shares/preview', videoInput, 'alice');
  const video = await h.request(h.shareHandle, 'POST', '/api/shares', { ...videoInput, previewToken: videoPreview.body.preview.previewToken }, 'alice');
  assert.equal(video.status, 201);
  assert.equal(video.body.share.mode, 'video');
  assert.notEqual(video.body.share.id, made.body.share.id, '다른 방식이면 새 링크를 만들 수 있다');
  assert.equal(video.body.visibility, 'private');
  assert.equal(video.body.discover, false);
  assert.equal((await h.request(h.shareHandle, 'GET', `/api/public/shares/${made.body.share.id}`)).status, 200, '기존 링크는 유지된다');
  assert.deepEqual(await status(), initial, '추가 생성도 두 설정을 바꾸지 않는다');

  const deniedRevoke = await h.request(h.shareHandle, 'DELETE', `/api/shares/${video.body.share.id}`, null, 'bob');
  assert.equal(deniedRevoke.status, 403, '권한 없는 회수는 거절된다');
  assert.equal((await h.request(h.shareHandle, 'GET', `/api/public/shares/${video.body.share.id}`)).status, 200);
  const revoked = await h.request(h.shareHandle, 'DELETE', `/api/shares/${video.body.share.id}`, null, 'alice');
  assert.equal(revoked.status, 200);
  assert.equal(revoked.body.share.status, 'revoked');
  assert.equal((await h.request(h.shareHandle, 'GET', `/api/public/shares/${video.body.share.id}`)).status, 410);
  assert.equal((await h.request(h.shareHandle, 'GET', `/api/public/shares/${made.body.share.id}`)).status, 200, '다른 방식의 링크는 회수하지 않는다');
  assert.deepEqual(await status(), initial, '회수·권한 오류 뒤에도 두 설정이 초기 상태다');
});

test('#2729 이미 공개·소개한 트리는 새 링크를 만들어도 두 상태가 유지된다', async () => {
  const h = await setup();
  const tree = treeWithMoments(3);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-public-link' });
  await h.waitForShowSync();
  await h.shareService.setTreeVisibility('alice', tree.id, 'public');
  await h.discoverOn(tree);
  const initial = await h.shareService.getTreeVisibility('alice', tree.id);
  const input = { treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', mode: 'video' };
  const preview = await h.request(h.shareHandle, 'POST', '/api/shares/preview', input, 'alice');
  const made = await h.request(h.shareHandle, 'POST', '/api/shares', { ...input, previewToken: preview.body.preview.previewToken }, 'alice');
  assert.equal(made.status, 201);
  assert.equal(made.body.visibility, 'public');
  assert.equal(made.body.discover, true);
  assert.deepEqual(await h.shareService.getTreeVisibility('alice', tree.id), initial);
  assert.equal((await h.browse()).items.length, 1, '기존 둘러보기 소개를 내리지 않는다');
});

test('오래된 저장 요청을 재시도해도 현재 트리의 공유와 소개 동의가 유지된다', async () => {
  const h = await setup();
  const who = principal('alice'), oldTree = treeWithMoments(1), currentTree = treeWithMoments(3);
  const first = { state: { version: 1, trees: [oldTree] }, expectedRevision: 0, clientKey: 'old-seed' };
  await h.workspace.write(who, first);
  await h.waitForShowSync();
  const oldShareId = await ownerShareId(h, oldTree);
  await h.workspace.write(who, { state: { version: 1, trees: [currentTree] }, expectedRevision: 1, clientKey: 'next-seed' });
  await h.waitForShowSync();
  await ownerShareId(h, currentTree);
  await h.discoverOn(currentTree);
  await h.workspace.write(who, first);
  await h.waitForShowSync();
  const shares = await h.shareService.list('alice');
  assert.equal(shares.find(row => row.id === oldShareId).status, 'revoked');
  assert.deepEqual(shares.filter(row => row.status === 'active').map(row => [row.treeId, row.discover]), [[currentTree.id, true]]);
});
test('무대 소속 갱신이 실패해도 저장·공개·회수·운영 숨김·복구·삭제 결과를 반환한다', async (t) => {
  const calls = [];
  const logger = t.mock.method(console, 'error', () => {});
  const h = await setup({ stageIndex: { async reconcile(input) { calls.push(input); throw new Error('test failure'); } } });
  const owner = principal('alice'), tree = treeWithMoments(3);
  await h.workspace.write(owner, { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'indexed-save' });
  assert.equal((await h.discoverOn(tree)).status, 200);
  assert.equal((await h.shareService.setTreeVisibility('alice', tree.id, 'public')).visibility, 'public');
  const input = { treeId: tree.id, mode: 'video' };
  const preview = await h.shareService.projection('alice', input);
  const made = await h.shareService.create('alice', { ...input, previewToken: preview.previewToken });

  const [active] = (await h.shareService.list('alice')).filter(row => row.status === 'active');
  const report = await h.request(h.communityHandle, 'POST', `/api/community/shares/${active.id}/report`,
    { reason: '확인이 필요해요' }, 'bob', 'stage-report-1');
  assert.equal(report.status, 201);
  for (const [status, visibility] of [['resolved', 'hidden'], ['dismissed', 'visible']]) {
    const result = await h.request(h.communityHandle, 'PATCH', `/api/community/admin/reports/${report.body.report.id}`,
      { status, visibility }, 'admin');
    assert.equal(result.body.report.hidden, visibility === 'hidden');
  }
  await h.workspace.write(owner, { state: { version: 1, trees: [] }, expectedRevision: 1, clientKey: 'tree-gone' });
  await h.waitForShowSync();
  // #2990: 소개를 먼저 켜 둔 트리를 공개로 바꿀 때 서버가 공유 주소를 함께 만들므로 색인 재조정이 그만큼(1회) 늘었다.
  assert.deepEqual(calls, Array(10).fill(owner), '저장은 응답 전 색인 재조정 1회와 보임 반영 뒤 색인 재조정 1회를 쓴다(공유 생성·공개 전환·소개 켜기·공개 전환 때 만든 공유도 한 번씩 쓴다)');
  assert.equal(logger.mock.callCount(), calls.length);
  assert.ok(logger.mock.calls.every(call => call.arguments.length === 1 && !call.arguments[0].includes('test failure')));
});

test('새 트리는 나만 보기다 — 저장만으로는 공유 행도 공개 행도 생기지 않고, 공유 전에는 어디에도 보이지 않는다(#1813)', async () => {
  const h = await setup();
  const tree = treeWithMoments(3, { url: 'https://i.ytimg.com/vi/abc/hqdefault.jpg' });
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-1' });
  await h.waitForShowSync();
  assert.deepEqual(await h.shareRepo.list({ productId: PRODUCT, subjectId: 'alice' }), [], '저장만으로 공유 행이 생기지 않는다');
  assert.equal((await h.visibilityRepo.get({ productId: PRODUCT, subjectId: 'alice', treeId: tree.id })).visibility, 'private', '새 트리는 나만 보기다');
  await h.discoverOn(tree);
  assert.deepEqual((await h.browse()).items, [], '공유 전에는 소개를 켜도 둘러보기에 나오지 않는다');
  const unknown = await h.request(h.shareHandle, 'GET', `/api/public/shares/${'x'.repeat(24)}`);
  assert.equal(unknown.status, 404, '공유 주소가 없으니 공개 읽기도 없다');
  await assert.rejects(h.shareService.readVisit('x'.repeat(24), {}), err => err.status === 404 || err.code === 'share_not_found', '공개 방문도 열리지 않는다');
});

// 공유 행 없이 공개 행만 있으면 보이지 않는다 — 공개는 공유 행과 함께 있어야 링크가 열린다(#1813).
test('둘러보기 소개는 기본 꺼짐 — 켜면 나오고 끄면 빠진다(2026-11-16 대표 결정)', async () => {
  const h = await setup();
  const tree = treeWithMoments(3, { url: 'https://i.ytimg.com/vi/abc/hqdefault.jpg' });
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-1' });
  await h.waitForShowSync();
  await ownerShareId(h, tree); // 공유 행(공개 행 포함)을 만든 뒤에 소개를 본다
  // 기본값 확인: GET 은 꺼짐을 돌려준다.
  const before = await h.request(h.shareHandle, 'GET', `/api/trees/${tree.id}/discover`, null, 'alice');
  assert.equal(before.status, 200);
  assert.deepEqual(before.body, { treeId: tree.id, discover: false, listed: false, pending: false }, '새 트리의 소개는 기본 꺼짐이다');
  assert.deepEqual((await h.browse()).items, [], '꺼져 있으면 둘러보기 목록에 없다');
  // 켜기: 응답에 지금 상태를 돌려준다.
  const on = await h.discoverOn(tree);
  assert.equal(on.status, 200);
  assert.deepEqual(on.body, { treeId: tree.id, discover: true, listed: true, pending: false }, '켜기 응답에 지금 상태가 있다');
  const items = (await h.browse()).items;
  assert.equal(items.length, 1, '켜면 둘러보기 목록에 나온다');
  assert.equal(items[0].momentCount, 3);
  // 끄기: 다시 빠진다.
  const off = await h.request(h.shareHandle, 'PUT', `/api/trees/${tree.id}/discover`, { discover: false }, 'alice');
  assert.deepEqual(off.body, { treeId: tree.id, discover: false, listed: false, pending: false }, '끄기 응답에 지금 상태가 있다');
  assert.deepEqual((await h.browse()).items, [], '끄면 둘러보기 목록에서 빠진다');
  // 공유 상태 응답에도 소개 여부가 들어간다 — 화면이 스위치 값을 여기서 본다.
  await h.discoverOn(tree);
  const shares = await h.request(h.shareHandle, 'GET', '/api/shares', null, 'alice');
  assert.equal(shares.body.shares[0].discover, true, '공유 상태 응답에 소개 여부가 있다');
  // 공개 상태 응답에도 소개 여부가 들어간다.
  const vis = await h.request(h.shareHandle, 'GET', `/api/trees/${tree.id}/visibility`, null, 'alice');
  assert.equal(vis.body.discover, true, '공개 상태 응답에도 소개 여부가 있다');
});

test('남의 트리 소개는 못 바꾼다 — 본인 트리만 켜고 끈다', async () => {
  const h = await setup();
  const tree = treeWithMoments(3);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-other' });
  await h.waitForShowSync();
  const other = await h.request(h.shareHandle, 'PUT', `/api/trees/${tree.id}/discover`, { discover: true }, 'bob');
  assert.equal(other.status, 404, '남의 트리는 내 트리 목록에 없는 것과 같다(상태 노출 금지)');
  assert.deepEqual((await h.browse()).items, [], '남의 요청으로 켜지지 않는다');
});

test('tester 트리는 소개를 켜도 둘러보기에 나오지 않는다(#678 후속 규칙 유지)', async () => {
  const h = await setup({ roles: { alice: ROLE_TESTER } });
  const tree = treeWithMoments(3);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-tester' });
  await h.waitForShowSync();
  const on = await h.discoverOn(tree);
  assert.equal(on.status, 200, '켜기 자체는 본인 트리라 허용된다');
  assert.deepEqual((await h.browse()).items, [], 'tester 트리는 켜도 목록에 나오지 않는다');
});

test('기존에 둘러보기에 나오던 트리는 migration(백필) 뒤에도 나온다 — 켜짐으로 채워진다', async () => {
  const h = await setup();
  const tree = treeWithMoments(3);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-backfill' });
  await h.waitForShowSync();
  await ownerShareId(h, tree);
  // migration tree-discover-optin-261116.sql 의 백필과 같은 자리 — '지금 나오던 트리'를 켜짐으로 채운다.
  // (메모리 모형에서는 백필 결과를 저장소에 직접 심는 것으로 같은 상태를 만든다.)
  await h.discoverRepo.set({ productId: PRODUCT, subjectId: 'alice', treeId: tree.id, discover: true });
  const state = await h.request(h.shareHandle, 'GET', `/api/trees/${tree.id}/discover`, null, 'alice');
  assert.equal(state.body.discover, true, '백필된 트리는 켜짐으로 보인다');
  assert.equal((await h.browse()).items.length, 1, 'migration 뒤에도 기존 공개 트리는 목록에 나온다');
});

test('순간 1개면 둘러보기에 나오지 않고, 2개부터 나온다 — 직접 올린 사진만 있는 순간도 센다', async () => {
  const h = await setup();
  let tree = treeWithMoments(1, { url: MEDIA });
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-2' });
  await h.waitForShowSync();
  await ownerShareId(h, tree);
  await h.discoverOn(tree); // 이 시험은 나열 조건(2개 경계)을 보는 것 — 소개를 켠다
  assert.deepEqual((await h.browse()).items, [], '순간 1개는 소개 대상이 아니다');
  tree = addMoment(tree, { subject: '윤슬', title: '직접 찍은 순간', note: '사진만', emotion: '고마움', date: '2026-11-03', url: MEDIA }, tree.moments[0].id, CLOCK);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 1, clientKey: 'add-2' });
  await h.waitForShowSync();
  const items = (await h.browse()).items;
  assert.equal(items.length, 1, '직접 올린 사진만 있는 순간도 순간 수에 센다');
  assert.equal(items[0].momentCount, 2);
  assert.equal(items[0].cover.url, '', '공개 카드 대표 그림은 올린 사진을 쓰지 않는다(#427 전까지)');
});

test('비공개 전환은 둘러보기에서만 내리고 활성 링크·내 서재에는 영향이 없다(#2729)', async () => {
  const h = await setup();
  const tree = treeWithMoments(3);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-3' });
  await h.waitForShowSync();
  await ownerShareId(h, tree);
  await h.discoverOn(tree); // 켠 뒤 비공개를 본다
  const [auto] = await h.shareRepo.list({ productId: PRODUCT, subjectId: 'alice' });
  assert.equal((await h.browse()).items.length, 1, '켜면 둘러보기에 나온다');
  const made = await h.request(h.shareHandle, 'PUT', `/api/trees/${tree.id}/visibility`, { visibility: 'private' }, 'alice');
  assert.equal(made.status, 200, '비공개 지정이 성공한다');
  assert.equal(made.body.visibility, 'private');
  const state = await h.request(h.shareHandle, 'GET', `/api/trees/${tree.id}/visibility`, null, 'alice');
  assert.equal(state.body.visibility, 'private', '바꾼 상태가 유지된다');
  assert.deepEqual((await h.browse()).items, [], '비공개 트리는 공개 목록에 나오지 않는다');
  const read = await h.request(h.shareHandle, 'GET', `/api/public/shares/${auto.shareId}`);
  assert.equal(read.status, 200, '활성 링크는 나만 보기 설정과 독립적으로 열린다');
  // 남의 트리는 여전히 바꿀 수 없다 — 내 목록에 없는 것과 같다.
  const other = await h.request(h.shareHandle, 'PUT', `/api/trees/${tree.id}/visibility`, { visibility: 'private' }, 'bob');
  assert.equal(other.status, 404, '남의 트리 비공개 지정은 거절된다');
  // 내 서재(내 기록)에는 그대로 보인다.
  const mine = await h.workspaceRepo.load({ productId: PRODUCT, subjectId: 'alice' });
  assert.equal(mine.doc.trees.some(t => t.id === tree.id), true, '비공개여도 내 기록에는 남는다');
});

test('주인이 트리를 지우면 공유도 즉시 내려간다', async () => {
  const h = await setup();
  const tree = treeWithMoments(3);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-4' });
  await h.waitForShowSync();
  await ownerShareId(h, tree);
  await h.discoverOn(tree);
  const [auto] = await h.shareRepo.list({ productId: PRODUCT, subjectId: 'alice' });
  assert.equal((await h.browse()).items.length, 1);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [] }, expectedRevision: 1, clientKey: 'tree-gone' });
  const shares = await h.shareRepo.list({ productId: PRODUCT, subjectId: 'alice' });
  assert.equal(shares[0].status, 'revoked', '자동 공개 행이 함께 내려간다');
  assert.deepEqual((await h.browse()).items, []);
  const read = await h.request(h.shareHandle, 'GET', `/api/public/shares/${auto.shareId}`);
  assert.equal(read.status, 410, '공개 읽기도 즉시 막힌다');
});

test('주인이 지운 트리의 주인 만든 공유 행도 회수하고 소개 행도 지운다 — 유령 공유 행을 남기지 않는다', async () => {
  const h = await setup();
  const gone = treeWithMoments(3);
  const kept = treeWithMoments(3);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [gone, kept] }, expectedRevision: 0, clientKey: 'seed-ghost' });
  await h.waitForShowSync();
  // 두 트리 모두 소개를 켜고, 각각 주인이 만든 공유 링크를 하나씩 만든다.
  await h.discoverOn(gone);
  await h.discoverOn(kept);
  const ownerShare = async tree => {
    await h.shareService.setTreeVisibility('alice', tree.id, 'public');
    const memoId = (await h.shareRepo.list({ productId: PRODUCT, subjectId: 'alice', activeOnly: true }))
      .find(row => row.treeId === tree.id && row.mode !== 'video').shareId;
    const input = { treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', mode: 'video' };
    const preview = await h.request(h.shareHandle, 'POST', '/api/shares/preview', input, 'alice');
    const made = await h.request(h.shareHandle, 'POST', '/api/shares', { ...input, previewToken: preview.body.preview.previewToken }, 'alice');
    assert.equal(made.status, 201);
    return { videoId: made.body.share.id, memoId };
  };
  const goneShare = await ownerShare(gone);
  const keptShare = await ownerShare(kept);
  const goneShareId = goneShare.videoId;
  const keptShareId = keptShare.videoId;
  assert.equal((await h.browse()).items.length, 2);
  assert.equal((await h.shareRepo.load({ productId: PRODUCT, shareId: goneShareId })).status, 'active');

  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [kept] }, expectedRevision: 1, clientKey: 'tree-gone' });

  // 지워진 트리: 주인 만든 공유 행도 revoked, 소개 행도 없다(유령이 남지 않는다).
  assert.equal((await h.shareRepo.load({ productId: PRODUCT, shareId: goneShareId })).status, 'revoked', '주인 만든 공유 행도 회수된다');
  assert.equal((await h.shareRepo.load({ productId: PRODUCT, shareId: goneShare.memoId })).status, 'revoked', '소개가 만든 링크도 함께 회수된다');
  assert.equal((await h.discoverRepo.get({ productId: PRODUCT, subjectId: 'alice', treeId: gone.id })).discover, false, '소개 행도 지워진다');
  // 남은 트리: 주인 만든 공유 행과 소개 행이 그대로 살아 있다.
  assert.equal((await h.shareRepo.load({ productId: PRODUCT, shareId: keptShareId })).status, 'active', '남은 트리의 공유 행은 그대로다');
  assert.equal((await h.shareRepo.load({ productId: PRODUCT, shareId: keptShare.memoId })).status, 'active', '남은 트리의 메모 링크도 그대로다');
  assert.equal((await h.discoverRepo.get({ productId: PRODUCT, subjectId: 'alice', treeId: kept.id })).discover, true, '남은 트리의 소개 행은 그대로다');
  const browse = await h.browse();
  assert.equal(browse.items.length, 1, '둘러보기에는 남은 트리만 나온다');
  assert.equal(browse.items[0].shareId, keptShare.memoId, '남은 트리의 메모 링크로 나온다(지워진 트리의 행은 아니다)');
  const read = await h.request(h.shareHandle, 'GET', `/api/public/shares/${goneShareId}`);
  assert.equal(read.status, 410, '지워진 트리의 공유는 공개 읽기에서도 막힌다');
});

test('moment_count는 저장 때마다 갱신된다 — 순간 추가·삭제·주인 만든 공유 행도 함께', async () => {
  const h = await setup();
  let tree = treeWithMoments(3);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-5' });
  await h.waitForShowSync();
  await h.shareService.setTreeVisibility('alice', tree.id, 'public');
  await h.discoverOn(tree);
  const memoId = (await h.shareRepo.list({ productId: PRODUCT, subjectId: 'alice', activeOnly: true }))
    .find(row => row.treeId === tree.id).shareId;
  // 주인이 만든 다른 방식 링크도 같은 훅에서 moment_count 를 갱신받는다.
  const input = { treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', mode: 'video' };
  const preview = await h.request(h.shareHandle, 'POST', '/api/shares/preview', input, 'alice');
  const made = await h.request(h.shareHandle, 'POST', '/api/shares', { ...input, previewToken: preview.body.preview.previewToken }, 'alice');
  assert.equal(made.status, 201);
  const ownerId = made.body.share.id;
  assert.equal((await h.shareRepo.load({ productId: PRODUCT, shareId: ownerId })).momentCount, 3);
  assert.equal((await h.shareRepo.load({ productId: PRODUCT, shareId: memoId })).momentCount, 3);

  tree = removeMoment(tree, tree.moments.at(-1).id, CLOCK);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 1, clientKey: 'remove-1' });
  await h.waitForShowSync();
  assert.equal((await h.shareRepo.load({ productId: PRODUCT, shareId: ownerId })).momentCount, 2, '삭제 뒤 2로 갱신');
  assert.equal((await h.shareRepo.load({ productId: PRODUCT, shareId: memoId })).momentCount, 2, '메모 링크도 2로 갱신');
  assert.equal((await h.browse()).items.length, 1, '최소 수(2개)면 둘러보기에 그대로 나온다');

  tree = removeMoment(tree, tree.moments.at(-1).id, CLOCK);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 2, clientKey: 'remove-2' });
  await h.waitForShowSync();
  assert.equal((await h.shareRepo.load({ productId: PRODUCT, shareId: ownerId })).momentCount, 1, '또 삭제 뒤 1로 갱신');
  assert.equal((await h.shareRepo.load({ productId: PRODUCT, shareId: memoId })).momentCount, 1, '메모 링크도 1로 갱신');
  assert.deepEqual((await h.browse()).items, [], '1개가 되면 둘러보기에서 내려간다');

  tree = addMoment(tree, { subject: '윤슬', title: '다시 추가', note: '기록', emotion: '벅참', date: '2026-11-04', url: '' }, tree.moments[0].id, CLOCK);
  tree = addMoment(tree, { subject: '윤슬', title: '또 추가', note: '기록', emotion: '즐거움', date: '2026-11-05', url: '' }, tree.moments[0].id, CLOCK);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 3, clientKey: 'add-2' });
  await h.waitForShowSync();
  assert.equal((await h.shareRepo.load({ productId: PRODUCT, shareId: ownerId })).momentCount, 3, '추가 뒤 3으로 갱신');
  assert.equal((await h.shareRepo.load({ productId: PRODUCT, shareId: memoId })).momentCount, 3, '메모 링크도 3으로 갱신');
  assert.equal((await h.browse()).items.length, 1, '다시 최소 수 이상이면 소개된다');
});

test('순간이 1→0→1로 바뀌면 공유 수·공개 읽기·둘러보기가 함께 따라간다', async () => {
  const h = await setup();
  const owner = principal('alice');
  let tree = treeWithMoments(3);
  await h.workspace.write(owner, { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-empty-share' });
  await h.waitForShowSync();
  await h.shareService.setTreeVisibility('alice', tree.id, 'public');
  await h.discoverOn(tree);
  const input = { treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', mode: 'video' };
  const preview = await h.request(h.shareHandle, 'POST', '/api/shares/preview', input, 'alice');
  const made = await h.request(h.shareHandle, 'POST', '/api/shares', { ...input, previewToken: preview.body.preview.previewToken }, 'alice');
  assert.equal(made.status, 201);
  const shareIds = [made.body.share.id];

  const expectPhase = async (momentCount, readStatus, browseCount) => {
    const shares = await Promise.all(shareIds.map(shareId => h.shareRepo.load({ productId: PRODUCT, shareId })));
    const reads = await Promise.all(shareIds.map(shareId => h.request(h.shareHandle, 'GET', `/api/public/shares/${shareId}`)));
    const browse = (await h.browse()).items;
    assert.deepEqual({
      shares: shares.map(row => ({ id: row?.shareId, status: row?.status, momentCount: row?.momentCount })),
      reads: reads.map(response => ({ status: response.status, code: response.body.error?.code ?? null, momentCount: response.body.tree?.moments.length ?? null })),
      browse: browse.map(item => item.momentCount)
    }, {
      shares: shareIds.map(id => ({ id, status: 'active', momentCount })),
      reads: shareIds.map(() => ({ status: readStatus, code: readStatus === 422 ? 'share_empty' : null, momentCount: readStatus === 200 ? momentCount : null })),
      browse: Array.from({ length: browseCount }, () => momentCount)
    });
  };

  await expectPhase(3, 200, 1);
  tree = removeMoment(tree, tree.moments.at(-1).id, '2026-11-01T00:00:02.000Z');
  tree = removeMoment(tree, tree.moments.at(-1).id, '2026-11-01T00:00:03.000Z');
  await h.workspace.write(owner, { state: { version: 1, trees: [tree] }, expectedRevision: 1, clientKey: 'leave-one' });
  await h.waitForShowSync();
  await expectPhase(1, 200, 0);

  const empty = { ...tree, coverMomentId: '', updatedAt: '2026-11-01T00:00:04.000Z', moments: [] };
  await h.workspace.write(owner, { state: { version: 1, trees: [empty] }, expectedRevision: 2, clientKey: 'leave-empty' });
  await h.waitForShowSync();
  await expectPhase(0, 422, 0);

  tree = addMoment(empty, { subject: '윤슬', title: '다시 넣은 순간', note: '기록', emotion: '설렘', date: '2026-11-01', url: '' }, null, '2026-11-01T00:00:05.000Z');
  await h.workspace.write(owner, { state: { version: 1, trees: [tree] }, expectedRevision: 3, clientKey: 'return-one' });
  await h.waitForShowSync();
  await expectPhase(1, 200, 0);

  tree = addMoment(tree, { subject: '윤슬', title: '둘째 순간', note: '기록', emotion: '위로', date: '2026-11-02', url: '' }, tree.moments[0].id, '2026-11-01T00:00:06.000Z');
  tree = addMoment(tree, { subject: '윤슬', title: '셋째 순간', note: '기록', emotion: '고마움', date: '2026-11-03', url: '' }, tree.moments[0].id, '2026-11-01T00:00:07.000Z');
  await h.workspace.write(owner, { state: { version: 1, trees: [tree] }, expectedRevision: 4, clientKey: 'return-three' });
  await h.waitForShowSync();
  await expectPhase(3, 200, 1);
  assert.equal((await h.discoverRepo.get({ productId: PRODUCT, subjectId: 'alice', treeId: tree.id })).discover, true);
});

test('신고 숨김·차단은 공유한 뒤에도 그대로 막는다', async () => {
  const h = await setup();
  const tree = treeWithMoments(3);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-6' });
  await h.waitForShowSync();
  await ownerShareId(h, tree);
  await h.discoverOn(tree);
  const [auto] = await h.shareRepo.list({ productId: PRODUCT, subjectId: 'alice' });
  const report = await h.request(h.communityHandle, 'POST', `/api/community/shares/${auto.shareId}/report`, { reason: '확인이 필요해요' }, 'bob', 'report-key-1');
  assert.equal(report.status, 201);
  assert.deepEqual((await h.browse()).items.length, 1, '신고만으로는 자동 숨기지 않는다');
  assert.equal((await h.request(h.communityHandle, 'POST', `/api/community/shares/${auto.shareId}/block`, null, 'bob')).status, 200);
  assert.deepEqual((await h.browse('bob')).items, [], '차단한 사람에게는 안 보인다');
  assert.equal((await h.browse('carol')).items.length, 1, '다른 사람에게는 그대로 보인다');
});

test('공개 응답의 댓글은 공개 아이디만 표시하고 계정 내부 정보는 내보내지 않는다', async () => {
  const h = await setup({ handleRepo: { handlesFor: async ({ subjectIds }) => new Map(subjectIds.filter(id => id === 'bob').map(id => [id, { handle: 'public_fan', subjectId: id, displayName: '비공개 이름', email: 'bob@example.test' }])) } });
  const tree = treeWithMoments(3);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-7' });
  await h.waitForShowSync();
  await ownerShareId(h, tree);
  await h.discoverOn(tree);
  const browseBody = await h.browse();
  assert.equal(JSON.stringify(browseBody).includes('alice'), false, '둘러보기 카드에 아이디가 없다');
  const [auto] = await h.shareRepo.list({ productId: PRODUCT, subjectId: 'alice' });
  const read = await h.request(h.shareHandle, 'GET', `/api/public/shares/${auto.shareId}`);
  assert.equal(JSON.stringify(read.body).includes('alice'), false, '공유 응답에 아이디가 없다');
  await h.request(h.communityHandle, 'POST', `/api/community/shares/${auto.shareId}/comments`, { body: '좋은 순간이에요' }, 'bob', 'comment-key-1');
  const comments = await h.request(h.communityHandle, 'GET', `/api/community/shares/${auto.shareId}/comments`);
  assert.equal(comments.status, 200);
  assert.equal(comments.body.comments.length, 1);
  const { authorLabel, authorHandle, ...rest } = comments.body.comments[0];
  assert.equal(authorLabel, '@public_fan');
  assert.equal(authorHandle, 'public_fan');
  assert.doesNotMatch(JSON.stringify(comments.body), /bob|subjectId|displayName|email|비공개 이름/i);
  assert.equal(JSON.stringify([browseBody, read.body, rest]).includes('@'), false, '공개 아이디 표시 외에는 @를 내보내지 않는다');
});

test('주인이 공유하기를 누르면 링크로 보이고, 취소하면 다시 안 보인다(#1813)', async () => {
  const h = await setup();
  const tree = treeWithMoments(3);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-link' });
  await h.waitForShowSync();
  const shareId = await ownerShareId(h, tree);
  assert.equal((await h.request(h.shareHandle, 'GET', `/api/public/shares/${shareId}`)).status, 200, '공유하기를 누르면 링크로 보인다');
  assert.equal((await h.visibilityRepo.get({ productId: PRODUCT, subjectId: 'alice', treeId: tree.id })).visibility, 'public', '미리 켠 공개 상태가 생성 뒤에도 유지된다');
  await h.shareService.revoke('alice', shareId);
  assert.equal((await h.request(h.shareHandle, 'GET', `/api/public/shares/${shareId}`)).status, 410, '취소하면 다시 안 보인다');
  // 취소 뒤 저장과 공개 전환이 옛 주소를 되살리지 않는다.
  await h.shareService.setTreeVisibility('alice', tree.id, 'public');
  assert.equal((await h.request(h.shareHandle, 'GET', `/api/public/shares/${shareId}`)).status, 410, '공개로 바꿔도 옛 주소는 410이다');
});

test('공유 행의 둘러보기 스위치는 취소되면 켤 수 없다 — 숨은 자동 행은 공개로 바꿔도 되살아나지 않는다(#1813)', async () => {
  const h = await setup();
  const tree = treeWithMoments(3);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-8' });
  await h.waitForShowSync();
  const shareId = await ownerShareId(h, tree);
  assert.equal((await h.shareService.setDiscoverable('alice', shareId, true)).discoverable, true, '살아 있는 주인 공유는 소개를 켤 수 있다');
  await h.shareService.revoke('alice', shareId);
  const err = await h.shareService.setDiscoverable('alice', shareId, true).then(() => null, error => error);
  assert.equal(err?.code, 'share_revoked', '취소된 공유는 소개를 켤 수 없다');
  // 옛 자동 행(취소됨)이 남아 있어도 공개로 바꾸면 되살아나지 않는다.
  await h.shareRepo.create({ productId: PRODUCT, subjectId: 'alice', shareId: 'legacy-auto'.padEnd(24, 'x'), treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', momentCount: 3, origin: 'auto' });
  await h.shareRepo.revoke({ productId: PRODUCT, subjectId: 'alice', shareId: 'legacy-auto'.padEnd(24, 'x') });
  await h.shareService.setTreeVisibility('alice', tree.id, 'public');
  assert.equal((await h.shareRepo.load({ productId: PRODUCT, shareId: 'legacy-auto'.padEnd(24, 'x') })).status, 'revoked', '숨은 자동 행은 공개로 바꿔도 되살아나지 않는다');
  assert.equal((await h.request(h.shareHandle, 'GET', `/api/public/shares/${'legacy-auto'.padEnd(24, 'x')}`)).status, 410);
});
// #986 후속(CTO 결정): 격리된 트리는 자동 공유하지 않는다. 정상 트리는 지금처럼 자동 공유되고,
// 격리 트리에 이미 공유·소개 행이 있으면 해제하지 않는다 — 사용자가 트리를 고쳐 저장하면 살아난다.
function deviantTree() {
  const tree = createTree({ subject: '어긋남', title: '어긋난 옛 트리', note: '', emotion: '설렘', date: '2026-11-01', url: '' }, CLOCK);
  return { ...tree, moments: [...tree.moments, { ...tree.moments[0], id: 'moment-second-root', parentId: null }] };
}

test('격리 트리가 섞인 문서를 저장해도 자동 공유 행은 생기지 않고, 격리 트리의 기존 공유 행은 해제하지 않는다(#1813)', async () => {
  const h = await setup();
  const good = treeWithMoments(2);
  const deviant = deviantTree();
  await h.workspaceRepo.commit({
    productId: PRODUCT, subjectId: 'alice',
    doc: { version: 1, trees: [good, deviant] },
    expectedRevision: 0, clientKey: 'seed-quarantined', requestHash: '0'.repeat(64)
  });
  // 이미 공유 행이 있던 격리 트리 — 해제하지 않는지 함께 본다.
  await h.shareRepo.create({ productId: PRODUCT, subjectId: 'alice', shareId: 'share-quarantined', treeId: deviant.id, entryMomentId: deviant.moments[0].id, view: 'book', momentCount: 2 });

  // 실제 저장 경로(onCommit → syncSharesAfterSave)를 밟는다.
  const grown = addMoment(good, { subject: '윤슬', title: '새 순간', note: '기록', emotion: '설렘', date: '2026-11-02', url: '' }, good.moments[0].id, CLOCK);
  const saved = await h.workspace.write(principal('alice'), { state: { version: 1, trees: [grown] }, expectedRevision: 1, clientKey: 'k-share' });
  assert.equal(saved.revision, 2);
  await h.waitForShowSync();

  const rows = await h.shareRepo.list({ productId: PRODUCT, subjectId: 'alice' });
  assert.deepEqual(rows.filter(row => row.status === 'active').map(row => row.treeId), [deviant.id], '저장만으로는 정상 트리도 공유 행을 만들지 않는다(격리 트리의 기존 행만 남는다)');
  const quarantined = rows.find(row => row.treeId === deviant.id);
  assert.equal(quarantined.status, 'active', '격리 트리의 기존 공유 행은 해제하지 않는다');
  assert.equal(quarantined.treeId, deviant.id);
});

test('#1046: 공유 취소 뒤 저장이 있어도 옛 주소는 410으로 남고, 직접 다시 공유만 새 주소를 연다', async () => {
  const h = await setup();
  const tree = treeWithMoments(3);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-revoke-1046' });
  await h.waitForShowSync();
  const oldId = await ownerShareId(h, tree);
  assert.equal((await h.shareRepo.load({ productId: PRODUCT, shareId: oldId })).status, 'active', '처음엔 공유가 열려 있다');
  assert.equal((await h.request(h.shareHandle, 'GET', `/api/public/shares/${oldId}`)).status, 200);

  assert.equal((await h.shareService.revoke('alice', oldId)).status, 'revoked');
  assert.equal((await h.request(h.shareHandle, 'GET', `/api/public/shares/${oldId}`)).status, 410, '취소 직후 차단');

  // 아무 저장이나 한 번 — 저장 뒤 동기화가 같은 주소를 다시 켜지 않는다.
  const grown = addMoment(tree, { subject: '윤슬', title: '새 순간', note: '기록', emotion: '위로', date: '2026-11-02', url: '' }, tree.moments[0].id, CLOCK);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [grown] }, expectedRevision: 1, clientKey: 'save-after-revoke-1046' });
  await h.waitForShowSync();
  const still = await h.shareRepo.load({ productId: PRODUCT, shareId: oldId });
  assert.equal(still.status, 'revoked', '저장 뒤에도 자동 행이 되살아나지 않는다');
  assert.ok(still.revokedAt, '주인이 내림 표식이 남는다');
  assert.equal((await h.request(h.shareHandle, 'GET', `/api/public/shares/${oldId}`)).status, 410, '공개 읽기가 계속 410');

  // 다시 공유는 공유 창에서 직접 켤 때만 — 새 주소로 열리고 옛 주소는 그대로 막힌다.
  const input = { treeId: grown.id, entryMomentId: grown.moments[0].id, view: 'book' };
  const preview = await h.request(h.shareHandle, 'POST', '/api/shares/preview', input, 'alice');
  const made = await h.request(h.shareHandle, 'POST', '/api/shares', { ...input, previewToken: preview.body.preview.previewToken }, 'alice');
  assert.equal(made.status, 201);
  assert.notEqual(made.body.share.id, oldId, '직접 공유는 새 주소를 만든다');
  assert.equal((await h.request(h.shareHandle, 'GET', `/api/public/shares/${made.body.share.id}`)).status, 200, '새 주소는 열린다');
  assert.equal((await h.request(h.shareHandle, 'GET', `/api/public/shares/${oldId}`)).status, 410, '옛 주소는 여전히 410');
});

test('#1549 트리 소개 쓰기 경로: 미로그인 PUT 401, 잘못된 값 400', async () => {
  const h = await setup();
  const tree = treeWithMoments(3);
  const path = `/api/trees/${tree.id}/discover`;
  const anon = await h.request(h.shareHandle, 'PUT', path, { discover: true }, null);
  assert.equal(anon.status, 401, '로그인 없이는 소개를 켤 수 없다');
  assert.equal(anon.body.error.code, 'unauthenticated');
  const malformed = await h.request(h.shareHandle, 'PUT', path, { discover: 'yes' }, 'alice');
  assert.equal(malformed.status, 400);
  assert.equal(malformed.body.error.code, 'discover_invalid');
});

test('보안 점검 2026-12-18: 트리 공개·소개·공유 소개·취소 쓰기에 계정별 한도를 건다', async () => {
  let at = Date.parse(CLOCK);
  const limiter = createRateLimiter({ now: () => at });
  const h = await setup({ rateLimiter: limiter });
  const limit = REQUEST_RATE_LIMITS.selfWrite.account[0].limit;
  const prepare = async (who, key) => {
    const tree = treeWithMoments(3);
    await h.workspace.write(principal(who), { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'sec-low-' + key });
    const share = await h.shareRepo.create({ productId: PRODUCT, subjectId: who, shareId: ('low' + key).padEnd(24, 's'), treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book' });
    return { tree, share };
  };
  const alice = await prepare('alice', 'alice');
  const bob = await prepare('bob', 'bob');
  await h.waitForShowSync();
  const routes = [
    ['PUT visibility', who => ['PUT', `/api/trees/${who.tree.id}/visibility`, { visibility: 'private' }]],
    ['PUT discover', who => ['PUT', `/api/trees/${who.tree.id}/discover`, { discover: true }]],
    ['PUT discovery', who => ['PUT', `/api/shares/${who.share.shareId}/discovery`, {}]],
    ['DELETE discovery', who => ['DELETE', `/api/shares/${who.share.shareId}/discovery`, null]]
  ];
  for (const [name, route] of routes) {
    at += 61_000;
    const [method, path, body] = route(alice);
    for (let i = 0; i < limit; i += 1) {
      const res = await h.request(h.shareHandle, method, path, body, 'alice');
      assert.equal(res.status, 200, `${name} ${i}`);
    }
    const blocked = await h.request(h.shareHandle, method, path, body, 'alice');
    assert.equal(blocked.status, 429, `${name} 429`);
    assert.equal(blocked.body.error.code, 'rate_limited');
    assert.ok(Number(blocked.headers['retry-after']) >= 1, `${name} retry-after`);
    const [otherMethod, otherPath, otherBody] = route(bob);
    assert.equal((await h.request(h.shareHandle, otherMethod, otherPath, otherBody, 'bob')).status, 200, `${name}: 다른 계정은 섞이지 않는다`);
  }
  at += 61_000;
  for (let i = 0; i < limit; i += 1) {
    const share = await h.shareRepo.create({ productId: PRODUCT, subjectId: 'alice', shareId: ('revoke' + i).padEnd(24, 'r'), treeId: alice.tree.id, entryMomentId: alice.tree.moments[0].id, view: 'book' });
    assert.equal((await h.request(h.shareHandle, 'DELETE', `/api/shares/${share.shareId}`, null, 'alice')).status, 200, `revoke ${i}`);
  }
  const extra = await h.shareRepo.create({ productId: PRODUCT, subjectId: 'alice', shareId: 'revoke-limit-extra'.padEnd(24, 'r'), treeId: alice.tree.id, entryMomentId: alice.tree.moments[0].id, view: 'book' });
  const blockedRevoke = await h.request(h.shareHandle, 'DELETE', `/api/shares/${extra.shareId}`, null, 'alice');
  assert.equal(blockedRevoke.status, 429);
  assert.equal(blockedRevoke.body.error.code, 'rate_limited');
  assert.ok(Number(blockedRevoke.headers['retry-after']) >= 1);
  const bobShare = await h.shareRepo.create({ productId: PRODUCT, subjectId: 'bob', shareId: 'revoke-bob-own-share'.padEnd(24, 'r'), treeId: bob.tree.id, entryMomentId: bob.tree.moments[0].id, view: 'book' });
  assert.equal((await h.request(h.shareHandle, 'DELETE', `/api/shares/${bobShare.shareId}`, null, 'bob')).status, 200, '다른 계정은 섞이지 않는다');
});

// #2990: 공유 주소 없이 '둘러보기 소개'만 켠 새 공개 트리 — 서버가 공유 주소를 만들어 둘러보기에 실제로 나오게 한다.
test('#2990 공유 주소 없는 새 공개 트리에서 소개를 켜면 서버가 링크를 만들어 둘러보기·내 공개 트리에 나온다', async () => {
  const h = await setup();
  const tree = treeWithMoments(3);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-2990' });
  await h.waitForShowSync();
  // 쉬운 추가·첫 여정과 같은 길: 공개로만 바꾸고 공유 주소는 만들지 않는다.
  await h.shareService.setTreeVisibility('alice', tree.id, 'public');
  assert.deepEqual(await h.shareRepo.list({ productId: PRODUCT, subjectId: 'alice' }), [], '공개로만 바꾼 새 트리에는 공유 주소가 없다');
  const before = await h.request(h.communityHandle, 'GET', '/api/community/me/public-trees', null, 'alice');
  assert.deepEqual(before.body.trees, [], '공유 주소가 없으면 내 공개 트리 목록에도 없다');
  const on = await h.discoverOn(tree);
  assert.equal(on.status, 200);
  assert.equal(on.body.discover, true, '소개가 저장된다');
  const rows = (await h.shareRepo.list({ productId: PRODUCT, subjectId: 'alice' })).filter(row => row.status === 'active');
  assert.equal(rows.length, 1, '서버가 공유 주소를 하나 만든다');
  assert.equal(rows[0].treeId, tree.id);
  assert.equal(rows[0].view, 'book', '처음 열 보기는 기본값 책');
  assert.equal(rows[0].entryMomentId, tree.moments[0].id, '처음 보여 줄 순간은 첫 순간');
  assert.equal(rows[0].origin, 'owner', '주인이 만든 링크와 같은 종류라 공유 판 목록에도 보인다');
  const after = await h.request(h.communityHandle, 'GET', '/api/community/me/public-trees', null, 'alice');
  assert.deepEqual(after.body.trees, [{ treeId: tree.id, shareId: rows[0].shareId, url: '/t/' + rows[0].shareId }], '내 공개 트리 목록에 나온다');
  const items = (await h.browse()).items;
  assert.equal(items.length, 1, '둘러보기 카드가 나온다');
  assert.equal(items[0].shareId, rows[0].shareId, '카드는 만들어진 공유 주소로 열린다');
  assert.equal((await h.request(h.shareHandle, 'GET', `/api/public/shares/${rows[0].shareId}`)).status, 200, '카드의 링크가 열린다');
  const state = await h.request(h.shareHandle, 'GET', `/api/trees/${tree.id}/discover`, null, 'alice');
  assert.equal(state.body.listed, true, '서재 표시가 쓰는 값도 참이다');
  // 소개를 꺼도 링크는 남고 목록에서만 빠진다.
  const off = await h.request(h.shareHandle, 'PUT', `/api/trees/${tree.id}/discover`, { discover: false }, 'alice');
  assert.deepEqual(off.body, { treeId: tree.id, discover: false, listed: false, pending: false });
  assert.deepEqual((await h.browse()).items, [], '끄면 둘러보기에서 빠진다');
  assert.equal((await h.shareRepo.list({ productId: PRODUCT, subjectId: 'alice' })).filter(row => row.status === 'active').length, 1, '링크는 그대로 남는다');
});

test('#2990 나만 보기 트리는 소개를 켜도 공유 주소를 만들지 않고 둘러보기에도 나오지 않는다', async () => {
  const h = await setup();
  const tree = treeWithMoments(3);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-2990-private' });
  await h.waitForShowSync();
  const on = await h.discoverOn(tree);
  assert.equal(on.status, 200);
  assert.deepEqual(on.body, { treeId: tree.id, discover: true, listed: false, pending: false }, '소개는 저장되지만 지금 나오지는 않는다(나만 보기라 순간을 채워도 안내 대상이 아니다)');
  assert.deepEqual(await h.shareRepo.list({ productId: PRODUCT, subjectId: 'alice' }), [], '나만 보기 트리에는 공유 주소를 만들지 않는다');
  assert.deepEqual((await h.browse()).items, [], '둘러보기에 나오지 않는다');
  // 소개를 켜 둔 채 공개로 바꾸면 그때 링크를 만들어 실제로 나오게 한다.
  const made = await h.shareService.setTreeVisibility('alice', tree.id, 'public');
  assert.equal(made.visibility, 'public');
  const rows = (await h.shareRepo.list({ productId: PRODUCT, subjectId: 'alice' })).filter(row => row.status === 'active');
  assert.equal(rows.length, 1, '공개로 바꿀 때 공유 주소를 만든다');
  assert.equal((await h.browse()).items.length, 1, '그때부터 둘러보기에 나온다');
  const state = await h.request(h.shareHandle, 'GET', `/api/trees/${tree.id}/discover`, null, 'alice');
  assert.equal(state.body.listed, true, '서재 표시도 참이 된다');
});

test('#2990 이미 공유 주소가 있는 트리는 소개를 켜도 링크를 새로 만들지 않는다', async () => {
  const h = await setup();
  const tree = treeWithMoments(3);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-2990-existing' });
  await h.waitForShowSync();
  const shareId = await ownerShareId(h, tree);
  await h.browse(); // 둘러보기 목록이 보는 공유 행을 메모리 모형에도 반영한다(운영은 같은 DB다).
  const on = await h.discoverOn(tree);
  assert.deepEqual(on.body, { treeId: tree.id, discover: true, listed: true, pending: false });
  const rows = (await h.shareRepo.list({ productId: PRODUCT, subjectId: 'alice' })).filter(row => row.status === 'active');
  assert.deepEqual(rows.map(row => row.shareId), [shareId], '기존 링크 하나 그대로다');
  const items = (await h.browse()).items;
  assert.equal(items.length, 1);
  assert.equal(items[0].shareId, shareId, '둘러보기 카드도 기존 링크다');
});

// #2990: 소개를 켜 두어도 둘러보기 목록에 실제로 나오지 않으면 listed 는 거짓 — 서재가 '둘러보기에 보임'을 그리지 않는다.
test('#2990 순간이 모자라거나 시험 계정이면 소개를 켜도 listed 는 거짓이다', async () => {
  const h = await setup();
  const thin = treeWithMoments(1);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [thin] }, expectedRevision: 0, clientKey: 'seed-2990-thin' });
  await h.waitForShowSync();
  await h.shareService.setTreeVisibility('alice', thin.id, 'public');
  const on = await h.discoverOn(thin);
  assert.deepEqual(on.body, { treeId: thin.id, discover: true, listed: false, pending: true }, '순간 1개는 둘러보기 최소 수에 못 미치니 아직 안 보임으로 알린다');
  assert.equal((await h.request(h.shareHandle, 'GET', `/api/trees/${thin.id}/discover`, null, 'alice')).body.listed, false, '서재 표시도 거짓이다');
  const grown = addMoment(thin, { subject: '윤슬', title: '두 번째 순간', note: '기록', emotion: '위로', date: '2026-11-02', url: '' }, thin.moments[0].id, CLOCK);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [grown] }, expectedRevision: 1, clientKey: 'seed-2990-thin-2' });
  await h.waitForShowSync();
  assert.equal((await h.browse()).items.length, 1, '순간이 2개가 되면 둘러보기에 나온다');
  assert.equal((await h.request(h.shareHandle, 'GET', `/api/trees/${thin.id}/discover`, null, 'alice')).body.listed, true, '그때 서재 표시가 켜진다');

  const t = await setup({ roles: { alice: ROLE_TESTER } });
  const testerTree = treeWithMoments(3);
  await t.workspace.write(principal('alice'), { state: { version: 1, trees: [testerTree] }, expectedRevision: 0, clientKey: 'seed-2990-tester' });
  await t.waitForShowSync();
  await t.shareService.setTreeVisibility('alice', testerTree.id, 'public');
  const testerOn = await t.discoverOn(testerTree);
  assert.deepEqual(testerOn.body, { treeId: testerTree.id, discover: true, listed: false, pending: false }, '시험 계정 트리는 켜도 목록에 나오지 않는다');
  assert.deepEqual((await t.browse()).items, [], '둘러보기 목록에도 없다');
});

// #2990: 공개 트리의 마지막 살아 있는 공유 링크를 취소하면 둘러보기 소개도 꺼진다 — 링크를 취소한 뜻(남에게 안 보이게)을 따른다.
test('#2990 마지막 공유 링크를 취소하면 소개도 꺼져 목록·서재 표시에서 빠지고, 다시 켜면 새 링크로 돌아온다', async () => {
  const h = await setup();
  const tree = treeWithMoments(3);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-2990-revoke' });
  await h.waitForShowSync();
  await h.shareService.setTreeVisibility('alice', tree.id, 'public');
  const on = await h.discoverOn(tree);
  assert.equal(on.body.discover, true, '소개를 켜면');
  const first = (await h.shareRepo.list({ productId: PRODUCT, subjectId: 'alice' })).filter(row => row.status === 'active');
  assert.equal(first.length, 1, '서버가 만든 링크 하나');
  const listed = (await h.browse()).items;
  assert.equal(listed.length, 1, '둘러보기 카드가 나온다');
  assert.equal((await h.request(h.shareHandle, 'GET', `/api/trees/${tree.id}/discover`, null, 'alice')).body.listed, true, '서재 표시가 켜진다');

  const revoked = await h.request(h.shareHandle, 'DELETE', `/api/shares/${first[0].shareId}`, null, 'alice');
  assert.equal(revoked.status, 200);
  assert.equal(revoked.body.share.status, 'revoked');
  assert.equal(revoked.body.discoverStopped, true, '소개도 껐다는 표시를 함께 돌려준다(공유 판 안내 줄)');
  const state = await h.request(h.shareHandle, 'GET', `/api/trees/${tree.id}/discover`, null, 'alice');
  assert.deepEqual(state.body, { treeId: tree.id, discover: false, listed: false, pending: false }, '소개가 꺼져 서재 표시도 꺼진다');
  assert.deepEqual((await h.browse()).items, [], '둘러보기 목록에서 빠진다');
  assert.equal((await h.request(h.shareHandle, 'GET', `/api/public/shares/${first[0].shareId}`)).status, 410, '취소한 링크는 닫힌다');

  const again = await h.discoverOn(tree);
  assert.equal(again.status, 200);
  assert.equal(again.body.discover, true, '다시 켜면');
  const rows = (await h.shareRepo.list({ productId: PRODUCT, subjectId: 'alice' })).filter(row => row.status === 'active');
  assert.equal(rows.length, 1, '기본값으로 새 링크를 하나 만든다');
  assert.notEqual(rows[0].shareId, first[0].shareId, '취소한 주소가 아니라 새 주소다');
  const items = (await h.browse()).items;
  assert.equal(items.length, 1, '둘러보기에 다시 나온다');
  assert.equal(items[0].shareId, rows[0].shareId, '둘러보기 카드가 새 링크로 열린다');
  assert.deepEqual((await h.request(h.shareHandle, 'GET', `/api/trees/${tree.id}/discover`, null, 'alice')).body,
    { treeId: tree.id, discover: true, listed: true, pending: false }, '서재 표시도 다시 켜진다');
});

test('#2990 링크가 둘 이상이면 하나를 취소해도 소개는 켜진 채 남는다', async () => {
  const h = await setup();
  const tree = treeWithMoments(3);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-2990-two' });
  await h.waitForShowSync();
  const firstId = await ownerShareId(h, tree);
  const input = { treeId: tree.id, mode: 'video' };
  const preview = await h.shareService.projection('alice', input);
  const second = await h.shareService.create('alice', { ...input, previewToken: preview.previewToken });
  assert.notEqual(second.share.id, firstId);
  await h.browse(); // 둘러보기 목록이 보는 공유 행을 메모리 모형에도 반영한다.
  await h.discoverOn(tree);
  const revoked = await h.request(h.shareHandle, 'DELETE', `/api/shares/${firstId}`, null, 'alice');
  assert.equal(revoked.status, 200);
  assert.equal(revoked.body.discoverStopped, undefined, '살아 있는 링크가 남았으면 소개는 그대로다');
  const state = await h.request(h.shareHandle, 'GET', `/api/trees/${tree.id}/discover`, null, 'alice');
  assert.deepEqual(state.body, { treeId: tree.id, discover: true, listed: true, pending: false });
  assert.equal((await h.browse()).items.length, 1, '둘러보기에는 남은 링크로 계속 나온다');
});

// #2990: 순간 0개 공개 트리에서 소개를 켠 뒤 순간을 채우면, 저장(뒤처리 줄)에서 링크가 생겨 둘러보기에 나온다.
test('#2990 순간 0개 공개 트리는 소개를 켜도 아직 안 보임이고, 순간이 생긴 저장에서 링크가 만들어져 나온다', async () => {
  const h = await setup();
  const base = treeWithMoments(1);
  const empty = { ...base, coverMomentId: '', moments: [] };
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [empty] }, expectedRevision: 0, clientKey: 'seed-2990-empty' });
  await h.waitForShowSync();
  await h.shareService.setTreeVisibility('alice', empty.id, 'public');
  const on = await h.discoverOn(empty);
  assert.equal(on.status, 200);
  assert.deepEqual(on.body, { treeId: empty.id, discover: true, listed: false, pending: true }, '순간이 없어 공유할 것이 없으니 링크 없이 아직 안 보임');
  assert.deepEqual(await h.shareRepo.list({ productId: PRODUCT, subjectId: 'alice' }), [], '순간이 없으면 링크를 만들지 않는다');
  assert.deepEqual((await h.browse()).items, [], '둘러보기에 나오지 않는다');

  // 순간 1개: 링크는 생기지만 둘러보기 최소 수에 못 미쳐 아직 안 보임이다.
  let tree = addMoment(empty, { subject: '윤슬', title: '첫 순간', note: '기록', emotion: '설렘', date: '2026-11-01', url: '' }, null, CLOCK);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 1, clientKey: 'seed-2990-one' });
  await h.waitForShowSync();
  const one = (await h.shareRepo.list({ productId: PRODUCT, subjectId: 'alice' })).filter(row => row.status === 'active');
  assert.equal(one.length, 1, '순간이 처음 생긴 저장에서 공유 링크를 만든다');
  assert.equal(one[0].view, 'book');
  assert.equal(one[0].momentCount, 1);
  assert.deepEqual((await h.browse()).items, [], '순간 1개는 둘러보기 최소 수에 못 미친다');
  assert.deepEqual((await h.request(h.shareHandle, 'GET', `/api/trees/${tree.id}/discover`, null, 'alice')).body,
    { treeId: tree.id, discover: true, listed: false, pending: true }, '서재 표시는 아직 안 보임');

  // 순간 3개: 같은 링크로 바로 목록에 나오고 서재 표시도 켜진다(새 링크를 또 만들지 않는다).
  tree = addMoment(tree, { subject: '윤슬', title: '둘째 순간', note: '기록', emotion: '위로', date: '2026-11-02', url: '' }, tree.moments[0].id, CLOCK);
  tree = addMoment(tree, { subject: '윤슬', title: '셋째 순간', note: '기록', emotion: '고마움', date: '2026-11-03', url: '' }, tree.moments[0].id, CLOCK);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 2, clientKey: 'seed-2990-three' });
  await h.waitForShowSync();
  const rows = (await h.shareRepo.list({ productId: PRODUCT, subjectId: 'alice' })).filter(row => row.status === 'active');
  assert.equal(rows.length, 1, '이미 만든 링크 하나 그대로다');
  assert.equal(rows[0].shareId, one[0].shareId);
  assert.equal(rows[0].momentCount, 3);
  const items = (await h.browse()).items;
  assert.equal(items.length, 1, '둘러보기에 나온다');
  assert.equal(items[0].shareId, one[0].shareId);
  assert.deepEqual((await h.request(h.shareHandle, 'GET', `/api/trees/${tree.id}/discover`, null, 'alice')).body,
    { treeId: tree.id, discover: true, listed: true, pending: false }, '서재 표시가 켜진다');
});

test('#2990 나만 보기 트리와 이미 공유 주소가 있는 트리는 저장에서 링크를 새로 만들지 않는다', async () => {
  const h = await setup();
  const privateTree = treeWithMoments(1);
  const sharedTree = treeWithMoments(2);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [privateTree] }, expectedRevision: 0, clientKey: 'seed-2990-guards' });
  await h.waitForShowSync();
  await h.discoverOn(privateTree); // 나만 보기 + 소개 켬
  const privateGrown = addMoment(privateTree, { subject: '윤슬', title: '둘째', note: '', emotion: '설렘', date: '2026-11-02', url: '' }, privateTree.moments[0].id, CLOCK);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [privateGrown] }, expectedRevision: 1, clientKey: 'seed-2990-guards-1' });
  await h.waitForShowSync();
  assert.deepEqual(await h.shareRepo.list({ productId: PRODUCT, subjectId: 'alice' }), [], '나만 보기 트리에는 저장이 있어도 링크를 만들지 않는다');

  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [sharedTree] }, expectedRevision: 2, clientKey: 'seed-2990-guards-2' });
  await h.waitForShowSync();
  await h.shareService.setTreeVisibility('alice', sharedTree.id, 'public');
  await h.discoverOn(sharedTree);
  const before = (await h.shareRepo.list({ productId: PRODUCT, subjectId: 'alice' })).filter(row => row.status === 'active');
  assert.equal(before.length, 1);
  const grown = addMoment(sharedTree, { subject: '윤슬', title: '셋째', note: '', emotion: '설렘', date: '2026-11-03', url: '' }, sharedTree.moments[0].id, CLOCK);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: [grown] }, expectedRevision: 3, clientKey: 'seed-2990-guards-3' });
  await h.waitForShowSync();
  const after = (await h.shareRepo.list({ productId: PRODUCT, subjectId: 'alice' })).filter(row => row.status === 'active');
  assert.deepEqual(after.map(row => row.shareId), [before[0].shareId], '이미 링크가 있는 트리는 저장으로 링크가 늘지 않는다');
  assert.equal(after[0].momentCount, 3);
});
