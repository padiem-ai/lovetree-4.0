import test from 'node:test';
import assert from 'node:assert/strict';
import { createTree, addMoment } from '../src/domain.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryShareRepo } from '../server/testing/memory-share-repo.js';
import { createMemoryCommunityRepo } from '../server/testing/memory-community-repo.js';
import { createCommunityService, createCommunityHandler } from '../server/community-service.js';
import { createShareService } from '../server/share-service.js';
import { ApiError } from '../server/errors.js';

const PRODUCT = 'lovetree-test';
const principal = subjectId => ({ productId: PRODUCT, subjectId });
const CLOCK = '2026-11-01T00:00:00.000Z';
const VIDEO = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

function sampleTree() {
  let tree = createTree({ subject: '윤슬', title: '첫 무대', note: '첫 마음', emotion: '설렘', date: '2026-11-01', url: VIDEO }, CLOCK);
  const root = tree.moments[0].id;
  tree = addMoment(tree, { title: '둘째 무대', note: '둘째 마음', url: VIDEO, date: '2026-11-02', vertical: true }, root, CLOCK);
  return { ...tree, moments: tree.moments.map(m => ({ ...m, keywords: ['노래:테스트곡'] })) };
}

async function setup(extra = {}) {
  const workspaceRepo = createMemoryWorkspaceRepo();
  const workspace = createWorkspaceService({ repo: workspaceRepo, productId: PRODUCT });
  const tree = sampleTree();
  await workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-2351b' });
  const shareRepo = createMemoryShareRepo();
  let share = await shareRepo.create({ productId: PRODUCT, shareId: 's'.repeat(24), subjectId: 'alice', treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', momentCount: 2 });
  share = await shareRepo.setDiscoverable({ productId: PRODUCT, subjectId: 'alice', shareId: share.shareId, discoverable: true });
  const communityRepo = createMemoryCommunityRepo({ now: () => CLOCK });
  communityRepo.seedShares([share]);
  const admin = { roleFor: async ({ subjectId }) => subjectId === 'admin' ? 'admin' : (subjectId === 'tester1' ? 'tester' : (subjectId === 'ai1' ? 'ai_customer' : null)) };
  let n = 0;
  const community = createCommunityService({ communityRepo, shareRepo, workspaceRepo, productId: PRODUCT, admin, makeId: () => 'r' + String(++n).padStart(23, '0'), now: () => Date.UTC(2026, 10, 1) });
  const shares = createShareService({ shareRepo, workspaceRepo, communityRepo, productId: PRODUCT, admin });
  const authenticate = async request => {
    const subjectId = request.headers?.account;
    if (!subjectId) throw new ApiError(401, 'unauthenticated', 'login');
    return principal(subjectId);
  };
  const handler = createCommunityHandler({ authenticate, service: community, productId: PRODUCT });
  return { tree, workspaceRepo, workspace, shareRepo, share, communityRepo, community, shares, handler };
}

const call = (handle, method, path, { body, account, key = true } = {}) => handle({
  method, path, query: new URLSearchParams(),
  headers: { ...(account ? { account } : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...(key ? { 'idempotency-key': 'key-2351b-0001' } : {}) },
  body: body ? JSON.stringify(body) : ''
});

const adminPrincipal = principal('admin');

test('#2351b 순간 신고는 로그인한 누구나 만들고 같은 사람 중복은 한 번으로 센다', async () => {
  const d = await setup();
  const target = d.tree.moments[1];
  const first = await d.community.reportMoment('bob', d.share.shareId, target.id, '광고성 링크예요', 'key-a-2351b');
  assert.equal(first.status, 'open');
  // 같은 사람·같은 키는 같은 신고로 돌아온다.
  const again = await d.community.reportMoment('bob', d.share.shareId, target.id, '광고성 링크예요', 'key-a-2351b');
  assert.equal(again.id, first.id);
  // 다른 사람이 같은 순간을 신고하면 다른 신고가 생긴다.
  const other = await d.community.reportMoment('carol', d.share.shareId, target.id, '같은 이유예요', 'key-b-2351b');
  assert.notEqual(other.id, first.id);
  const reports = await d.community.reports(adminPrincipal);
  assert.equal(reports.length, 2);
  assert.ok(reports.every(r => r.momentId === target.id && r.targetKind === 'moment'));
  // 내 순간은 신고할 수 없다.
  await assert.rejects(() => d.community.reportMoment('alice', d.share.shareId, target.id, '내 순간', 'key-c-2351b'),
    error => error.status === 400 && error.code === 'cannot_report_own_moment');
});

test('#2351b 이유 길이 제한은 기존과 같고 빈 이유는 받지 않는다', async () => {
  const d = await setup();
  const target = d.tree.moments[0].id;
  await assert.rejects(() => d.community.reportMoment('bob', d.share.shareId, target, '가'.repeat(501), 'key-long'),
    error => error.status === 400 && error.code === 'report_reason_required');
  await assert.rejects(() => d.community.reportMoment('bob', d.share.shareId, target, '   ', 'key-empty'),
    error => error.status === 400 && error.code === 'report_reason_required');
  const ok = await d.community.reportMoment('bob', d.share.shareId, target, '가'.repeat(500), 'key-exact');
  assert.equal(ok.status, 'open');
});

test('#2351b 운영센터 목록에 순간 신고가 나오고 카드 처리로 숨기면 공개 응답에서 빠지고 보이면 다시 나온다', async () => {
  const d = await setup();
  const target = d.tree.moments[1];
  const made = await d.community.reportMoment('bob', d.share.shareId, target.id, '이상한 영상', 'key-d-2351b');
  const reports = await d.community.reports(adminPrincipal);
  const listed = reports.find(r => r.id === made.id);
  assert.equal(listed.targetKind, 'moment');
  assert.equal(listed.momentId, target.id);
  assert.equal(listed.hidden, false);

  const done = await d.community.moderate(adminPrincipal, made.id, { status: 'resolved', visibility: 'hidden', reason: '광고 확인' });
  assert.equal(done.hidden, true);
  assert.equal(done.status, 'resolved');
  const audits = d.communityRepo.auditRows().filter(r => r.action === 'hide_moment');
  assert.equal(audits.length, 1);
  assert.equal(audits[0].reason, '광고 확인');
  assert.equal(audits[0].actorSubjectId, 'admin');

  const pub = await d.shares.read(d.share.shareId, {});
  assert.equal(pub.tree.moments.length, 1);
  assert.ok(!pub.tree.moments.some(m => m.id === target.id));

  // 직접 API로 되돌리면 다시 보인다.
  await d.community.hideMomentDirect(adminPrincipal, d.share.shareId, target.id, { hidden: false, reason: '정상 확인' });
  const back = await d.shares.read(d.share.shareId, {});
  assert.equal(back.tree.moments.length, 2);
});

test('#2351b 순간 신고 처리도 기각이 되고 트리는 숨기지 않는다', async () => {
  const d = await setup();
  const target = d.tree.moments[1];
  const made = await d.community.reportMoment('bob', d.share.shareId, target.id, '오해예요', 'key-e-2351b');
  const done = await d.community.moderate(adminPrincipal, made.id, { status: 'dismissed', visibility: 'visible', reason: '문제 없음' });
  assert.equal(done.status, 'dismissed');
  assert.equal(done.hidden, false);
  const pub = await d.shares.read(d.share.shareId, {});
  assert.equal(pub.tree.moments.length, 2);
});

test('#2351b 권한 — 신고는 로그인한 누구나, 숨기기는 관리자만(주인·일반·AI 테스터 403)', async () => {
  const d = await setup();
  const target = d.tree.moments[1].id;
  for (const account of ['bob', 'tester1', 'ai1']) {
    const created = await d.community.reportMoment(account, d.share.shareId, target, '신고예요', 'key-' + account);
    assert.equal(created.status, 'open', account);
  }
  const made = (await d.community.reports(adminPrincipal))[0];
  for (const account of ['alice', 'bob', 'tester1', 'ai1']) {
    await assert.rejects(() => d.community.moderate(principal(account), made.id, { status: 'resolved', visibility: 'hidden', reason: '' }),
      error => error.status === 403 && error.code === 'admin_forbidden', account);
    await assert.rejects(() => d.community.hideMomentDirect(principal(account), d.share.shareId, target, { hidden: true, reason: '' }),
      error => error.status === 403, account);
  }
  // 핸들러: 로그인 없이는 401, 로그인하면 신고가 된다.
  const anon = await call(d.handler, 'POST', `/api/community/shares/${d.share.shareId}/moments/${target}/report`, { body: { reason: '익명 신고' }, key: true });
  assert.equal(anon.status, 401);
  const logged = await call(d.handler, 'POST', `/api/community/shares/${d.share.shareId}/moments/${target}/report`, { account: 'bob', body: { reason: '핸들러 신고' } });
  assert.equal(logged.status, 201);
  assert.equal(logged.body.report.status, 'open');
});

test('#2351b 순간 댓글 신고와 트리 신고는 종전대로 동작한다(대상 종류 구분)', async () => {
  const d = await setup();
  const momentId = d.tree.moments[0].id;
  const treeReport = await d.community.report('bob', d.share.shareId, '트리 신고 이유', 'key-tree-2351b');
  assert.equal(treeReport.status, 'open');
  const comment = await d.communityRepo.createComment({ productId: PRODUCT, commentId: 'comment-2351b', shareId: d.share.shareId, momentId, subjectId: 'carol', body: '댓글', clientKey: 'ck-2351b', targetKind: 'moment' });
  // 순간 댓글 신고는 순간 서비스 경로가 맡는다 — 여기서는 저장소 행 모양만 본다.
  const row = await d.communityRepo.createReport({ productId: PRODUCT, reportId: 'rep-comment-2351b', shareId: d.share.shareId, subjectId: 'bob', reason: '댓글 신고', clientKey: 'key-comment-2351b', commentId: comment.id });
  assert.equal(row.targetKind, 'comment');
  const reports = await d.community.reports(adminPrincipal);
  const kinds = Object.fromEntries(reports.map(r => [r.id, r.targetKind]));
  assert.equal(kinds[treeReport.id] || reports.find(r => r.shareId === d.share.shareId && !r.commentId && !r.momentId)?.targetKind, 'share');
  assert.equal(reports.find(r => r.id === row.id).targetKind, 'comment');
});
