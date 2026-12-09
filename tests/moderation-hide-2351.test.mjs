import test from 'node:test';
import assert from 'node:assert/strict';
import { createTree, addMoment } from '../src/domain.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryShareRepo } from '../server/testing/memory-share-repo.js';
import { createMemoryCommunityRepo } from '../server/testing/memory-community-repo.js';
import { createCommunityService, createCommunityHandler } from '../server/community-service.js';
import { createShareService } from '../server/share-service.js';
import { createSocialAccess } from '../server/social-access.js';
import { projectPublicTree } from '../server/public-projection.js';
import { visibleStageMomentsSql } from '../server/db/stage-visibility-sql.js';
import { ApiError } from '../server/errors.js';

const PRODUCT = 'lovetree-test';
const principal = subjectId => ({ productId: PRODUCT, subjectId });
const CLOCK = '2026-11-01T00:00:00.000Z';
const VIDEO = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

function sampleTree() {
  let tree = createTree({ subject: '윤슬', title: '첫 무대', note: '첫 마음', emotion: '설렘', date: '2026-11-01', url: VIDEO }, CLOCK);
  const root = tree.moments[0].id;
  tree = addMoment(tree, { title: '둘째 무대', note: '둘째 마음', url: VIDEO, date: '2026-11-02', vertical: true }, root, CLOCK);
  tree = addMoment(tree, { title: '셋째 무대', note: '셋째 마음', url: VIDEO, date: '2026-11-03' }, root, CLOCK);
  // 태그는 보드 배치로 들어가는 칸이라 저장 검증 뒤에 붙는다(기존 시험과 같은 모양).
  return { ...tree, moments: tree.moments.map(m => ({ ...m, keywords: ['노래:테스트곡'] })) };
}

