import test from 'node:test';
import assert from 'node:assert/strict';
import { createTree, addMoment } from '../src/domain.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryShareRepo } from '../server/testing/memory-share-repo.js';
import { createMemoryCommunityRepo } from '../server/testing/memory-community-repo.js';
import { createMemoryAccountRepo } from '../server/testing/memory-account-repo.js';
import { createCommunityService } from '../server/community-service.js';
import { createMomentCommunityService } from '../server/moment-community-service.js';
import { createShareService } from '../server/share-service.js';
import { createMyNewsService } from '../server/my-news-service.js';
import { createAccountService, subjectHash } from '../server/account-service.js';
import { createAccountEmailStore } from '../server/account-email-store.js';
import { createDeletedAccountGuard } from '../server/account-guard.js';
import { assertCanWrite, currentSanctionOf } from '../server/member-sanctions.js';
import { ApiError } from '../server/errors.js';

// #2351 3단계: 회원 제재 — 단계별 쓰기 제한·공개 거름·강제 탈퇴·알림·권한.
const PRODUCT = 'lovetree-test';
const principal = subjectId => ({ productId: PRODUCT, subjectId });
const CLOCK0 = Date.UTC(2026, 10, 1);
const VIDEO = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

let clockMs = CLOCK0;
const now = () => clockMs;
const isoNow = () => new Date(clockMs).toISOString();
let seq = 0;
const testId = prefix => prefix + '-' + (++seq);

function sampleTree(subject = '윤슬') {
  let tree = createTree({ subject, title: '첫 무대', note: '첫 마음', emotion: '설렘', date: '2026-11-01', url: VIDEO }, '2026-11-01T00:00:00.000Z');
  const root = tree.moments[0].id;
  tree = addMoment(tree, { title: '둘째 무대', note: '둘째 마음', url: VIDEO, date: '2026-11-02' }, root, '2026-11-01T00:00:00.000Z');
  tree = addMoment(tree, { title: '셋째 무대', note: '셋째 마음', url: VIDEO, date: '2026-11-03' }, root, '2026-11-01T00:00:00.000Z');
  return { ...tree, moments: tree.moments.map(m => ({ ...m, keywords: ['노래:테스트곡'] })) };
}

