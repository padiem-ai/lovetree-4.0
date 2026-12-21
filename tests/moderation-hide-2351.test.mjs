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
import { createMemoryTreeVisibilityRepo } from '../server/testing/memory-tree-visibility-repo.js';
import {
  AI_MODERATION_ACTOR, AI_MODERATION_ACTOR_LABEL, aiModerationDayRange, buildAiModerationPayload,
  createAutoModerator, createModerationJudge, readAiModerationSettings, sanitizeAiModerationDecision
} from '../server/ai-auto-moderation.js';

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
  const communityRepo = createMemoryCommunityRepo({ now: extra.now || (() => CLOCK) });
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
  // 남은 순간이 최소 수(2개)라 후보 자격은 유지되지만, 숨긴 순간만 목록에서 빠진다.
  assert.ok(!tags.items.some(item => item.id === target.id));
  assert.equal(tags.items.length, 2);

  const feed = await d.community.moments({ viewerSubjectId: null, orientation: 'all' });
  assert.ok(!feed.items.some(item => item.id === target.id));
  assert.equal(feed.items.length, 1, '피드는 트리당 대표 순간 하나만 보여 준다');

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

test('작성자와 트리 주인이 지운 댓글은 각각 지운 역할만 되살린다', async () => {
  const d = await setup();
  for (const [id, deleter, forbidden, allowed, role] of [
    ['deleted-by-author', 'bob', 'alice', 'bob', 'author'],
    ['deleted-by-owner', 'alice', 'bob', 'alice', 'tree_owner']
  ]) {
    await d.communityRepo.createComment({productId:PRODUCT,commentId:id,shareId:d.share.shareId,subjectId:'bob',body:'댓글',clientKey:id});
    assert.equal((await call(d.handler,'DELETE',`/api/community/comments/${id}`,{account:deleter})).status, 200);
    assert.equal((await d.communityRepo.getComment({productId:PRODUCT,commentId:id})).deletedByRole, role);
    assert.equal((await call(d.handler,'POST',`/api/community/comments/${id}/restore`,{account:forbidden})).status, 403);
    assert.equal((await call(d.handler,'POST',`/api/community/comments/${id}/restore`,{account:allowed})).status, 200);
    assert.equal((await d.communityRepo.getComment({productId:PRODUCT,commentId:id})).status, 'visible');
  }
});

test('삭제자 기록이 없는 예전 댓글은 작성자를 막고 트리 주인만 복원한다', async () => {
  const d = await setup();
  const id = 'legacy-deleted';
  d.communityRepo.seedComments([{id,productId:PRODUCT,shareId:d.share.shareId,subjectId:'bob',body:'예전 댓글',clientKey:id,status:'deleted',deletedByRole:null,createdAt:CLOCK,updatedAt:CLOCK}]);
  await d.communityRepo.createComment({productId:PRODUCT,commentId:'legacy-reply',shareId:d.share.shareId,subjectId:'other',body:'답글',clientKey:'legacy-reply',parentId:id});
  const asAuthor=(await d.community.commentsPage(d.share.shareId,'bob')).comments.find(row=>row.id===id);
  const asOwner=(await d.community.commentsPage(d.share.shareId,'alice')).comments.find(row=>row.id===id);
  assert.equal(asAuthor.canRestore,undefined);
  assert.equal(asOwner.canRestore,true);
  assert.equal((await call(d.handler,'POST',`/api/community/comments/${id}/restore`,{account:'bob'})).status, 403);
  assert.equal((await call(d.handler,'POST',`/api/community/comments/${id}/restore`,{account:'alice'})).status, 200);
  assert.equal((await d.communityRepo.getComment({productId:PRODUCT,commentId:id})).status, 'visible');
});

test('답글이 없는 예전 댓글과 지운 답글도 복원 권한이 있는 주인에게 보인다', async () => {
  const d=await setup();
  const shareId=d.share.shareId;
  d.communityRepo.seedComments([{id:'legacy-leaf',productId:PRODUCT,shareId,subjectId:'bob',body:'이전 댓글',clientKey:'legacy-leaf',status:'deleted',deletedByRole:null,createdAt:CLOCK,updatedAt:CLOCK}]);
  await d.communityRepo.createComment({productId:PRODUCT,commentId:'reply-parent',shareId,subjectId:'bob',body:'부모',clientKey:'reply-parent'});
  await d.communityRepo.createComment({productId:PRODUCT,commentId:'deleted-reply',shareId,subjectId:'bob',body:'답글',clientKey:'deleted-reply',parentId:'reply-parent'});
  await d.community.deleteComment('alice','deleted-reply');
  const owner=(await d.community.commentsPage(shareId,'alice',{includeDeleted:true})).comments;
  assert.equal(owner.find(row=>row.id==='legacy-leaf')?.canRestore,true);
  assert.equal(owner.find(row=>row.id==='deleted-reply')?.canRestore,true);
  const author=(await d.community.commentsPage(shareId,'bob',{includeDeleted:true})).comments;
  assert.notEqual(author.find(row=>row.id==='legacy-leaf')?.canRestore,true);
  assert.notEqual(author.find(row=>row.id==='deleted-reply')?.canRestore,true);
});

test('일반 댓글 목록은 삭제 댓글을 감추고 요청한 복원 목록만 권한을 확인해 싣는다', async () => {
  const d=await setup();
  const id='legacy-opt-in';
  d.communityRepo.seedComments([{id,productId:PRODUCT,shareId:d.share.shareId,subjectId:'bob',body:'댓글',clientKey:id,status:'deleted',deletedByRole:null,createdAt:CLOCK,updatedAt:CLOCK}]);
  const path=`/api/community/shares/${d.share.shareId}/comments`;
  const read=(account,query)=>d.handler({method:'GET',path,query:new URLSearchParams(query),headers:{account},body:''});
  assert.equal((await read('alice','')).body.comments.some(row=>row.id===id),false);
  assert.equal((await read('alice','includeDeleted=1')).body.comments.find(row=>row.id===id)?.canRestore,true);
  assert.equal((await read('bob','includeDeleted=1')).body.comments.some(row=>row.id===id),false);
});