async function setup(extra = {}) {
  const workspaceRepo = createMemoryWorkspaceRepo();
  const workspace = createWorkspaceService({ repo: workspaceRepo, productId: PRODUCT });
  const tree = sampleTree();
  await workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-2351' });
  const shareRepo = createMemoryShareRepo();
  let share = await shareRepo.create({ productId: PRODUCT, shareId: 's'.repeat(24), subjectId: 'alice', treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', momentCount: 3 });
  share = await shareRepo.setDiscoverable({ productId: PRODUCT, subjectId: 'alice', shareId: share.shareId, discoverable: true });
  const communityRepo = createMemoryCommunityRepo({ now: () => CLOCK });
  communityRepo.seedShares([share]);
  const admin = extra.admin || { roleFor: async ({ subjectId }) => subjectId === 'admin' ? 'admin' : (subjectId === 'tester1' ? 'tester' : (subjectId === 'ai1' ? 'ai_customer' : null)) };
  const community = createCommunityService({ communityRepo, shareRepo, workspaceRepo, productId: PRODUCT, admin, makeId: () => 'c'.repeat(24), now: () => Date.UTC(2026, 10, 1) });
  const shares = createShareService({ shareRepo, workspaceRepo, communityRepo, productId: PRODUCT, admin });
  const authenticate = async request => {
    const subjectId = request.headers?.account;
    if (!subjectId) throw new ApiError(401, 'unauthenticated', 'login');
    return principal(subjectId);
  };
  const handler = createCommunityHandler({ authenticate, service: community, productId: PRODUCT });
  const access = createSocialAccess({ shareRepo, communityRepo, workspaceRepo, productId: PRODUCT });
  return { tree, workspaceRepo, workspace, shareRepo, share, communityRepo, community, shares, handler, access, authenticate };
}

const call = (handle, method, path, { body, account } = {}) => handle({
  method, path, query: new URLSearchParams(),
  headers: { ...(account ? { account } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
  body: body ? JSON.stringify(body) : ''
});

const adminPrincipal = principal('admin');
const hiddenAuditOf = (repo, action) => repo.auditRows().filter(row => row.action === action);

test('#2351 공개 투영은 숨긴 순간 id 집합이 있을 때만 빼고 links·표지·개수를 남은 순간 기준으로 맞춘다', () => {
  const tree = sampleTree();
  const [first, second] = tree.moments;
  const source = { ...tree, coverMomentId: second.id, paths: [{ id: 'p1', title: '길', reflection: '', momentIds: [first.id, second.id], public: true, createdAt: CLOCK, updatedAt: CLOCK }] };
  const hidden = projectPublicTree(source, new Set([second.id]));
  assert.equal(hidden.moments.length, 2);
  assert.ok(!hidden.moments.some(m => m.id === second.id));
  assert.equal(hidden.coverMomentId, '');
  assert.deepEqual(hidden.paths[0].momentIds, [first.id]);
  const all = projectPublicTree(source);
  assert.equal(all.moments.length, 3);
  assert.equal(all.coverMomentId, second.id);
});

test('#2351 관리자가 순간을 숨기면 공개 읽기·태그·피드·순간 공감에서 빠지고 주인 저장에도 그대로이며 보이기로 되돌아온다', async () => {
  const d = await setup();
  const target = d.tree.moments[1];
  const before = await d.shares.read(d.share.shareId, {});
  assert.equal(before.tree.moments.length, 3);

  const result = await d.community.hideMomentDirect(adminPrincipal, d.share.shareId, target.id, { hidden: true, reason: '광고성 링크' });
  assert.equal(result.hidden, true);
  assert.deepEqual(hiddenAuditOf(d.communityRepo, 'hide_moment').map(r => ({ targetType: r.targetType, targetId: r.targetId, actorSubjectId: r.actorSubjectId, reason: r.reason })),
    [{ targetType: 'moment', targetId: target.id, actorSubjectId: 'admin', reason: '광고성 링크' }]);

  const after = await d.shares.read(d.share.shareId, {});
  assert.equal(after.tree.moments.length, 2);
  assert.ok(!after.tree.moments.some(m => m.id === target.id));

  const visit = await d.shares.readVisit(d.share.shareId, {});
  assert.equal(visit.body.tree.moments.length, 2);
  assert.equal(visit.body.visit.momentCount, 2);

  const tags = await d.community.tagMoments({ tag: '노래:테스트곡', viewerSubjectId: null });
  // #2351 후속: 순간을 숨기면 공유 행 개수가 2가 되어 후보 자격(3개 이상)에서 빠진다 — 숨긴 순간은 물론 목록에도 없다.
  assert.ok(!tags.items.some(item => item.id === target.id));
  assert.equal(tags.items.length, 0);

  const feed = await d.community.moments({ viewerSubjectId: null, orientation: 'all' });
  assert.ok(!feed.items.some(item => item.id === target.id));
  assert.equal(feed.items.length, 0);

  // 순간 공감·댓글·담기 복사는 숨긴 순간을 찾지 못한다(같은 404).
  await assert.rejects(() => d.access.publicMoment(d.share.shareId, target.id, null), error => error.status === 404 && error.code === 'moment_not_found');

  // 주인 저장에도 숨김이 그대로다 — 저장 문서에 표식이 없고 클라이언트가 지울 수 없다.
  const stored = await d.workspaceRepo.load({ productId: PRODUCT, subjectId: 'alice' });
  const revived = stored.doc.trees[0].moments.find(m => m.id === target.id);
  assert.equal(revived.adminHidden, undefined);
  await d.workspace.write(principal('alice'), { state: stored.doc, expectedRevision: stored.revision, clientKey: 'owner-save-2351' });
  const afterSave = await d.shares.read(d.share.shareId, {});
  assert.equal(afterSave.tree.moments.length, 2);

  const restored = await d.community.hideMomentDirect(adminPrincipal, d.share.shareId, target.id, { hidden: false, reason: '정상 확인' });
  assert.equal(restored.hidden, false);
  assert.equal(hiddenAuditOf(d.communityRepo, 'restore_moment').length, 1);
  const back = await d.shares.read(d.share.shareId, {});
  assert.equal(back.tree.moments.length, 3);
});

test('#2351 트리 숨김은 그 트리의 모든 주소를 막고 복원하면 모두 열리며 다른 트리는 그대로다', async () => {
  const d = await setup();
  const shareB = 'b'.repeat(24);
  const otherTreeShare = 'o'.repeat(24);
  // 같은 트리의 둘째 주소와 다른 트리의 주소(다른 주인 문서 없이 공유 행만으로 판정한다).
  const b = await d.shareRepo.create({ productId: PRODUCT, shareId: shareB, subjectId: 'alice', treeId: d.tree.id, entryMomentId: d.tree.moments[0].id, view: 'book', momentCount: 3 });
  const other = await d.shareRepo.create({ productId: PRODUCT, shareId: otherTreeShare, subjectId: 'bob', treeId: 'other-tree-2351', entryMomentId: 'other-moment', view: 'book', momentCount: 3 });
  d.communityRepo.seedShares([d.share, b, other]);

  await d.community.hideTreeDirect(adminPrincipal, d.share.shareId, { hidden: true, reason: '트리 전체 숨김' });
  await assert.rejects(() => d.shares.read(d.share.shareId, {}), error => error.status === 404, '주소 A');
  await assert.rejects(() => d.shares.read(shareB, {}), error => error.status === 404, '주소 B도 같은 트리라 막힌다');
  const own = await d.shares.getTreeVisibility('alice', d.tree.id);
  assert.equal(own.moderationHidden, true, '주인 본인 응답도 같은 트리 기준으로 숨김이다');

  // 숨긴 뒤 새로 만든 주소 C도 막힌다.
  const shareC = 'c'.repeat(24);
  const c = await d.shareRepo.create({ productId: PRODUCT, shareId: shareC, subjectId: 'alice', treeId: d.tree.id, entryMomentId: d.tree.moments[0].id, view: 'book', momentCount: 3 });
  d.communityRepo.seedShares([d.share, b, other, c]);
  await assert.rejects(() => d.shares.read(shareC, {}), error => error.status === 404, '새 주소 C도 막힌다');

  // 다른 트리·주인은 영향이 없다(판정만 본다 — 문서가 없는 트리는 읽지 않는다).
  assert.equal(await d.communityRepo.isHiddenShare({ productId: PRODUCT, shareId: otherTreeShare, subjectId: 'bob', treeId: 'other-tree-2351' }), false);

  await d.community.hideTreeDirect(adminPrincipal, d.share.shareId, { hidden: false, reason: '복원' });
  assert.equal((await d.shares.read(d.share.shareId, {})).tree.moments.length, 3, '주소 A가 열린다');
  assert.equal((await d.shares.read(shareB, {})).tree.moments.length, 3, '주소 B가 열린다');
  assert.equal((await d.shares.read(shareC, {})).tree.moments.length, 3, '새 주소 C가 열린다');
  assert.equal(hiddenAuditOf(d.communityRepo, 'hide_share').filter(row => row.reason === '트리 전체 숨김').length, 1);
  assert.equal(hiddenAuditOf(d.communityRepo, 'restore_share').filter(row => row.reason === '복원').length, 1);
  const ownAfter = await d.shares.getTreeVisibility('alice', d.tree.id);
  assert.equal(ownAfter.moderationHidden, false);
});

test('#2351 트리 숨김·보이기와 댓글 숨김·보이기도 같은 API·기록으로 동작한다', async () => {
  const d = await setup();
  const treeResult = await d.community.hideTreeDirect(adminPrincipal, d.share.shareId, { hidden: true, reason: '신고 반복' });
  assert.equal(treeResult.hidden, true);
  assert.equal(hiddenAuditOf(d.communityRepo, 'hide_share')[0].reason, '신고 반복');
  await assert.rejects(() => d.shares.read(d.share.shareId, {}), error => error.status === 404);
  await d.community.hideTreeDirect(adminPrincipal, d.share.shareId, { hidden: false, reason: '복구' });
  const back = await d.shares.read(d.share.shareId, {});
  assert.equal(back.tree.moments.length, 3);

  const created = await d.communityRepo.createComment({ productId: PRODUCT, commentId: 'comment-2351-a', shareId: d.share.shareId, subjectId: 'bob', body: '댓글', clientKey: 'ck-2351-a' });
  const hidden = await d.community.hideCommentDirect(adminPrincipal, created.id, { hidden: true, reason: '욕설' });
  assert.equal(hidden.hidden, true);
  assert.equal(hiddenAuditOf(d.communityRepo, 'hide_comment').at(-1).reason, '욕설');
  const listed = await d.community.commentsPage(d.share.shareId, null);
  assert.ok(!listed.comments.some(c => c.id === created.id));
  const restored = await d.community.restoreCommentDirect(adminPrincipal, created.id, { reason: '오해 해소' });
  assert.equal(restored.hidden, false);
  assert.equal(hiddenAuditOf(d.communityRepo, 'restore_comment').length, 1);
  assert.equal(hiddenAuditOf(d.communityRepo, 'restore_comment')[0].reason, '오해 해소');
  const listedAfter = await d.community.commentsPage(d.share.shareId, null);
  assert.ok(listedAfter.comments.some(c => c.id === created.id));
});

test('#2351 관리자 아닌 계정(주인 포함)과 AI 테스터 역할은 숨기기·보이기 API가 403이다', async () => {
  const d = await setup();
  const target = d.tree.moments[0].id;
  for (const account of ['alice', 'bob', 'tester1', 'ai1']) {
    await assert.rejects(() => d.community.hideMomentDirect(principal(account), d.share.shareId, target, { hidden: true, reason: 'x' }),
      error => error.status === 403 && error.code === 'admin_forbidden', account);
    await assert.rejects(() => d.community.hideTreeDirect(principal(account), d.share.shareId, { hidden: true, reason: 'x' }),
      error => error.status === 403, account);
    await assert.rejects(() => d.community.restoreCommentDirect(principal(account), 'comment-2351-a', { reason: 'x' }),
      error => error.status === 403, account);
  }
  // 핸들러도 같은 답이다.
  const denied = await call(d.handler, 'PATCH', `/api/community/admin/shares/${d.share.shareId}/moments/${target}/visibility`, { account: 'alice', body: { hidden: true, reason: 'x' } });
  assert.equal(denied.status, 403);
  const allowed = await call(d.handler, 'PATCH', `/api/community/admin/shares/${d.share.shareId}/moments/${target}/visibility`, { account: 'admin', body: { hidden: true, reason: '직접 확인' } });
  assert.equal(allowed.status, 200);
  assert.equal(allowed.body.moderation.hidden, true);
  // 사유가 500자를 넘으면 받지 않는다.
  await assert.rejects(() => d.community.hideMomentDirect(adminPrincipal, d.share.shareId, target, { hidden: true, reason: '가'.repeat(501) }),
    error => error.status === 400 && error.code === 'moderation_reason_invalid');
});

test('#2351 주인 본인 응답에만 숨김 상태가 실리고 공개 응답에는 없다', async () => {
  const d = await setup();
  const target = d.tree.moments[1].id;
  await d.community.hideMomentDirect(adminPrincipal, d.share.shareId, target, { hidden: true, reason: 'x' });
  const own = await d.shares.getTreeVisibility('alice', d.tree.id);
  assert.equal(own.moderationHidden, false);
  assert.equal(own.hiddenMomentCount, 1);
  const pub = await d.shares.read(d.share.shareId, {});
  assert.equal(pub.moderationHidden, undefined);
  assert.equal(pub.hiddenMomentCount, undefined);
  await d.community.hideTreeDirect(adminPrincipal, d.share.shareId, { hidden: true, reason: 'x' });
  const ownHiddenTree = await d.shares.getTreeVisibility('alice', d.tree.id);
  assert.equal(ownHiddenTree.moderationHidden, true);
});

test('#2351 무대 SQL에 숨긴 순간 NOT EXISTS 거름이 들어 있다', () => {
  const sql = visibleStageMomentsSql();
  assert.ok(sql.includes('lovetree_community_hidden_moments'), '숨김 판정 표를 본다');
  assert.ok(sql.includes('AND NOT EXISTS'), 'NOT EXISTS 거름');
  assert.ok(sql.includes('hm.moment_id = m.moment_id'), '순간 id로 거른다');
});

test('#2351 후속 순간 숨김은 공유 행 개수·둘러보기 후보·합계를 줄이고 복원하면 되돌린다', async () => {
  const d = await setup();
  const target = d.tree.moments[1];
  assert.equal((await d.shareRepo.load({ productId: PRODUCT, shareId: d.share.shareId })).momentCount, 3);
  const beforeTotals = await d.community.discoverTotals();
  assert.equal(beforeTotals.trees, 1);
  assert.equal(beforeTotals.moments, 3);
  const beforeList = await d.communityRepo.listDiscoverableSummaries({ productId: PRODUCT, viewerSubjectId: null, limit: 240 });
  assert.ok(beforeList.some(row => row.share.shareId === d.share.shareId));

  await d.community.hideMomentDirect(adminPrincipal, d.share.shareId, target.id, { hidden: true, reason: '광고성 링크' });
  assert.equal((await d.shareRepo.load({ productId: PRODUCT, shareId: d.share.shareId })).momentCount, 2);
  const hiddenList = await d.communityRepo.listDiscoverableSummaries({ productId: PRODUCT, viewerSubjectId: null, limit: 240 });
  assert.ok(!hiddenList.some(row => row.share.shareId === d.share.shareId), '순간 3개 중 1개를 숨기면 후보에서 빠진다');
  // discoverTotals는 1분 캐시를 쓰므로 서비스 시간을 밀어 다시 센다.
  const laterCommunity = createCommunityService({ communityRepo: d.communityRepo, shareRepo: d.shareRepo, workspaceRepo: d.workspaceRepo, productId: PRODUCT, admin: { roleFor: async () => 'admin' }, makeId: () => 'x'.repeat(24), now: () => Date.UTC(2026, 10, 1) + 120_000 });
  const hiddenTotals = await laterCommunity.discoverTotals();
  assert.equal(hiddenTotals.trees, 0);
  assert.equal(hiddenTotals.moments, 0);

  await d.community.hideMomentDirect(adminPrincipal, d.share.shareId, target.id, { hidden: false, reason: '정상 확인' });
  assert.equal((await d.shareRepo.load({ productId: PRODUCT, shareId: d.share.shareId })).momentCount, 3);
  const restoredList = await d.communityRepo.listDiscoverableSummaries({ productId: PRODUCT, viewerSubjectId: null, limit: 240 });
  assert.ok(restoredList.some(row => row.share.shareId === d.share.shareId), '복원하면 후보로 돌아온다');
  const restoredTotals = await createCommunityService({ communityRepo: d.communityRepo, shareRepo: d.shareRepo, workspaceRepo: d.workspaceRepo, productId: PRODUCT, admin: { roleFor: async () => 'admin' }, makeId: () => 'y'.repeat(24), now: () => Date.UTC(2026, 10, 1) + 240_000 }).discoverTotals();
  assert.equal(restoredTotals.trees, 1);
  assert.equal(restoredTotals.moments, 3);
});

test('#2351 후속 옛 행 미리보기 폴백은 숨긴 순간을 빼고 만든다', async () => {
  const { buildDiscoverViews } = await import('../server/discover-card.js');
  // 미리보기 최소 개수는 3이라 순간을 하나 더해 숨긴 뒤에도 남는 것으로 본다.
  let tree = sampleTree();
  tree = addMoment(tree, { title: '넷째 무대', note: '넷째 마음', url: VIDEO, date: '2026-11-04', vertical: true }, tree.moments[0].id, CLOCK);
  const [first, second] = tree.moments;
  const scan = { state: { trees: [tree] } };
  const share = { subjectId: 'alice', treeId: tree.id, entryMomentId: first.id, view: 'book' };
  const withHidden = buildDiscoverViews(scan, share, 'board', new Set([second.id]));
  assert.ok(withHidden);
  assert.equal(withHidden.card.momentCount, 3);
  assert.ok(!withHidden.previews.board.moments.some(m => m.note === second.note), '숨긴 순간의 미리보기가 남지 않는다');
  assert.ok(withHidden.previews.board.moments.length >= 1);
  const withoutHidden = buildDiscoverViews(scan, share, 'board', null);
  assert.equal(withoutHidden.card.momentCount, 4);
});

test('#2351 판정 저장소가 없을 때(적용 전) 공개 읽기가 정상 동작한다', async () => {
  const d = await setup();
  const stripped = { ...d.communityRepo };
  delete stripped.listHiddenMoments;
  delete stripped.listHiddenMomentCounts;
  const shares = createShareService({ shareRepo: d.shareRepo, workspaceRepo: d.workspaceRepo, communityRepo: stripped, productId: PRODUCT, admin: { roleFor: async () => null } });
  const read = await shares.read(d.share.shareId, {});
  assert.equal(read.tree.moments.length, 3);
});