async function setup() {
  clockMs = CLOCK0;
  seq = 0;
  const workspaceRepo = createMemoryWorkspaceRepo();
  const workspace = createWorkspaceService({ repo: workspaceRepo, productId: PRODUCT });
  const tree = sampleTree();
  await workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-alice' });
  const bobTree = sampleTree('보람');
  await workspace.write(principal('bob'), { state: { version: 1, trees: [bobTree] }, expectedRevision: 0, clientKey: 'seed-bob' });
  const shareRepo = createMemoryShareRepo();
  let share = await shareRepo.create({ productId: PRODUCT, shareId: 'a'.repeat(24), subjectId: 'alice', treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', momentCount: 3 });
  share = await shareRepo.setDiscoverable({ productId: PRODUCT, subjectId: 'alice', shareId: share.shareId, discoverable: true });
  let bobShare = await shareRepo.create({ productId: PRODUCT, shareId: 'b'.repeat(24), subjectId: 'bob', treeId: bobTree.id, entryMomentId: bobTree.moments[0].id, view: 'book', momentCount: 3 });
  bobShare = await shareRepo.setDiscoverable({ productId: PRODUCT, subjectId: 'bob', shareId: bobShare.shareId, discoverable: true });
  const communityRepo = createMemoryCommunityRepo({ now: isoNow });
  communityRepo.seedShares([share, bobShare]);
  const accountRepo = createMemoryAccountRepo();
  const admin = { roleFor: async ({ subjectId }) => subjectId === 'admin' ? 'admin' : (subjectId === 'tester1' ? 'tester' : (subjectId === 'ai1' ? 'ai_customer' : null)) };
  const accountService = createAccountService({ repo: accountRepo, productId: PRODUCT, admin, mediaStore: null, now: () => new Date(clockMs) });
  const community = createCommunityService({ communityRepo, shareRepo, workspaceRepo, productId: PRODUCT, admin, accountService, makeId: () => testId('cid'), now });
  const momentCommunity = createMomentCommunityService({ communityRepo, shareRepo, workspaceRepo, productId: PRODUCT, admin, makeId: () => testId('mid'), now });
  const shares = createShareService({ shareRepo, workspaceRepo, communityRepo, productId: PRODUCT, admin, now });
  const myNews = createMyNewsService({ communityRepo, workspaceRepo, productId: PRODUCT, shareRepo, now });
  const emailStore = createAccountEmailStore({
    repo: accountRepo, productId: PRODUCT,
    verify: async (token) => { if (token === 'good-token') return { accountId: 'sub_newcomer' }; throw new Error('bad token'); },
    now: () => new Date(clockMs)
  });
  return { tree, bobTree, workspaceRepo, shareRepo, share, bobShare, communityRepo, accountRepo, accountService, community, momentCommunity, shares, myNews, emailStore };
}

const adminPrincipal = principal('admin');
const isRestricted = error => error instanceof ApiError && error.status === 403 && error.code === 'member_write_restricted';
const key = () => testId('key');

test('#2351 제재: 경고는 쓰기를 막지 않고 처리 기록과 내 소식에 남는다', async () => {
  const d = await setup();
  const applied = await d.community.sanctionMember(adminPrincipal, 'alice', { kind: 'warn', reason: '주의하세요' });
  assert.equal(applied.kind, 'warn');
  assert.equal(applied.endsAt, null);
  const audit = d.communityRepo.auditRows().filter(row => row.action === 'warn_member' && row.targetId === 'alice');
  assert.equal(audit.length, 1);
  assert.equal(audit[0].reason, '주의하세요');
  const wrote = await d.community.comment('alice', d.share.shareId, '내 댓글', key());
  assert.ok(wrote.id);
  const news = await d.myNews.list('alice');
  const line = news.lines.find(row => row.kind === 'sanction');
  assert.ok(line, '제재 줄이 내 소식에 있다');
  assert.match(line.lastBody, /경고/);
  assert.match(line.lastBody, /주의하세요/);
});

test('#2351 제재: 쓰기 제한 중 댓글·공감·담기·공개 켜기는 거절되고 기간이 지나면 풀린다', async () => {
  const d = await setup();
  const applied = await d.community.sanctionMember(adminPrincipal, 'alice', { kind: 'restrict_write', reason: '스팸 댓글' });
  assert.equal(applied.endsAt, new Date(CLOCK0 + 7 * 86400000).toISOString());
  const momentId = d.tree.moments[0].id;
  await assert.rejects(() => d.community.comment('alice', d.bobShare.shareId, '댓글', key()), isRestricted);
  await assert.rejects(() => d.momentCommunity.comment('alice', d.bobShare.shareId, d.bobTree.moments[0].id, '댓글', key()), isRestricted);
  await assert.rejects(() => d.community.react('alice', d.bobShare.shareId, true, 'heart'), isRestricted);
  await assert.rejects(() => d.momentCommunity.react('alice', d.bobShare.shareId, d.bobTree.moments[0].id, true), isRestricted);
  await assert.rejects(() => d.community.favorite('alice', d.bobShare.shareId, true), isRestricted);
  await assert.rejects(() => d.shares.setDiscoverable('alice', d.share.shareId, true), isRestricted);
  await assert.rejects(() => d.shares.setTreeDiscover('alice', d.tree.id, true), isRestricted);
  await assert.rejects(() => d.shares.saveVisitMoment('alice', d.bobShare.shareId, d.bobTree.moments[0].id, { treeId: d.tree.id }, key(), d.workspaceRepo), isRestricted);
  // 끄는 쪽은 막지 않는다
  await d.community.favorite('alice', d.bobShare.shareId, false);
  await d.shares.setDiscoverable('alice', d.share.shareId, false);
  // 알림: 걸리면 내 소식에 한 줄, 안 읽은 수에 포함
  const unread = await d.myNews.unread('alice');
  assert.ok(unread.unreadCount >= 1, '제재 알림이 안 읽은 수에 든다');
  const news = await d.myNews.list('alice');
  const line = news.lines.find(row => row.kind === 'sanction');
  assert.ok(line, '쓰기 제한 줄이 있다');
  assert.match(line.lastBody, /쓰기 제한/);
  assert.match(line.lastBody, /스팸 댓글/);
  assert.match(line.lastBody, /2026-11-08까지/);
  // 가짜 시계 8일 뒤 — 풀린다
  clockMs += 8 * 86400000;
  const wrote = await d.community.comment('alice', d.bobShare.shareId, '다시 댓글', key());
  assert.ok(wrote.id);
  assert.ok(momentId);
});

test('#2351 제재: 정지 중 공개 응답에서 그 회원 것이 모두 빠지고 풀면 돌아온다', async () => {
  const d = await setup();
  await d.community.comment('alice', d.bobShare.shareId, '응원해요', key());
  await d.community.comment('bob', d.share.shareId, '좋은 무대예요', key());
  const applied = await d.community.sanctionMember(adminPrincipal, 'alice', { kind: 'suspend', reason: '운영 정책 위반' });
  assert.equal(applied.endsAt, new Date(CLOCK0 + 30 * 86400000).toISOString());
  await assert.rejects(() => d.community.comment('alice', d.bobShare.shareId, '또 댓글', key()), isRestricted);
  const listed = await d.community.discover({ viewerSubjectId: null });
  assert.ok(!listed.items.some(item => item.shareId === d.share.shareId), '둘러보기에서 정지 회원이 빠진다');
  assert.ok(listed.items.some(item => item.shareId === d.bobShare.shareId), '남은 회원은 그대로 보인다');
  const feed = await d.community.moments({ viewerSubjectId: null, orientation: 'all' });
  assert.ok(feed.items.every(item => item.shareId !== d.share.shareId), '피드에서 정지 회원이 빠진다');
  const tags = await d.community.tagMoments({ tag: '노래:테스트곡', viewerSubjectId: null });
  assert.ok(tags.items.every(item => item.shareId !== d.share.shareId), '다른 팬 보기에서 정지 회원이 빠진다');
  await assert.rejects(() => d.shares.read(d.share.shareId, {}), error => error.status === 404);
  await assert.rejects(() => d.community.commentsPage(d.share.shareId, null), error => error.status === 404);
  const bobComments = await d.community.commentsPage(d.bobShare.shareId, null);
  assert.ok(!bobComments.comments.some(row => row.body === '응원해요'), '정지 회원의 댓글도 목록에서 빠진다');
  const lifted = await d.community.liftSanction(adminPrincipal, 'alice', { reason: '확인 완료' });
  assert.equal(lifted.lifted, true);
  assert.equal(lifted.previousKind, 'suspend');
  const restored = await d.shares.read(d.share.shareId, {});
  assert.equal(restored.tree.moments.length, 3);
  const wrote = await d.community.comment('alice', d.bobShare.shareId, '돌아왔어요', key());
  assert.ok(wrote.id);
});

test('#2351 제재: 영구 정지는 기간이 지나도 풀리지 않는다', async () => {
  const d = await setup();
  const applied = await d.community.sanctionMember(adminPrincipal, 'alice', { kind: 'suspend_permanent', reason: '반복 위반' });
  assert.equal(applied.endsAt, null);
  clockMs += 365 * 86400000;
  await assert.rejects(() => d.community.comment('alice', d.bobShare.shareId, '댓글', key()), isRestricted);
  await assert.rejects(() => d.shares.read(d.share.shareId, {}), error => error.status === 404);
});

test('#2351 제재: 강제 탈퇴 뒤 공개 자료가 없고 기록은 남으며 이메일 차단은 풀 수 있다', async () => {
  const d = await setup();
  await d.accountRepo.upsertEmail({ productId: PRODUCT, subjectId: 'alice', email: 'alice@example.test' });
  await d.communityRepo.createReport({ productId: PRODUCT, reportId: 'rep-2351-3', shareId: d.share.shareId, subjectId: 'bob', reason: '신고 사유', clientKey: 'rep-key-0001' });
  const applied = await d.community.sanctionMember(adminPrincipal, 'alice', { kind: 'force_withdraw', reason: '심각한 위반' });
  // 보완 결정: 바로 지우지 않는다 — 자료는 90일 보관하고 그 안에는 되돌릴 수 있다.
  assert.equal(applied.withdrawn, false);
  assert.equal(applied.retainedUntil, new Date(CLOCK0 + 90 * 86400000).toISOString());
  assert.ok(applied.endsAt === null);
  assert.equal(await d.accountRepo.emailFor({ productId: PRODUCT, subjectId: 'alice' }), 'alice@example.test', '자료는 보관된다');
  assert.equal(await d.accountRepo.isDeleted({ productId: PRODUCT, subjectHash: subjectHash('alice') }), false);
  await assert.rejects(() => d.shares.read(d.share.shareId, {}), error => error.status === 404);
  const guard = createDeletedAccountGuard({
    authenticate: async () => ({ productId: PRODUCT, subjectId: 'alice' }),
    account: d.accountService, productId: PRODUCT, sanctions: d.communityRepo
  });
  await assert.rejects(() => guard({}), error => error.status === 403 && error.code === 'account_suspended');
  const history = await d.communityRepo.listSanctions({ productId: PRODUCT, subjectId: 'alice' });
  assert.equal(history[0].kind, 'force_withdraw');
  assert.ok(history[0].emailHash, '차단용 이메일 해시가 제재 행에 남는다');
  const audits = d.communityRepo.auditRows().filter(row => row.action === 'force_withdraw' && row.targetId === 'alice');
  assert.equal(audits.length, 1);
  assert.equal(audits[0].reason, '심각한 위반');
  const reports = await d.communityRepo.listReports({ productId: PRODUCT, limit: 10 });
  assert.ok(reports.some(row => row.id === 'rep-2351-3'), '신고 기록은 남는다');
  const blockedJoin = await d.emailStore({
    method: 'POST', path: '/internal/account/email',
    headers: { authorization: 'Bearer good-token' },
    body: JSON.stringify({ email: 'alice@example.test' })
  });
  assert.equal(blockedJoin.status, 403);
  assert.equal(blockedJoin.body.error.code, 'account_email_blocked');
  const lifted = await d.community.liftSanction(adminPrincipal, 'alice', { reason: '차단 해제' });
  assert.equal(lifted.lifted, true);
  const rejoined = await d.emailStore({
    method: 'POST', path: '/internal/account/email',
    headers: { authorization: 'Bearer good-token' },
    body: JSON.stringify({ email: 'alice@example.test' })
  });
  assert.equal(rejoined.status, 200);
  // 풀면 90일 보관 중이던 계정도 API를 다시 쓴다(자료가 살아 있다).
  const restored = await guard({});
  assert.equal(restored.subjectId, 'alice');
});

test('#2351 제재: 권한 — 관리자만 걸 수 있고 관리자·시험 계정 강제 탈퇴는 확인이 필요하다', async () => {
  const d = await setup();
  const forbidden = error => error instanceof ApiError && error.status === 403 && error.code === 'admin_forbidden';
  await assert.rejects(() => d.community.sanctionMember(principal('bob'), 'alice', { kind: 'warn' }), forbidden);
  await assert.rejects(() => d.community.sanctionMember(principal('alice'), 'bob', { kind: 'warn' }), forbidden);
  await assert.rejects(() => d.community.sanctionMember(principal('ai1'), 'alice', { kind: 'warn' }), forbidden);
  await assert.rejects(() => d.community.memberSanctions(principal('bob'), 'alice'), forbidden);
  const needsConfirm = error => error instanceof ApiError && error.status === 400 && error.code === 'sanction_confirm_required';
  await assert.rejects(() => d.community.sanctionMember(adminPrincipal, 'ai1', { kind: 'force_withdraw' }), needsConfirm);
  await assert.rejects(() => d.community.sanctionMember(adminPrincipal, 'admin', { kind: 'force_withdraw' }), needsConfirm);
  await assert.rejects(() => d.community.sanctionMember(adminPrincipal, 'tester1', { kind: 'force_withdraw' }), needsConfirm);
  const confirmed = await d.community.sanctionMember(adminPrincipal, 'ai1', { kind: 'force_withdraw', confirm: true });
  assert.equal(confirmed.withdrawn, false);
  assert.ok(confirmed.retainedUntil, '확인 뒤 강제 탈퇴도 90일 보관으로 남는다');
});

test('#2351 제재: 표가 없으면 제재 없음으로 읽는다(42P01 안전)', async () => {
  const missing = Object.assign(new Error('relation does not exist'), { code: '42P01' });
  const stub = {
    currentSanction: async () => { throw missing; },
    listSanctions: async () => { throw missing; }
  };
  assert.equal(await currentSanctionOf(stub, { productId: PRODUCT, subjectId: 'alice', at: CLOCK0 }), null);
  await assertCanWrite(stub, { productId: PRODUCT, subjectId: 'alice', at: CLOCK0 });
});