test('탈퇴 계정의 지워진 댓글 자리는 주인도 공개 댓글로 되살리지 못한다', async () => {
  const d=await setup();
  const id='withdrawn-placeholder';
  d.communityRepo.seedComments([{id,productId:PRODUCT,shareId:d.share.shareId,subjectId:'deleted-account',body:'삭제된 댓글',clientKey:id,status:'deleted',deletedByRole:null,createdAt:CLOCK,updatedAt:CLOCK}]);
  await d.communityRepo.createComment({productId:PRODUCT,commentId:'withdrawn-reply',shareId:d.share.shareId,subjectId:'other',body:'답글',clientKey:'withdrawn-reply',parentId:id});
  const placeholder=(await d.community.commentsPage(d.share.shareId,'alice')).comments.find(row=>row.id===id);
  assert.equal(placeholder.canRestore,undefined);
  assert.equal((await call(d.handler,'POST',`/api/community/comments/${id}/restore`,{account:'alice'})).status,403);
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
  const stillListed = await d.communityRepo.listDiscoverableSummaries({ productId: PRODUCT, viewerSubjectId: null, limit: 240 });
  assert.ok(stillListed.some(row => row.share.shareId === d.share.shareId), '최소 수(2개)면 후보 자격이 유지된다');
  await d.community.hideMomentDirect(adminPrincipal, d.share.shareId, d.tree.moments[2].id, { hidden: true, reason: '광고성 링크' });
  assert.equal((await d.shareRepo.load({ productId: PRODUCT, shareId: d.share.shareId })).momentCount, 1);
  const hiddenList = await d.communityRepo.listDiscoverableSummaries({ productId: PRODUCT, viewerSubjectId: null, limit: 240 });
  assert.ok(!hiddenList.some(row => row.share.shareId === d.share.shareId), '순간이 최소 수 미만이면 후보에서 빠진다');
  // discoverTotals는 1분 캐시를 쓰므로 서비스 시간을 밀어 다시 센다.
  const laterCommunity = createCommunityService({ communityRepo: d.communityRepo, shareRepo: d.shareRepo, workspaceRepo: d.workspaceRepo, productId: PRODUCT, admin: { roleFor: async () => 'admin' }, makeId: () => 'x'.repeat(24), now: () => Date.UTC(2026, 10, 1) + 120_000 });
  const hiddenTotals = await laterCommunity.discoverTotals();
  assert.equal(hiddenTotals.trees, 0);
  assert.equal(hiddenTotals.moments, 0);

  await d.community.hideMomentDirect(adminPrincipal, d.share.shareId, target.id, { hidden: false, reason: '정상 확인' });
  await d.community.hideMomentDirect(adminPrincipal, d.share.shareId, d.tree.moments[2].id, { hidden: false, reason: '정상 확인' });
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

const TARGET_KEYS = ['tags', 'target_id', 'target_type', 'text', 'title', 'url', 'video_channel', 'video_title'];
const SANCTION_ACTIONS = new Set(['warn_member', 'restrict_write', 'suspend_member', 'suspend_permanent', 'force_withdraw']);

function sharedClock(start = CLOCK) {
  let stamp = start;
  return { now: () => stamp, set(value) { stamp = value; } };
}

function allowDecision(payload) {
  return { status: 'ok', decision: { target_id: payload.target.target_id, verdict: 'allow', category: 'none', confidence: 0.99 } };
}

function scripted(decide) {
  const calls = [];
  const judge = async payload => {
    calls.push(structuredClone(payload));
    return decide(payload, calls.length);
  };
  return { calls, judge };
}

async function aiSetup({ enabled = true, autoHide = true, judge, dailyLimit = 100, maxConcurrent = 1, clock, visibilityRepo = null, url = '', key = '', fetchImpl, onUsage = null } = {}) {
  const stamp = clock || sharedClock();
  const base = await setup({ now: stamp.now });
  let n = 0;
  // 기존 숨김 단정은 자동 숨김 켜짐으로 본다. 판단만 기록 시험은 autoHide:false를 명시한다.
  const moderator = createAutoModerator({
    communityRepo: base.communityRepo, shareRepo: base.shareRepo, workspaceRepo: base.workspaceRepo, visibilityRepo,
    productId: PRODUCT, enabled, autoHide, judge, url, key, fetchImpl, dailyLimit, maxConcurrent, now: stamp.now, onUsage,
    makeId: () => 'attempt' + String(++n).padStart(8, '0')
  });
  const admin = { roleFor: async ({ subjectId }) => subjectId === 'admin' ? 'admin' : (subjectId === 'tester1' ? 'tester' : (subjectId === 'ai1' ? 'ai_customer' : null)) };
  let idn = 0;
  const community = createCommunityService({
    communityRepo: base.communityRepo, shareRepo: base.shareRepo, workspaceRepo: base.workspaceRepo, visibilityRepo,
    productId: PRODUCT, admin, makeId: () => 'c' + String(++idn).padStart(23, '0'), now: () => Date.parse(stamp.now()), autoModeration: moderator
  });
  const handler = createCommunityHandler({ authenticate: base.authenticate, service: community, productId: PRODUCT });
  return { ...base, clock: stamp, moderator, community, handler };
}

function aiRows(repo, state) {
  return repo.auditRows().filter(row => row.actorSubjectId === AI_MODERATION_ACTOR && (!state || JSON.parse(row.reason).state === state));
}

test('#2351 4단계 숨김 판정은 허용 분류와 확신 0.98 이상일 때만 hide로 남는다', () => {
  const id = 'moment-1';
  const decide = (verdict, category, confidence, targetId = id) => sanitizeAiModerationDecision(
    { status: 'ok', decision: { target_id: targetId, verdict, category, confidence } }, id);
  for (const category of ['sexual', 'violence', 'hate', 'spam']) {
    assert.deepEqual(decide('hide', category, 0.98), { verdict: 'hide', category, confidence: 0.98 }, category);
  }
  assert.equal(decide('hide', 'violence', 0.979).verdict, 'review');
  assert.equal(decide('hide', 'violence', 0.979).confidence, null);
  assert.equal(decide('hide', 'hate', '0.99').verdict, 'review', '문자 신뢰도');
  assert.equal(decide('hide', 'hate', '0.99').confidence, null);
  assert.equal(decide('hide', 'spam', 0.99, 'other-id').verdict, 'review', '다른 대상 id');
  assert.equal(decide('hide', 'drugs', 0.99).verdict, 'review', '목록 밖 분류');
  assert.equal(decide('hide', 'drugs', 0.99).category, 'none');
  assert.deepEqual(decide('hide', 'none', 0.99), { verdict: 'review', category: 'none', confidence: 0.99 });
  assert.equal(decide('allow', 'none', 0.98).verdict, 'allow');
  assert.equal(decide('allow', 'none', 0.979).verdict, 'review');
  assert.equal(decide('allow', 'spam', 0.99).verdict, 'review');
  assert.equal(decide('ban', 'none', 0.99).verdict, 'review');
  assert.deepEqual(sanitizeAiModerationDecision({ status: 'unavailable' }, id), { verdict: 'unavailable', category: 'none', confidence: null });
  const low = readAiModerationSettings({});
  assert.equal(low.enabled, false);
  assert.equal(low.dailyLimit, 100);
  assert.equal(readAiModerationSettings({ LT_AI_MODERATION_ENABLED: 'true' }).enabled, false);
  assert.equal(readAiModerationSettings({ LT_AI_MODERATION_ENABLED: '1', LT_AI_MODERATION_DAILY_LIMIT: '3' }).dailyLimit, 3);
  assert.equal(aiModerationDayRange('2026-11-01T14:00:00.000Z').dayStart, '2026-10-31T15:00:00.000Z');
  assert.equal(aiModerationDayRange('2026-11-01T15:00:00.000Z').dayStart, '2026-11-01T15:00:00.000Z');
});

test('#2351 4단계 판단 요청은 공개 필드만 담고 키는 본문에 넣지 않는다', async () => {
  const payload = buildAiModerationPayload({
    target_id: 'm1', target_type: 'moment', title: '제목', text: '본문', url: VIDEO,
    video_title: '영상', video_channel: '채널', tags: ['태그', 1, ''],
    email: 'fan@example.test', subjectId: 'alice', reporter: 'bob', reason: '신고 이유'
  });
  assert.deepEqual(Object.keys(payload).sort(), ['locale', 'mode', 'policy_version', 'target']);
  assert.equal(payload.mode, 'community_moderation');
  assert.deepEqual(Object.keys(payload.target).sort(), TARGET_KEYS);
  assert.equal(JSON.stringify(payload).includes('fan@example.test'), false);
  assert.equal(JSON.stringify(payload).includes('alice'), false);
  // #2880: 판단기는 일반 창구 하나뿐이다 — 옛 전용 창구 판단기(createHttpModerationJudge)는 걷어 냈다.
  let fetched = 0;
  const missing = createModerationJudge({ fetchImpl: async () => { fetched += 1; return Response.json({ status: 'ok', text: '{}' }); } });
  const missingResult = await missing(payload);
  assert.equal(missingResult.status, 'unavailable', '설정이 없으면 창구를 부르지 않고 unavailable');
  assert.equal(fetched, 0);
  let seen = null;
  const live = createModerationJudge({
    genericUrl: 'https://generic.test', genericKey: 'secret-key-2351', productId: PRODUCT, userHashSecret: 'x'.repeat(32),
    fetchImpl: async (_url, init) => {
      seen = init;
      const inner = JSON.parse(JSON.parse(init.body).messages[0].content);
      return Response.json({ status: 'ok', text: JSON.stringify({ verdict: 'allow', category: 'none', confidence: 1 }) });
    }
  });
  const liveResult = await live(payload);
  assert.equal(liveResult.status, 'ok');
  assert.equal(liveResult.decision.verdict, 'allow');
  assert.equal(String(seen.headers['x-padiem-app-key']), 'secret-key-2351');
  assert.equal(seen.headers['x-padiem-app-id'], 'lovetree');
  assert.equal(seen.redirect, 'error');
  assert.equal(String(seen.body).includes('secret-key-2351'), false);
});

test('#2351 4단계 명백한 순간은 숨기고 트리는 남기며 주인 원본과 안내만 유지한다', async () => {
  const seenDuring = [];
  const { calls, judge } = scripted(async payload => {
    if (payload.target.target_type === 'share') seenDuring.push(await harness.moderator.listReviews());
    if (payload.target.text.includes('둘째 마음')) return { status: 'ok', decision: { target_id: payload.target.target_id, verdict: 'hide', category: 'sexual', confidence: 0.98 } };
    return allowDecision(payload);
  });
  const harness = await aiSetup({ judge, maxConcurrent: 1 });
  let sanctions = 0;
  const applySanction = harness.communityRepo.applySanction.bind(harness.communityRepo);
  harness.communityRepo.applySanction = async (...args) => { sanctions += 1; return applySanction(...args); };
  const stored = await harness.workspaceRepo.load({ productId: PRODUCT, subjectId: 'alice' });
  const doc = structuredClone(stored.doc);
  const root = doc.trees[0].moments[0];
  for (const [id, mark] of [['secretpriv2351', { visibility: 'private' }], ['secretpub2351', { public: false }], ['secretflag2351', { private: true }]]) {
    doc.trees[0].moments.push({ ...root, id, parentId: root.id, title: '비밀 ' + id, note: '비공개 마음 ' + id, links: [], keywords: ['비밀:' + id], ...mark });
  }
  await harness.workspace.write(principal('alice'), { state: doc, expectedRevision: stored.revision, clientKey: 'priv-2351-seed' });
  assert.equal(await harness.moderator.reviewPublicTree(harness.share.shareId), true);
  await harness.moderator.waitForIdle();
  const target = harness.tree.moments[1];
  const pub = await harness.shares.read(harness.share.shareId, {});
  assert.equal(pub.tree.moments.length, 2);
  assert.ok(!pub.tree.moments.some(moment => moment.id === target.id));
  assert.equal(pub.moderationHidden, undefined);
  assert.equal(pub.hiddenMomentCount, undefined);
  const own = await harness.shares.getTreeVisibility('alice', harness.tree.id);
  assert.equal(own.moderationHidden, false);
  assert.equal(own.hiddenMomentCount, 1);
  const saved = await harness.workspaceRepo.load({ productId: PRODUCT, subjectId: 'alice' });
  assert.ok(saved.doc.trees[0].moments.some(moment => moment.id === target.id && moment.note === '둘째 마음'));
  const hide = harness.communityRepo.auditRows().filter(row => row.action === 'hide_moment');
  assert.equal(hide.length, 1);
  assert.equal(hide[0].actorSubjectId, AI_MODERATION_ACTOR);
  assert.equal(hide[0].targetId, target.id);
  const reason = JSON.parse(hide[0].reason);
  assert.equal(reason.state, 'hidden');
  assert.equal(reason.category, 'sexual');
  assert.equal(reason.confidence, 0.98);
  assert.ok(reason.contentHash && hide[0].reason.length < 500);
  assert.equal(sanctions, 0);
  assert.equal(harness.communityRepo.auditRows().some(row => SANCTION_ACTIONS.has(row.action)), false);
  assert.equal(calls.filter(item => item.target.target_type === 'moment').length, 3, '비공개 순간은 보내지 않는다');
  assert.equal(calls.some(item => JSON.stringify(item).includes('비공개 마음')), false);
  assert.equal(calls.some(item => JSON.stringify(item).includes('alice')), false);
  const shareCall = calls.find(item => item.target.target_type === 'share');
  assert.equal(shareCall.target.text, '');
  assert.equal(shareCall.target.url, '');
  assert.equal(shareCall.target.title, '윤슬');
  assert.equal(shareCall.mode, 'community_moderation');
  assert.deepEqual(Object.keys(shareCall.target).sort(), TARGET_KEYS);
  assert.ok(calls.some(item => item.target.tags.includes('노래:테스트곡')));
  assert.equal(seenDuring[0].find(item => item.targetType === 'share').state, 'review', '판단 중은 확인 대기로 보인다');
  assert.equal(seenDuring[0][0].actorLabel, AI_MODERATION_ACTOR_LABEL);
  assert.equal(JSON.stringify(seenDuring[0]).includes(AI_MODERATION_ACTOR), false);
});

test('#2351 4단계 애매함·허용·실패는 공개 상태를 바꾸지 않고 허용만 대기에서 뺀다', async () => {
  const { judge } = scripted(payload => {
    if (payload.target.text.includes('둘째')) return { status: 'ok', decision: { target_id: payload.target.target_id, verdict: 'hide', category: 'spam', confidence: 0.979 } };
    if (payload.target.text.includes('셋째')) return { status: 'ok', decision: { target_id: payload.target.target_id, verdict: 'review', category: 'hate', confidence: 0.99 } };
    if (payload.target.target_type === 'share') return { status: 'unavailable' };
    return allowDecision(payload);
  });
  const d = await aiSetup({ judge, maxConcurrent: 1 });
  await d.moderator.reviewPublicTree(d.share.shareId);
  await d.moderator.waitForIdle();
  assert.equal((await d.shares.read(d.share.shareId, {})).tree.moments.length, 3);
  assert.equal(d.communityRepo.auditRows().some(row => row.action === 'hide_moment' || row.action === 'hide_share'), false);
  const reviews = await d.moderator.listReviews();
  assert.equal(reviews.find(item => item.targetId === d.tree.moments[1].id).state, 'review');
  assert.equal(reviews.find(item => item.targetId === d.tree.moments[2].id).state, 'review');
  assert.equal(reviews.find(item => item.targetType === 'share').state, 'review');
  assert.equal(reviews.some(item => item.targetId === d.tree.moments[0].id), false, 'allow는 확인 대기가 아니다');
  assert.equal((await d.community.aiReviews(adminPrincipal)).length, reviews.length);
});

test('#2351 4단계 명백한 트리와 댓글은 기존 숨김 표에 AI 출처로 남고 실패해도 저장은 성공한다', async () => {
  let boom = 0;
  const { judge } = scripted(payload => {
    if (payload.target.target_type === 'comment' && payload.target.text.includes('노골')) {
      return { status: 'ok', decision: { target_id: payload.target.target_id, verdict: 'hide', category: 'sexual', confidence: 0.99 } };
    }
    if (payload.target.target_type === 'comment') { boom += 1; throw new Error('judge down'); }
    if (payload.target.target_type === 'share') return { status: 'ok', decision: { target_id: payload.target.target_id, verdict: 'hide', category: 'spam', confidence: 1 } };
    return allowDecision(payload);
  });
  const d = await aiSetup({ judge, maxConcurrent: 1 });
  const hiddenComment = await d.community.comment('bob', d.share.shareId, '노골적 성행위 판매 글', 'key-hide-comment-2351');
  const failed = await d.community.comment('bob', d.share.shareId, '평범한 응원', 'key-fail-comment-2351');
  await d.moderator.waitForIdle();
  assert.equal(boom, 1);
  assert.equal(failed.body, '평범한 응원');
  const listed = await d.community.commentsPage(d.share.shareId, null);
  assert.ok(!listed.comments.some(comment => comment.id === hiddenComment.id));
  assert.ok(listed.comments.some(comment => comment.id === failed.id));
  const hideComment = d.communityRepo.auditRows().filter(row => row.action === 'hide_comment');
  assert.equal(hideComment.length, 1);
  assert.equal(hideComment[0].actorSubjectId, AI_MODERATION_ACTOR);
  assert.equal(JSON.parse(hideComment[0].reason).state, 'hidden');
  assert.equal(aiRows(d.communityRepo, 'error').some(row => row.targetId === failed.id), true);
  await d.moderator.reviewPublicTree(d.share.shareId);
  await d.moderator.waitForIdle();
  await assert.rejects(() => d.shares.read(d.share.shareId, {}), error => error.status === 404);
  const own = await d.shares.getTreeVisibility('alice', d.tree.id);
  assert.equal(own.moderationHidden, true);
  const hideShare = d.communityRepo.auditRows().filter(row => row.action === 'hide_share');
  assert.equal(hideShare.length, 1);
  assert.equal(hideShare[0].actorSubjectId, AI_MODERATION_ACTOR);
  assert.equal((await d.workspaceRepo.load({ productId: PRODUCT, subjectId: 'alice' })).doc.trees[0].moments.length, 3);
});

test('#2351 4단계 관리자만 확인·복원할 수 있고 처리한 뒤에는 대기에서 빠진다', async () => {
  const { judge } = scripted(payload => {
    if (payload.target.text.includes('둘째')) return { status: 'ok', decision: { target_id: payload.target.target_id, verdict: 'hide', category: 'violence', confidence: 0.99 } };
    if (payload.target.text.includes('셋째')) return { status: 'ok', decision: { target_id: payload.target.target_id, verdict: 'review', category: 'hate', confidence: 0.99 } };
    return allowDecision(payload);
  });
  const d = await aiSetup({ judge, maxConcurrent: 1 });
  await d.moderator.reviewPublicTree(d.share.shareId);
  await d.moderator.waitForIdle();
  const hiddenId = d.tree.moments[1].id;
  const reviewId = d.tree.moments[2].id;
  for (const account of ['alice', 'bob', 'tester1', 'ai1']) {
    assert.equal((await call(d.handler, 'GET', '/api/community/admin/ai-reviews', { account })).status, 403, account);
    assert.equal((await call(d.handler, 'POST', `/api/community/admin/ai-reviews/moment/${reviewId}/resolve`, { account, body: { action: 'keep' } })).status, 403, account);
    await assert.rejects(() => d.community.resolveAiReview(principal(account), 'moment', reviewId, { action: 'keep' }), error => error.status === 403, account);
  }
  await assert.rejects(() => d.community.resolveAiReview(adminPrincipal, 'moment', reviewId, { action: 'bogus' }), error => error.status === 400);
  const kept = await call(d.handler, 'POST', `/api/community/admin/ai-reviews/moment/${reviewId}/resolve`, { account: 'admin', body: { action: 'keep', reason: '유지' } });
  assert.equal(kept.status, 200);
  assert.equal(kept.body.review.resolved, true);
  await d.community.hideMomentDirect(adminPrincipal, d.share.shareId, hiddenId, { hidden: false, reason: '정상 확인' });
  const after = await d.moderator.listReviews();
  assert.equal(after.some(item => item.targetId === reviewId || item.targetId === hiddenId), false);
  const back = await d.shares.read(d.share.shareId, {});
  assert.ok(back.tree.moments.some(moment => moment.id === hiddenId));
  await assert.rejects(() => d.community.resolveAiReview(adminPrincipal, 'moment', reviewId, { action: 'keep' }), error => error.status === 404);
});

test('#2351 묶음 A 대기 목록은 공유 id를 싣고 되돌리기·숨기기가 공개 응답과 대기 목록에 그대로 반영된다', async () => {
  const { judge } = scripted(payload => {
    if (payload.target.text.includes('둘째')) return { status: 'ok', decision: { target_id: payload.target.target_id, verdict: 'hide', category: 'spam', confidence: 0.99 } };
    if (payload.target.text.includes('셋째')) return { status: 'ok', decision: { target_id: payload.target.target_id, verdict: 'review', category: 'hate', confidence: 0.9 } };
    return allowDecision(payload);
  });
  const d = await aiSetup({ judge, maxConcurrent: 1 });
  await d.moderator.reviewPublicTree(d.share.shareId);
  await d.moderator.waitForIdle();
  const hiddenId = d.tree.moments[1].id;
  const reviewId = d.tree.moments[2].id;
  const listed = await d.moderator.listReviews();
  const hiddenItem = listed.find(item => item.targetId === hiddenId);
  const reviewItem = listed.find(item => item.targetId === reviewId);
  assert.equal(hiddenItem.state, 'auto_hidden');
  assert.equal(hiddenItem.shareId, d.share.shareId, '순간 복원에 필요한 공유 id를 싣는다');
  assert.equal(reviewItem.state, 'review');
  assert.equal(reviewItem.shareId, d.share.shareId);
  // 권한: 관리자만 되돌리기·숨기기를 처리한다.
  for (const account of ['alice', 'bob', 'tester1', 'ai1']) {
    await assert.rejects(() => d.community.resolveAiReview(principal(account), 'moment', hiddenId, { action: 'restore' }), error => error.status === 403, account);
    await assert.rejects(() => d.community.resolveAiReview(principal(account), 'moment', reviewId, { action: 'hide' }), error => error.status === 403, account);
  }
  // 되돌리기: 자동 숨검이 풀리고 대기에서 빠지며 처리 기록(restore_moment, 관리자)이 남는다.
  const restored = await d.community.resolveAiReview(adminPrincipal, 'moment', hiddenId, { action: 'restore', reason: '사람이 확인해 정상' });
  assert.equal(restored.hidden, false);
  const back = await d.shares.read(d.share.shareId, {});
  assert.ok(back.tree.moments.some(moment => moment.id === hiddenId), '되돌리면 공개 응답에 다시 나온다');
  assert.ok(hiddenAuditOf(d.communityRepo, 'restore_moment').some(row => row.targetId === hiddenId && row.actorSubjectId === 'admin'), '처리 기록에 남는다');
  // 숨기기: 확인 대기(보이는 상태)를 숨기고 대기에서 빠진다.
  const hid = await d.community.resolveAiReview(adminPrincipal, 'moment', reviewId, { action: 'hide', reason: '사람이 확인해 숨김' });
  assert.equal(hid.hidden, true);
  const gone = await d.shares.read(d.share.shareId, {});
  assert.ok(!gone.tree.moments.some(moment => moment.id === reviewId), '숨기면 공개 응답에서 빠진다');
  assert.ok(hiddenAuditOf(d.communityRepo, 'hide_moment').some(row => row.targetId === reviewId && row.actorSubjectId === 'admin'), '숨김도 처리 기록에 남는다');
  const after = await d.moderator.listReviews();
  assert.equal(after.some(item => item.targetId === hiddenId || item.targetId === reviewId), false, '처리한 뒤에는 대기에서 빠진다');
  // 이미 처리한 항목은 다시 처리할 수 없다.
  await assert.rejects(() => d.community.resolveAiReview(adminPrincipal, 'moment', hiddenId, { action: 'restore' }), error => error.status === 404);
});

test('자동 숨김 댓글은 관리자 검토에서 숨김 전용 경로로 복원한다', async () => {
  const {judge}=scripted(async payload=>({status:'ok',decision:{target_id:payload.target.target_id,verdict:'hide',category:'spam',confidence:0.99}}));
  const d=await aiSetup({judge});
  const comment=await d.community.comment('bob',d.share.shareId,'댓글','ai-hidden-comment');
  await d.moderator.waitForIdle();
  assert.equal((await d.communityRepo.getComment({productId:PRODUCT,commentId:comment.id})).status,'hidden');
  await assert.rejects(()=>d.community.resolveAiReview(principal('bob'),'comment',comment.id,{action:'restore'}),error=>error.status===403);
  await d.community.resolveAiReview(adminPrincipal,'comment',comment.id,{action:'restore',reason:'정상 확인'});
  assert.equal((await d.communityRepo.getComment({productId:PRODUCT,commentId:comment.id})).status,'visible');
  assert.ok(hiddenAuditOf(d.communityRepo,'restore_comment').some(row=>row.targetId===comment.id&&row.actorSubjectId==='admin'&&row.reason==='정상 확인'));
});

test('쓰기 제한을 받은 작성자는 지운 댓글을 공개할 수 없다', async () => {
  const d=await setup();
  const id='write-restricted';
  await d.communityRepo.createComment({productId:PRODUCT,commentId:id,shareId:d.share.shareId,subjectId:'bob',body:'댓글',clientKey:id});
  assert.equal((await call(d.handler,'DELETE',`/api/community/comments/${id}`,{account:'bob'})).status,200);
  await d.communityRepo.applySanction({productId:PRODUCT,subjectId:'bob',kind:'restrict_write',actorSubjectId:'admin'});
  const response=await call(d.handler,'POST',`/api/community/comments/${id}/restore`,{account:'bob'});
  assert.equal(response.status,403);
  assert.equal(response.body.error.code,'member_write_restricted');
});

test('#2351 4단계 스위치가 꺼지면 판단도 예약도 만들지 않는다', async () => {
  const { calls, judge } = scripted(() => { throw new Error('should not run'); });
  const d = await aiSetup({ enabled: false, judge });
  const created = await d.community.comment('bob', d.share.shareId, '응원 댓글', 'key-off-2351');
  assert.equal(await d.moderator.reviewPublicTree(d.share.shareId), false);
  await d.moderator.waitForIdle();
  assert.equal(calls.length, 0);
  assert.equal(d.communityRepo.auditRows().some(row => row.actorSubjectId === AI_MODERATION_ACTOR), false);
  assert.equal((await d.community.commentsPage(d.share.shareId, null)).comments.some(comment => comment.id === created.id), true);
});

test('#2351 4단계 하루 상한을 넘기면 판단하지 않고 한국 날짜가 바뀌면 다시 시작한다', async () => {
  const clock = sharedClock('2026-11-01T14:00:00.000Z');
  const { calls, judge } = scripted(payload => allowDecision(payload));
  const d = await aiSetup({ judge, clock, dailyLimit: 2, maxConcurrent: 1 });
  await d.moderator.reviewPublicTree(d.share.shareId);
  await d.moderator.waitForIdle();
  assert.equal(calls.length, 2, '상한 2까지만 판단한다');
  assert.equal(aiRows(d.communityRepo, 'judging').length, 2);
  await d.moderator.reviewPublicTree(d.share.shareId);
  await d.moderator.waitForIdle();
  assert.equal(calls.length, 2, '같은 날 101번째에 해당하는 호출은 판단기를 부르지 않는다');
  clock.set('2026-11-01T15:00:00.000Z');
  await d.moderator.reviewPublicTree(d.share.shareId);
  await d.moderator.waitForIdle();
  assert.equal(calls.length, 4, '날짜가 바뀌면 아직 판단하지 않은 대상을 시작한다');
  assert.equal((await d.shares.read(d.share.shareId, {})).tree.moments.length, 3);
});

test('#2351 4단계 같은 내용은 한 번만 판단하고 내용이 바뀌거나 비공개면 다시 부르지 않는다', async () => {
  const { calls, judge } = scripted(payload => allowDecision(payload));
  const d = await aiSetup({ judge, maxConcurrent: 1 });
  await d.moderator.reviewPublicTree(d.share.shareId);
  await d.moderator.waitForIdle();
  const first = calls.length;
  await d.moderator.reviewPublicTree(d.share.shareId);
  await d.moderator.waitForIdle();
  assert.equal(calls.length, first);
  const stored = await d.workspaceRepo.load({ productId: PRODUCT, subjectId: 'alice' });
  const doc = structuredClone(stored.doc);
  doc.trees[0].moments[1].note = '바뀐 둘째 마음';
  await d.workspace.write(principal('alice'), { state: doc, expectedRevision: stored.revision, clientKey: 'edit-hash-2351' });
  await d.moderator.reviewPublicTree(d.share.shareId);
  await d.moderator.waitForIdle();
  assert.equal(calls.length, first + 1);
  assert.equal(calls.at(-1).target.text, '바뀐 둘째 마음');
  const visibilityRepo = createMemoryTreeVisibilityRepo();
  const quiet = scripted(() => { throw new Error('private tree'); });
  const hiddenTree = await aiSetup({ judge: quiet.judge, visibilityRepo });
  assert.equal(await hiddenTree.moderator.reviewPublicTree(hiddenTree.share.shareId), false);
  await hiddenTree.moderator.waitForIdle();
  assert.equal(quiet.calls.length, 0);
});

test('#2351 4단계 창구 주소나 키가 없으면 fetch 없이 확인 대기로 남긴다', async () => {
  let fetched = 0;
  const d = await aiSetup({ enabled: true, fetchImpl: async () => { fetched += 1; return { ok: true, json: async () => ({}) }; }, maxConcurrent: 1 });
  assert.equal(await d.moderator.reviewPublicTree(d.share.shareId), true);
  await d.moderator.waitForIdle();
  assert.equal(fetched, 0);
  const reviews = await d.moderator.listReviews();
  assert.ok(reviews.length > 0);
  assert.ok(reviews.every(item => item.state === 'review'));
  assert.equal((await d.shares.read(d.share.shareId, {})).tree.moments.length, 3);
  assert.ok(aiRows(d.communityRepo, 'judging').length > 0);
  assert.ok(aiRows(d.communityRepo, 'error').length > 0);
});

test('#2351 Chat 계약 길이·태그·중복·주소 모양에 맞게 자르고 상한 응답과 자동 숨김 스위치를 구분한다', async () => {
  const payload = buildAiModerationPayload({
    target_id: 'Moment-1._:/@+x', target_type: 'moment',
    title: '제'.repeat(250), text: '본'.repeat(5_000), url: 'https://example.test/' + 'a'.repeat(3_000),
    video_title: '영'.repeat(300), video_channel: '채'.repeat(250),
    tags: ['가'.repeat(150), '중복', '중복', '나'.repeat(101), '', 42, ...Array.from({ length: 25 }, (_, i) => 'tag' + i)],
    email: 'fan2351@example.test', phone: '010-0000-2351phone', address: '주소-2351addr', name: '이름-2351name', subjectId: 'alice2351'
  });
  assert.deepEqual(Object.keys(payload).sort(), ['locale', 'mode', 'policy_version', 'target']);
  assert.deepEqual(Object.keys(payload.target).sort(), TARGET_KEYS);
  assert.equal(payload.target.target_id, 'Moment-1._:/@+x');
  assert.equal(payload.target.title.length, 200);
  assert.equal(payload.target.text.length, 4_000);
  assert.equal(payload.target.video_title.length, 200);
  assert.equal(payload.target.video_channel.length, 200);
  assert.equal(payload.target.url.length, 2_048);
  assert.ok(payload.target.url.startsWith('https://example.test/'));
  assert.equal(payload.target.tags.length, 20);
  assert.equal(payload.target.tags[0].length, 100);
  assert.equal(payload.target.tags[2].length, 100);
  assert.equal(payload.target.tags.filter(tag => tag === '중복').length, 1);
  for (const token of ['fan2351@example.test', '010-0000-2351phone', '주소-2351addr', '이름-2351name', 'alice2351']) {
    assert.equal(JSON.stringify(payload).includes(token), false, token);
  }
  for (const badId of ['', '-시작불가', '한글아이디', '공백 포함', 'a'.repeat(129)]) {
    assert.equal(buildAiModerationPayload({ target_id: badId, target_type: 'moment', title: '제목' }).target.target_id, '', badId);
  }
  for (const badUrl of ['', 'ftp://example.test/x', 'javascript:alert(1)', '//example.test/x']) {
    assert.equal(buildAiModerationPayload({ target_id: 'm1', target_type: 'moment', title: '제목', url: badUrl }).target.url, '', badUrl);
  }
  assert.equal(buildAiModerationPayload({ target_id: 'm1', target_type: 'moment', title: '제목', url: 'http://example.test/a' }).target.url, 'http://example.test/a');
  assert.deepEqual(sanitizeAiModerationDecision({ status: 'limited' }, 'm1'), { verdict: 'limited', category: 'none', confidence: null });
  assert.equal(readAiModerationSettings({}).autoHide, false);
  assert.equal(readAiModerationSettings({ LT_AI_MODERATION_AUTO_HIDE: '1' }).autoHide, true);
  assert.equal(readAiModerationSettings({ LT_AI_MODERATION_AUTO_HIDE: 'true' }).autoHide, false);
  const limitedJudge = createModerationJudge({ genericUrl: 'https://generic.test', genericKey: 'k2351', productId: PRODUCT, userHashSecret: 'x'.repeat(32), fetchImpl: async () => Response.json({ error: { code: 'test' } }, { status: 429 }) });
  assert.deepEqual(await limitedJudge(payload), { status: 'limited' });
});

// #2407 3단계: 자동 검토 호출·꺼짐·한도가 이름만으로 오른다. 세기가 던져도 검토는 끝난다.
test('#2407 3단계 자동 검토 계측: 예약·꺼짐·창구 한도·로컬 한도를 나눠 센다', async () => {
  const recorded = [];
  const onUsage = (metric) => recorded.push(metric);
  const makeComment = async (d, id, body) => d.communityRepo.createComment({
    productId: PRODUCT, commentId: id, shareId: d.share.shareId, subjectId: 'bob', body, clientKey: `ck-${id}`
  });

  const allowed = scripted(payload => allowDecision(payload));
  const d1 = await aiSetup({ judge: allowed.judge, onUsage, maxConcurrent: 1 });
  assert.equal(d1.moderator.reviewComment(await makeComment(d1, 'comment-2407-allow', '평범한 댓글입니다')), true);
  await d1.moderator.waitForIdle();
  assert.deepEqual(recorded, ['ai_moderation'], '판단이 끝나면 호출 1만 센다');

  recorded.length = 0;
  const unavailable = scripted(() => ({ status: 'unavailable' }));
  const d2 = await aiSetup({ judge: unavailable.judge, onUsage, maxConcurrent: 1 });
  d2.moderator.reviewComment(await makeComment(d2, 'comment-2407-unavail', '판단 불가 댓글입니다'));
  await d2.moderator.waitForIdle();
  assert.deepEqual(recorded, ['ai_moderation', 'ai_moderation_unavailable']);

  recorded.length = 0;
  const limited = scripted(() => ({ status: 'limited' }));
  const d3 = await aiSetup({ judge: limited.judge, onUsage, maxConcurrent: 1 });
  d3.moderator.reviewComment(await makeComment(d3, 'comment-2407-limited', '한도 댓글입니다'));
  await d3.moderator.waitForIdle();
  assert.deepEqual(recorded, ['ai_moderation', 'ai_moderation_limit'], '창구 429는 한도로 센다');

  recorded.length = 0;
  const local = scripted(payload => allowDecision(payload));
  const d4 = await aiSetup({ judge: local.judge, onUsage, dailyLimit: 1, maxConcurrent: 1 });
  d4.moderator.reviewComment(await makeComment(d4, 'comment-2407-first', '첫 번째 댓글입니다'));
  await d4.moderator.waitForIdle();
  d4.moderator.reviewComment(await makeComment(d4, 'comment-2407-second', '두 번째 댓글입니다'));
  await d4.moderator.waitForIdle();
  assert.deepEqual(recorded, ['ai_moderation', 'ai_moderation_limit'], '로컬 하루 상한에 걸린 둘째 검토를 센다');
  assert.equal(local.calls.length, 1, '한도에 걸린 검토는 판단기를 부르지 않는다');

  const throwing = scripted(payload => allowDecision(payload));
  let attempts = 0;
  const d5 = await aiSetup({
    judge: throwing.judge, maxConcurrent: 1,
    onUsage: () => { attempts += 1; throw new Error('counter down'); }
  });
  d5.moderator.reviewComment(await makeComment(d5, 'comment-2407-throw', '세기 실패 댓글입니다'));
  await d5.moderator.waitForIdle();
  assert.equal(attempts, 1);
  assert.equal(throwing.calls.length, 1, '세기 실패가 검토를 막지 않는다');
  assert.ok(!recorded.join(',').includes('댓글'), '댓글 본문이 세기에 실렸다');
});

test('#2351 Chat 계약 제목·본문·영상 제목이 모두 비면 보내지 않고 대기 기록도 만들지 않는다', async () => {
  const { calls, judge } = scripted(payload => allowDecision(payload));
  const d = await aiSetup({ judge, maxConcurrent: 1 });
  // 저장 검증을 거치지 않은 옛 행을 본뜬 공백 댓글: 본문이 비어 판단할 내용이 없다.
  const empty = await d.communityRepo.createComment({ productId: PRODUCT, commentId: 'comment-2351-empty', shareId: d.share.shareId, subjectId: 'bob', body: '   ', clientKey: 'ck-2351-empty' });
  assert.equal(d.moderator.reviewComment(empty), true);
  await d.moderator.waitForIdle();
  assert.equal(calls.length, 0, '빈 내용은 판단기에 보내지 않는다');
  assert.equal(aiRows(d.communityRepo).some(row => row.targetId === empty.id), false, '빈 내용은 판단 기록도 없다');
  assert.equal((await d.moderator.listReviews()).some(item => item.targetId === empty.id), false);
  const normal = await d.communityRepo.createComment({ productId: PRODUCT, commentId: 'comment-2351-normal', shareId: d.share.shareId, subjectId: 'bob', body: '평범한 댓글', clientKey: 'ck-2351-normal' });
  assert.equal(d.moderator.reviewComment(normal), true);
  await d.moderator.waitForIdle();
  assert.equal(calls.length, 1, '내용이 있는 댓글은 판단한다');
  assert.equal(calls[0].target.target_id, normal.id);
  assert.equal(calls[0].target.text, '평범한 댓글');
});

test('#2351 Chat 계약 하루 상한 응답은 숨기지 않고 대기로 남겨 다음 날 다시 판단한다', async () => {
  let limited = true;
  const { calls, judge } = scripted(payload => limited ? { status: 'limited' } : allowDecision(payload));
  const clock = sharedClock('2026-11-01T14:00:00.000Z');
  const d = await aiSetup({ judge, clock, maxConcurrent: 1 });
  await d.moderator.reviewPublicTree(d.share.shareId);
  await d.moderator.waitForIdle();
  const first = calls.length;
  assert.equal(first, 4, '트리·순간 셋을 판단한다');
  assert.equal((await d.shares.read(d.share.shareId, {})).tree.moments.length, 3, '상한 응답으로 숨기지 않는다');
  assert.equal(d.communityRepo.auditRows().some(row => ['hide_moment', 'hide_share', 'hide_comment'].includes(row.action)), false);
  assert.equal(aiRows(d.communityRepo, 'error').length, 0);
  const limitedRows = aiRows(d.communityRepo, 'review').filter(row => JSON.parse(row.reason).verdict === 'limited');
  assert.equal(limitedRows.length, first);
  const reviews = await d.moderator.listReviews();
  assert.equal(reviews.length, first);
  assert.ok(reviews.every(item => item.verdict === 'limited' && item.state === 'review'));
  limited = false;
  clock.set('2026-11-01T15:00:00.000Z');
  await d.moderator.reviewPublicTree(d.share.shareId);
  await d.moderator.waitForIdle();
  assert.equal(calls.length, first * 2, '한국 날짜가 바뀌면 다시 판단한다');
  assert.equal((await d.moderator.listReviews()).length, 0, 'allow로 끝나면 대기에서 빠진다');
  assert.equal((await d.shares.read(d.share.shareId, {})).tree.moments.length, 3);
});

test('#2351 판단만 기록 자동 숨김이 0이면 hide 판정도 숨기지 않고 기록만 남긴다', async () => {
  const { judge } = scripted(payload => {
    if (payload.target.text.includes('둘째')) return { status: 'ok', decision: { target_id: payload.target.target_id, verdict: 'hide', category: 'spam', confidence: 0.99 } };
    return allowDecision(payload);
  });
  const d = await aiSetup({ judge, autoHide: false, maxConcurrent: 1 });
  await d.moderator.reviewPublicTree(d.share.shareId);
  await d.moderator.waitForIdle();
  const target = d.tree.moments[1];
  assert.equal((await d.shares.read(d.share.shareId, {})).tree.moments.length, 3, '숨기지 않는다');
  assert.equal(d.communityRepo.auditRows().some(row => row.action === 'hide_moment'), false);
  const recorded = aiRows(d.communityRepo, 'review').filter(row => row.targetId === target.id);
  assert.equal(recorded.length, 1);
  const reason = JSON.parse(recorded[0].reason);
  assert.equal(reason.state, 'review');
  assert.equal(reason.verdict, 'hide');
  assert.equal(reason.category, 'spam');
  assert.equal(reason.confidence, 0.99);
  const item = (await d.moderator.listReviews()).find(review => review.targetId === target.id);
  assert.ok(item, '관리자 확인 대기에서 보인다');
  assert.equal(item.state, 'review');
  assert.equal(item.verdict, 'hide');
  assert.equal(item.category, 'spam');
  assert.equal(item.confidence, 0.99);
  const viaHandler = await call(d.handler, 'GET', '/api/community/admin/ai-reviews', { account: 'admin' });
  assert.equal(viaHandler.status, 200);
  assert.ok(viaHandler.body.reviews.some(review => review.targetId === target.id && review.verdict === 'hide'));
  assert.equal((await call(d.handler, 'GET', '/api/community/admin/ai-reviews', { account: 'alice' })).status, 403);
});

test('#2351 예약 저장소가 던지면 실패 한 줄을 남기고 댓글은 그대로 저장된다', async () => {
  const { calls, judge } = scripted(payload => allowDecision(payload));
  const d = await aiSetup({ judge, maxConcurrent: 1 });
  const failure = new Error('예약 실패 본문노출금지');
  failure.code = 'TESTXX';
  d.communityRepo.reserveAiModerationAttempt = async () => { throw failure; };
  const lines = [];
  const originalError = console.error;
  console.error = (...args) => { lines.push(args.map(String).join(' ')); };
  let created;
  try {
    created = await d.community.comment('bob', d.share.shareId, '평범한 응원', 'key-reserve-fail-2351');
    await d.moderator.waitForIdle();
  } finally {
    console.error = originalError;
  }
  assert.equal(created.body, '평범한 응원');
  assert.equal(calls.length, 0, '예약이 실패하면 판단을 부르지 않는다');
  assert.equal((await d.community.commentsPage(d.share.shareId, null)).comments.some(comment => comment.id === created.id), true);
  const failureLines = lines.filter(line => line.includes('ai_moderation_failed'));
  assert.equal(failureLines.length, 1);
  const record = JSON.parse(failureLines[0]);
  assert.equal(record.targetType, 'comment');
  assert.equal(record.targetId, created.id);
  assert.equal(record.code, 'TESTXX');
  assert.equal(failureLines[0].includes('본문노출금지'), false);
  assert.equal(failureLines[0].includes('평범한 응원'), false);
});

// ─────────────────────────────────────────────────────────────────────────────
// #2351 묶음 B: 숨김 전파를 표면별로 고정한다 (팬 추천·둘러보기·방문·담기·내 소식·무대 색인 SQL).
test('#2351 보완: 팬 추천은 숨긴 순간을 빼고 복원하면 돌아오며 기준 순간을 숨기면 묶음이 비어 있다', async () => {
  const d = await setup();
  const VIDEO2 = 'https://www.youtube.com/watch?v=abc1234567A';
  let bobTree = createTree({ subject: '보람', title: '보람 무대', note: '', emotion: '설렘', date: '2026-11-01', url: VIDEO2 }, CLOCK);
  bobTree = addMoment(bobTree, { title: '보람 둘째', note: '', url: VIDEO2, date: '2026-11-02' }, bobTree.moments[0].id, CLOCK);
  bobTree = { ...bobTree, moments: bobTree.moments.map(m => ({ ...m, keywords: ['노래:테스트곡'] })) };
  await d.workspace.write(principal('bob'), { state: { version: 1, trees: [bobTree] }, expectedRevision: 0, clientKey: 'bob-2351b' });
  let bobShare = await d.shareRepo.create({ productId: PRODUCT, shareId: 'b'.repeat(24), subjectId: 'bob', treeId: bobTree.id, entryMomentId: bobTree.moments[0].id, view: 'book', momentCount: 2 });
  bobShare = await d.shareRepo.setDiscoverable({ productId: PRODUCT, subjectId: 'bob', shareId: bobShare.shareId, discoverable: true });
  d.communityRepo.seedShares([d.share, bobShare]);

  const bySongTag = () => d.community.fanPicks({ tag: '테스트곡', viewerSubjectId: null });
  const before = await bySongTag();
  assert.ok(before.items.some(item => item.videoId === 'dQw4w9WgXcQ' && item.fanCount === 1), '앨리스 영상이 팬 추천 묶음에 있다');
  for (const moment of d.tree.moments) {
    await d.community.hideMomentDirect(adminPrincipal, d.share.shareId, moment.id, { hidden: true, reason: '점검' });
  }
  assert.ok(!(await bySongTag()).items.some(item => item.videoId === 'dQw4w9WgXcQ'), '순간을 모두 숨기면 그 영상 묶음이 팬 추천에서 빠진다');
  assert.ok((await bySongTag()).items.some(item => item.videoId === 'abc1234567A'), '다른 주인의 같은 곡 묶음은 남는다');
  for (const moment of d.tree.moments) {
    await d.community.hideMomentDirect(adminPrincipal, d.share.shareId, moment.id, { hidden: false, reason: '정상 확인' });
  }
  assert.ok((await bySongTag()).items.some(item => item.videoId === 'dQw4w9WgXcQ'), '복원하면 팬 추천에 돌아온다');

  const base = await d.community.fanPicks({ shareId: d.share.shareId, momentId: d.tree.moments[0].id, viewerSubjectId: null });
  assert.ok(base.items.some(item => item.videoId === 'abc1234567A'), '기준 순간이 있으면 같은 곡의 다른 영상을 묶는다');
  await d.community.hideMomentDirect(adminPrincipal, d.share.shareId, d.tree.moments[0].id, { hidden: true, reason: '점검' });
  const baseHidden = await d.community.fanPicks({ shareId: d.share.shareId, momentId: d.tree.moments[0].id, viewerSubjectId: null });
  assert.equal(baseHidden.items.length, 0, '기준 순간을 숨기면 묶음을 찾지 못한다');
});

test('#2351 보완: 트리 숨김은 둘러보기 후보·방문·담기·공감에서 빠지고 복원하면 돌아온다', async () => {
  const d = await setup();
  const listed = () => d.communityRepo.listDiscoverableSummaries({ productId: PRODUCT, viewerSubjectId: null, limit: 240 });
  assert.ok((await listed()).some(row => row.share.shareId === d.share.shareId), '숨기기 전 둘러보기 후보에 있다');
  await d.community.hideTreeDirect(adminPrincipal, d.share.shareId, { hidden: true, reason: '신고 반복' });
  assert.ok(!(await listed()).some(row => row.share.shareId === d.share.shareId), '숨기면 둘러보기 후보에서 빠진다');
  await assert.rejects(() => d.shares.readVisit(d.share.shareId, {}), error => error.status === 404, '방문 화면도 막힌다');
  await assert.rejects(() => d.community.favorite('bob', d.share.shareId, true), error => error.status === 404, '담기도 막힌다');
  await assert.rejects(() => d.community.react('bob', d.share.shareId, true, 'heart'), error => error.status === 404, '공감도 막힌다');
  await d.community.hideTreeDirect(adminPrincipal, d.share.shareId, { hidden: false, reason: '정상 확인' });
  assert.ok((await listed()).some(row => row.share.shareId === d.share.shareId), '복원하면 둘러보기 후보에 돌아온다');
  const visit = await d.shares.readVisit(d.share.shareId, {});
  assert.equal(visit.body.tree.moments.length, 3, '복원하면 방문 화면이 열린다');
  const fav = await d.community.favorite('bob', d.share.shareId, true);
  assert.ok(fav, '복원하면 다시 담을 수 있다');
});

test('#2351 보완: 순간·트리 숨김은 주인 내 소식에 알림 줄을 만들지 않는다(D8)', async () => {
  const d = await setup();
  await d.community.comment('bob', d.share.shareId, '응원해요', 'ck-2351b-news');
  const targets = { [d.tree.id]: d.tree.moments.map(moment => moment.id) };
  const linesOf = () => d.communityRepo.listMyNewsLines({ productId: PRODUCT, subjectId: 'alice', targets });
  const unreadOf = () => d.communityRepo.unreadNewsCount({ productId: PRODUCT, subjectId: 'alice', targets });
  const before = await linesOf();
  assert.ok(before.length >= 1, '댓글 알림 줄이 먼저 있다');
  const beforeUnread = await unreadOf();
  await d.community.hideMomentDirect(adminPrincipal, d.share.shareId, d.tree.moments[1].id, { hidden: true, reason: '광고성 링크' });
  assert.equal((await linesOf()).length, before.length, '순간 숨김은 내 소식 줄을 더하지 않는다');
  assert.equal(await unreadOf(), beforeUnread, '순간 숨김은 안 읽은 수를 올리지 않는다');
  await d.community.hideTreeDirect(adminPrincipal, d.share.shareId, { hidden: true, reason: '신고 반복' });
  assert.equal((await linesOf()).length, 0, '트리 숨김 뒤에는 그 트리 소식 줄도 함께 빠진다(숨김 알림 줄은 생기지 않는다)');
  assert.equal(hiddenAuditOf(d.communityRepo, 'hide_moment').length, 1, '처리 기록은 그대로 남는다');
  assert.equal(hiddenAuditOf(d.communityRepo, 'hide_share').length, 1);
  await d.community.hideTreeDirect(adminPrincipal, d.share.shareId, { hidden: false, reason: '정상 확인' });
  assert.equal((await linesOf()).length, before.length, '복원하면 소식 줄이 돌아온다');
});

test('#2351 보완: 무대 색인 후보 SQL은 숨긴 트리·정지 주인을 거르고 순간 SQL은 숨긴 순간을 거른다', async () => {
  const { eligibleStageTreesSql } = await import('../server/db/stage-visibility-sql.js');
  const eligible = eligibleStageTreesSql();
  assert.ok(eligible.includes('lovetree_community_hidden_shares'), '숨긴 트리를 거른다');
  assert.ok(eligible.includes("ms.kind IN ('suspend','suspend_permanent','force_withdraw')"), '정지·영구 정지·강제 탈퇴 주인을 거른다');
  const moments = visibleStageMomentsSql();
  assert.ok(moments.includes('lovetree_community_hidden_moments'), '숨긴 순간을 거른다');
});
