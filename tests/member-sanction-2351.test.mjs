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

async function setup({ emailHashSecret = '' } = {}) {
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
  const accountService = createAccountService({ repo: accountRepo, productId: PRODUCT, admin, mediaStore: null, now: () => new Date(clockMs), emailHashSecret });
  const community = createCommunityService({ communityRepo, shareRepo, workspaceRepo, productId: PRODUCT, admin, accountService, makeId: () => testId('cid'), now });
  const momentCommunity = createMomentCommunityService({ communityRepo, shareRepo, workspaceRepo, productId: PRODUCT, admin, makeId: () => testId('mid'), now });
  const shares = createShareService({ shareRepo, workspaceRepo, communityRepo, productId: PRODUCT, admin, now });
  const myNews = createMyNewsService({ communityRepo, workspaceRepo, productId: PRODUCT, shareRepo, now });
  const emailStore = createAccountEmailStore({
    repo: accountRepo, productId: PRODUCT,
    verify: async (token) => { if (token === 'good-token') return { accountId: 'sub_newcomer' }; if (token === 'second-token') return { accountId: 'sub_second' }; throw new Error('bad token'); },
    now: () => new Date(clockMs), emailHashSecret
  });
  return { tree, bobTree, workspaceRepo, shareRepo, share, bobShare, communityRepo, accountRepo, accountService, community, momentCommunity, shares, myNews, emailStore };
}

const adminPrincipal = principal('admin');
const isRestricted = error => error instanceof ApiError && error.status === 403 && error.code === 'member_write_restricted';
const key = () => testId('key');

test('#2351 대표 결정 D6: 제재 하나에 이의 신청은 안내 재료에 표시되고 결정 뒤에도 다시 낼 수 없다', async () => {
  const d = await setup();
  await d.community.sanctionMember(adminPrincipal, 'alice', { kind: 'suspend', reason: '운영 정책 위반' });
  const before = (await d.myNews.list('alice')).lines.find(line => line.kind === 'sanction' && line.sanction.phase === 'start');
  assert.equal(before.sanction.appealUsed, false, '아직 이의 신청을 내지 않은 제재는 낼 수 있다');
  await d.community.appealSanction('alice', { body: '오해가 있었어요' });
  const after = (await d.myNews.list('alice')).lines.find(line => line.kind === 'sanction' && line.sanction.phase === 'start');
  assert.equal(after.sanction.appealUsed, true, '이미 낸 제재는 다시 낼 수 없다고 표시한다');
  await assert.rejects(() => d.community.appealSanction('alice', { body: '한 번 더' }), error => error.status === 409 && error.code === 'appeal_exists');
  // 거절 사유는 D6 그대로 필수다.
  const overview = await d.community.sanctionOverview(adminPrincipal);
  await assert.rejects(() => d.community.decideAppeal(adminPrincipal, overview.appeals[0].id, { accept: false }), error => error.code === 'appeal_reason_required');
  const rejected = await d.community.decideAppeal(adminPrincipal, overview.appeals[0].id, { accept: false, reason: '확인됨' });
  assert.equal(rejected.appeal.status, 'rejected');
  const afterDecision = (await d.myNews.list('alice')).lines.find(line => line.kind === 'sanction' && line.sanction.phase === 'start');
  assert.equal(afterDecision.sanction.appealUsed, true, '결정 뒤에도 같은 제재에는 다시 낼 수 없다');
  await assert.rejects(() => d.community.appealSanction('alice', { body: '결정 뒤 한 번 더' }), error => error.status === 409 && error.code === 'appeal_exists');
});

test('#2351 후속: 내 소식 시작 줄이 이의 신청 상태 코드와 거절 사유를 싣는다(다른 사람 정보 없음)', async () => {
  const d = await setup();
  await d.community.sanctionMember(adminPrincipal, 'alice', { kind: 'suspend', reason: '운영 정책 위반' });
  const startLine = () => d.myNews.list('alice').then(news => news.lines.find(line => line.kind === 'sanction' && line.sanction.phase === 'start'));
  const before = await startLine();
  assert.equal(before.sanction.appealUsed, false);
  assert.equal(before.sanction.appealStatus, undefined, '아직 안 낸 줄에는 상태 코드가 없다');
  await d.community.appealSanction('alice', { body: '오해가 있었어요' });
  const open = await startLine();
  assert.equal(open.sanction.appealUsed, true);
  assert.equal(open.sanction.appealStatus, 'open', '검토 중 상태 코드');
  assert.equal(open.sanction.appealReason, undefined, '검토 중에는 거절 사유가 없다');
  const overview = await d.community.sanctionOverview(adminPrincipal);
  const rejected = await d.community.decideAppeal(adminPrincipal, overview.appeals[0].id, { accept: false, reason: '신고가 여러 건 확인됨' });
  assert.equal(rejected.appeal.status, 'rejected');
  const afterReject = await startLine();
  assert.equal(afterReject.sanction.appealStatus, 'rejected', '거절 상태 코드');
  assert.equal(afterReject.sanction.appealReason, '신고가 여러 건 확인됨', '거절 사유를 그대로 싣는다');
  // 새 제재에 다시 내고 받아들이면 시작 줄 상태가 accepted가 된다.
  await d.community.sanctionMember(adminPrincipal, 'alice', { kind: 'suspend', days: 10, reason: '기간 조정' });
  await d.community.appealSanction('alice', { body: '다시 봐 주세요' });
  const second = await d.community.sanctionOverview(adminPrincipal);
  const openAppeal = second.appeals.find(row => row.status === 'open');
  await d.community.decideAppeal(adminPrincipal, openAppeal.id, { accept: true, reason: '확인 결과 오해' });
  const afterAccept = await d.myNews.list('alice').then(news => news.lines.filter(line => line.kind === 'sanction' && line.sanction.phase === 'start').at(-1));
  assert.equal(afterAccept.sanction.appealStatus, 'accepted', '받아들여짐 상태 코드');
});

test('#2351 후속 격리: A의 내 소식 응답에 B의 제재·이의 상태·거절 사유가 하나도 없다', async () => {
  const d = await setup();
  const bobReason = 'B 전용 거절 사유 2351f';
  const aliceSanction = await d.community.sanctionMember(adminPrincipal, 'alice', { kind: 'suspend', reason: 'A 제재 사유' });
  const bobSanction = await d.community.sanctionMember(adminPrincipal, 'bob', { kind: 'suspend', reason: 'B 제재 사유' });
  const aliceSanctionId = (await d.community.mySanction('alice')).sanction.id;
  const bobSanctionId = (await d.community.mySanction('bob')).sanction.id;
  assert.notEqual(aliceSanctionId, bobSanctionId);
  await d.community.appealSanction('bob', { body: 'B 이의 내용' });
  const overview = await d.community.sanctionOverview(adminPrincipal);
  const bobAppeal = overview.appeals.find(row => row.subjectId === 'bob' && row.status === 'open');
  await d.community.decideAppeal(adminPrincipal, bobAppeal.id, { accept: false, reason: bobReason });
  // 대조군: B 본인의 줄에는 상태와 사유가 있다.
  const bobLines = (await d.myNews.list('bob')).lines.filter(line => line.kind === 'sanction');
  const bobStart = bobLines.find(line => line.sanction.phase === 'start');
  assert.equal(bobStart.sanction.sanctionId, bobSanctionId);
  assert.equal(bobStart.sanction.appealStatus, 'rejected');
  assert.equal(bobStart.sanction.appealReason, bobReason);
  // A의 응답 전체에 B의 제재 id·상태·사유가 없다.
  const aliceNews = await d.myNews.list('alice');
  const aliceRaw = JSON.stringify(aliceNews);
  assert.ok(!aliceRaw.includes(bobReason), 'A 응답에 B 거절 사유 없음');
  assert.ok(!aliceRaw.includes('"sanctionId":' + bobSanctionId), 'A 응답에 B 제재 id 없음');
  const aliceStarts = aliceNews.lines.filter(line => line.kind === 'sanction' && line.sanction.phase === 'start');
  assert.ok(aliceStarts.length >= 1, 'A 본인 제재 줄은 있다');
  assert.ok(aliceStarts.every(line => line.sanction.sanctionId === aliceSanctionId), 'A 줄은 전부 A 제재 것만 있다');
  assert.ok(aliceStarts.every(line => line.sanction.appealStatus !== 'rejected'), 'A 줄 어디에도 B 거절 상태가 없다');
  assert.ok(aliceStarts.every(line => line.sanction.appealReason !== bobReason), 'A 줄 어디에도 B 거절 사유가 없다');
});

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

// ─────────────────────────────────────────────────────────────────────────────
// #2351 3단계 보완: 겹친 제재·쓰기 막기 한 곳(로그인 경계)·자동 해제 경계·보기 전용 키·이의 신청·내 소식 끝 줄.
import { createCommunityHandler } from '../server/community-service.js';
import { sanctionWriteRoute, sanctionNewsEvents, ADMIN_READ_KEY_HEADER } from '../server/member-sanctions.js';
import { ACCOUNT_PRESERVED_TABLES } from '../server/db/account-postgres.js';

const DAY = 86400000;
const httpRequest = (method, path, body = undefined, headers = {}) => ({
  method, path, query: new URLSearchParams(),
  headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
  body: body === undefined ? '' : JSON.stringify(body)
});
function guardFor(d, subjectId) {
  return createDeletedAccountGuard({
    authenticate: async () => ({ productId: PRODUCT, subjectId }),
    account: d.accountService, productId: PRODUCT, sanctions: d.communityRepo, now
  });
}
const blockedAt = async (guard, request) => {
  try { await guard(request); return null; } catch (error) { return error; }
};

test('#2351 보완: 겹친 제재 — 살아 있는 제재보다 가벼운 단계는 409, 같은 단계는 기간을 바꾸고, 풀면 다시 걸 수 있다', async () => {
  const d = await setup();
  const weaker = error => error instanceof ApiError && error.status === 409 && error.code === 'sanction_weaker_than_current';
  await d.community.sanctionMember(adminPrincipal, 'alice', { kind: 'suspend_permanent', reason: '반복 위반' });
  await assert.rejects(() => d.community.sanctionMember(adminPrincipal, 'alice', { kind: 'warn' }), weaker, '영구 정지 뒤 경고가 정지를 풀면 안 된다');
  await assert.rejects(() => d.community.sanctionMember(adminPrincipal, 'alice', { kind: 'suspend' }), weaker);
  assert.equal((await currentSanctionOf(d.communityRepo, { productId: PRODUCT, subjectId: 'alice', at: now() })).kind, 'suspend_permanent');
  // 더 무거운 단계는 바로 덮는다
  const forced = await d.community.sanctionMember(adminPrincipal, 'alice', { kind: 'force_withdraw', reason: '심각' });
  assert.equal(forced.kind, 'force_withdraw');
  // 같은 단계는 새 기간으로 바꾼다(줄이기 포함)
  const first = await d.community.sanctionMember(adminPrincipal, 'bob', { kind: 'suspend' });
  const shorter = await d.community.sanctionMember(adminPrincipal, 'bob', { kind: 'suspend', days: 3 });
  assert.notEqual(shorter.endsAt, first.endsAt);
  assert.equal(shorter.endsAt, new Date(CLOCK0 + 3 * DAY).toISOString());
  await assert.rejects(() => d.community.sanctionMember(adminPrincipal, 'bob', { kind: 'restrict_write' }), weaker);
  await d.community.liftSanction(adminPrincipal, 'bob', { reason: '낮추기' });
  const lowered = await d.community.sanctionMember(adminPrincipal, 'bob', { kind: 'restrict_write' });
  assert.equal(lowered.kind, 'restrict_write');
  // 기간이 끝난 제재는 살아 있지 않으므로 가벼운 단계도 걸린다
  clockMs += 8 * DAY;
  const warned = await d.community.sanctionMember(adminPrincipal, 'bob', { kind: 'warn' });
  assert.equal(warned.kind, 'warn');
});

test('#2351 보완: 쓰기 막기는 로그인 경계 한 곳에서 — 막는 경로만 403, 읽기·끄기·신고·내 기록 저장은 통과', async () => {
  const d = await setup();
  await d.community.sanctionMember(adminPrincipal, 'alice', { kind: 'restrict_write', reason: '스팸 댓글' });
  const guard = guardFor(d, 'alice');
  const blocked = [
    httpRequest('POST', '/api/shares', { treeId: 't' }),
    httpRequest('PUT', '/api/shares/' + 'a'.repeat(24) + '/discovery'),
    httpRequest('PUT', '/api/trees/t1/visibility', { visibility: 'public' }),
    httpRequest('PUT', '/api/trees/t1/discover', { discover: true }),
    httpRequest('POST', '/api/visits/' + 'b'.repeat(24) + '/moments/m1/save', {}),
    httpRequest('POST', '/api/visits/' + 'b'.repeat(24) + '/tree/save', {}),
    httpRequest('POST', '/api/community/shares/' + 'b'.repeat(24) + '/comments', { body: '댓글' }),
    httpRequest('POST', '/api/community/shares/' + 'b'.repeat(24) + '/moments/m1/comments', { body: '댓글' }),
    httpRequest('PATCH', '/api/community/comments/c1', { body: '고침' }),
    httpRequest('PUT', '/api/community/shares/' + 'b'.repeat(24) + '/reaction', { kind: 'heart' }),
    httpRequest('PUT', '/api/community/shares/' + 'b'.repeat(24) + '/moments/m1/reaction', { kind: 'heart' }),
    httpRequest('PUT', '/api/community/shares/' + 'b'.repeat(24) + '/favorite'),
    httpRequest('PUT', '/api/community/stages/stage1/vote')
  ];
  for (const request of blocked) {
    const error = await blockedAt(guard, request);
    assert.ok(isRestricted(error), request.method + ' ' + request.path + ' 는 막힌다');
    assert.equal(error.details.sanctionKind, 'restrict_write');
    assert.equal(error.details.endsAt, new Date(CLOCK0 + 7 * DAY).toISOString(), '화면이 언제까지인지 안내할 끝 시각을 싣는다');
    assert.ok(!('reason' in error.details), '사유·처리자는 오류에 싣지 않는다');
  }
  const allowed = [
    httpRequest('GET', '/api/community/shares'),
    httpRequest('GET', '/api/workspace'),
    httpRequest('PUT', '/api/workspace', { state: {} }),
    httpRequest('DELETE', '/api/community/shares/' + 'b'.repeat(24) + '/favorite'),
    httpRequest('DELETE', '/api/shares/' + 'a'.repeat(24) + '/discovery'),
    httpRequest('DELETE', '/api/community/comments/c1'),
    httpRequest('PUT', '/api/trees/t1/visibility', { visibility: 'private' }),
    httpRequest('PUT', '/api/trees/t1/discover', { discover: false }),
    httpRequest('POST', '/api/community/shares/' + 'b'.repeat(24) + '/report', { reason: '신고' }),
    httpRequest('PUT', '/api/community/follows/someone'),
    httpRequest('GET', '/api/community/me/sanction'),
    httpRequest('POST', '/api/community/me/sanction/appeal', { body: '억울해요' })
  ];
  for (const request of allowed) {
    const error = await blockedAt(guard, request);
    assert.equal(error, null, request.method + ' ' + request.path + ' 는 통과한다');
  }
  // 경고는 아무것도 막지 않는다
  await d.community.sanctionMember(adminPrincipal, 'bob', { kind: 'warn', reason: '주의' });
  assert.equal(await blockedAt(guardFor(d, 'bob'), blocked[6]), null);
  // 정지도 같은 표로 막는다
  await d.community.sanctionMember(adminPrincipal, 'bob', { kind: 'suspend' });
  assert.ok(isRestricted(await blockedAt(guardFor(d, 'bob'), blocked[0])));
  assert.equal(sanctionWriteRoute(httpRequest('PUT', '/api/trees/t1/visibility', '{깨진')), null, '깨진 본문은 막는 판정에 걸리지 않는다(서비스가 400으로 거절)');
});

test('#2351 보완: 자동 해제 시각 경계 — 끝 시각 1ms 전까지 막고 끝 시각에는 풀린다(경계·서비스·공개 거름이 같은 판정)', async () => {
  const d = await setup();
  const applied = await d.community.sanctionMember(adminPrincipal, 'alice', { kind: 'restrict_write' });
  const end = Date.parse(applied.endsAt);
  const guard = guardFor(d, 'alice');
  const write = httpRequest('POST', '/api/community/shares/' + 'b'.repeat(24) + '/comments', { body: '댓글' });
  clockMs = end - 1;
  assert.ok(isRestricted(await blockedAt(guard, write)), '끝 1ms 전은 아직 제한');
  await assert.rejects(() => d.community.comment('alice', d.bobShare.shareId, '댓글', key()), isRestricted);
  clockMs = end;
  assert.equal(await blockedAt(guard, write), null, '끝 시각에는 풀린다');
  assert.ok((await d.community.comment('alice', d.bobShare.shareId, '풀렸어요', key())).id);
  // 정지의 공개 거름도 같은 경계
  await d.community.sanctionMember(adminPrincipal, 'bob', { kind: 'suspend', days: 1 });
  const suspendEnd = clockMs + DAY;
  clockMs = suspendEnd - 1;
  assert.ok(!(await d.community.discover({ viewerSubjectId: null })).items.some(item => item.shareId === d.bobShare.shareId));
  clockMs = suspendEnd;
  assert.ok((await d.community.discover({ viewerSubjectId: null })).items.some(item => item.shareId === d.bobShare.shareId));
});

test('#2351 보완: 보기 전용 관리자 키는 제재·이의 신청 관리자 경로에서 늘 403(관리자 세션과 함께 와도)', async () => {
  const d = await setup();
  const handler = createCommunityHandler({ authenticate: async () => ({ productId: PRODUCT, subjectId: 'admin' }), service: d.community, productId: PRODUCT });
  const viewKey = { [ADMIN_READ_KEY_HEADER]: 'view-only-key' };
  const routes = [
    httpRequest('POST', '/api/community/admin/members/alice/sanctions', { kind: 'warn' }, viewKey),
    httpRequest('POST', '/api/community/admin/members/alice/sanctions/lift', {}, viewKey),
    httpRequest('GET', '/api/community/admin/members/alice/sanctions', undefined, viewKey),
    httpRequest('GET', '/api/community/admin/sanctions', undefined, viewKey),
    httpRequest('POST', '/api/community/admin/sanction-appeals/1/decide', { accept: true }, viewKey)
  ];
  for (const request of routes) {
    const response = await handler(request);
    assert.equal(response.status, 403, request.method + ' ' + request.path);
    assert.equal(response.body.error.code, 'admin_read_only_key');
  }
  assert.equal((await d.communityRepo.listSanctions({ productId: PRODUCT, subjectId: 'alice' })).length, 0, '키로는 아무 제재도 남지 않는다');
  // 키 없이 관리자 세션이면 그대로 된다
  const ok = await handler(httpRequest('POST', '/api/community/admin/members/alice/sanctions', { kind: 'warn' }));
  assert.equal(ok.status, 201);
  // 관리자가 아니면 403 admin_forbidden
  const member = createCommunityHandler({ authenticate: async () => ({ productId: PRODUCT, subjectId: 'bob' }), service: d.community, productId: PRODUCT });
  assert.equal((await member(httpRequest('GET', '/api/community/admin/sanctions'))).body.error.code, 'admin_forbidden');
});

test('#2351 보완: 이의 신청 — 한 번만, 관리자 목록에 오고, 거절은 사유 필수·받아들이면 제재가 풀리고 내 소식에 결과가 남는다', async () => {
  const d = await setup();
  const handler = subjectId => createCommunityHandler({ authenticate: async () => ({ productId: PRODUCT, subjectId }), service: d.community, productId: PRODUCT });
  assert.deepEqual(await d.community.mySanction('alice'), { sanction: null });
  await assert.rejects(() => d.community.appealSanction('alice', { body: '이의' }), error => error.status === 404);
  await d.community.sanctionMember(adminPrincipal, 'alice', { kind: 'suspend', reason: '운영 정책 위반' });
  const mine = (await handler('alice')(httpRequest('GET', '/api/community/me/sanction'))).body.sanction;
  assert.equal(mine.kind, 'suspend');
  assert.equal(mine.reason, '운영 정책 위반');
  assert.equal(mine.canAppeal, true);
  assert.ok(!('createdBy' in mine) && !('emailHash' in mine), '처리자·이메일 해시는 본인에게도 내리지 않는다');
  await assert.rejects(() => d.community.appealSanction('alice', { body: '   ' }), error => error.status === 400 && error.code === 'appeal_body_invalid');
  await assert.rejects(() => d.community.appealSanction('alice', { body: 'x'.repeat(1001) }), error => error.code === 'appeal_body_invalid');
  const sent = await handler('alice')(httpRequest('POST', '/api/community/me/sanction/appeal', { body: '오해가 있었어요', sanctionId: mine.id }));
  assert.equal(sent.status, 201);
  assert.equal(sent.body.appeal.status, 'open');
  const again = await handler('alice')(httpRequest('POST', '/api/community/me/sanction/appeal', { body: '한 번 더' }));
  assert.equal(again.status, 409);
  assert.equal(again.body.error.code, 'appeal_exists');
  assert.equal((await d.community.mySanction('alice')).sanction.appeal.status, 'open');
  // 관리자 목록
  const overview = await d.community.sanctionOverview(adminPrincipal);
  assert.equal(overview.current.length, 1);
  assert.equal(overview.current[0].subjectId, 'alice');
  assert.equal(overview.current[0].openAppealId, sent.body.appeal.id);
  assert.equal(overview.appeals[0].body, '오해가 있었어요');
  assert.equal(overview.appeals[0].sanctionKind, 'suspend');
  await assert.rejects(() => d.community.sanctionOverview(principal('bob')), error => error.code === 'admin_forbidden');
  await assert.rejects(() => d.community.decideAppeal(principal('bob'), sent.body.appeal.id, { accept: true }), error => error.code === 'admin_forbidden');
  // 거절: 사유 필수, 제재는 그대로, 결과가 내 소식에
  await assert.rejects(() => d.community.decideAppeal(adminPrincipal, sent.body.appeal.id, { accept: false }), error => error.code === 'appeal_reason_required');
  clockMs += 1000;
  const rejected = await d.community.decideAppeal(adminPrincipal, sent.body.appeal.id, { accept: false, reason: '신고가 여러 건 확인됨' });
  assert.equal(rejected.appeal.status, 'rejected');
  assert.equal(rejected.lifted, false);
  await assert.rejects(() => d.community.decideAppeal(adminPrincipal, sent.body.appeal.id, { accept: true }), error => error.status === 409 && error.code === 'appeal_decided');
  await assert.rejects(() => d.community.comment('alice', d.bobShare.shareId, '댓글', key()), isRestricted);
  const audits = d.communityRepo.auditRows().filter(row => row.targetId === 'alice' && row.action === 'appeal_rejected');
  assert.equal(audits.length, 1, '거절도 처리 기록(누가·언제·왜)에 남는다');
  assert.equal(audits[0].reason, '신고가 여러 건 확인됨');
  const news = await d.myNews.list('alice');
  const result = news.lines.find(line => line.sanction?.phase === 'appeal');
  assert.equal(result.sanction.kind, 'rejected');
  assert.equal(result.sanction.reason, '신고가 여러 건 확인됨');
  // 새 제재(같은 단계 다시)에는 다시 이의 신청을 낼 수 있고, 받아들이면 풀린다
  await d.community.sanctionMember(adminPrincipal, 'alice', { kind: 'suspend', days: 10, reason: '기간 조정' });
  const second = await d.community.appealSanction('alice', { body: '다시 봐 주세요' });
  clockMs += 1000;
  const accepted = await d.community.decideAppeal(adminPrincipal, second.appeal.id, { accept: true, reason: '확인 결과 오해' });
  assert.equal(accepted.lifted, true);
  assert.equal(await d.community.mySanction('alice').then(value => value.sanction), null);
  assert.ok((await d.community.comment('alice', d.bobShare.shareId, '돌아왔어요', key())).id);
  assert.equal((await d.community.sanctionOverview(adminPrincipal)).current.length, 0);
  const lines = (await d.myNews.list('alice')).lines.filter(line => line.kind === 'sanction');
  assert.ok(lines.some(line => line.sanction.phase === 'appeal' && line.sanction.kind === 'accepted'));
  assert.ok(lines.some(line => line.sanction.phase === 'lift'));
});

test('#2351 보완: 내 소식 — 기간이 끝나면 끝 줄이 그 시각에 생기고 안 읽은 수에 든다(풀기로 먼저 끝난 행에는 없다)', async () => {
  const d = await setup();
  await d.community.sanctionMember(adminPrincipal, 'alice', { kind: 'restrict_write', reason: '스팸 댓글' });
  const start = await d.myNews.list('alice');
  const startLine = start.lines.find(line => line.kind === 'sanction');
  assert.equal(startLine.sanction.phase, 'start');
  assert.equal(startLine.sanction.kind, 'restrict_write');
  assert.equal(startLine.sanction.reason, '스팸 댓글');
  assert.equal(startLine.sanction.endsAt, new Date(CLOCK0 + 7 * DAY).toISOString());
  assert.equal((await d.myNews.unread('alice')).unreadCount, 0, '목록을 열었으니 읽음');
  clockMs = CLOCK0 + 7 * DAY - 1;
  assert.ok(!(await d.myNews.list('alice')).lines.some(line => line.sanction?.phase === 'end'), '끝나기 전에는 끝 줄이 없다');
  clockMs = CLOCK0 + 8 * DAY;
  assert.equal((await d.myNews.unread('alice')).unreadCount, 1, '끝 줄이 안 읽은 수에 든다');
  const ended = (await d.myNews.list('alice')).lines.find(line => line.sanction?.phase === 'end');
  assert.equal(ended.lastAt, new Date(CLOCK0 + 7 * DAY).toISOString());
  assert.match(ended.lastBody, /쓰기 제한 기간이 끝났어요/);
  // 풀기로 먼저 끝난 제재는 끝 줄 대신 풀림 줄만
  const events = sanctionNewsEvents([
    { id: 1, kind: 'suspend', endsAt: new Date(CLOCK0 + 30 * DAY).toISOString(), createdAt: new Date(CLOCK0).toISOString() },
    { id: 2, kind: 'lift', endsAt: null, createdAt: new Date(CLOCK0 + DAY).toISOString() }
  ], [], CLOCK0 + 40 * DAY);
  assert.deepEqual(events.map(event => event.phase), ['start', 'lift']);
});

test('#2351 보완: 강제 탈퇴 — 내 제재·이의 신청 두 길만 열리고, 90일 뒤 자료를 지워도 제재·이의·신고 기록과 이메일 차단은 남는다', async () => {
  const d = await setup();
  await d.accountRepo.upsertEmail({ productId: PRODUCT, subjectId: 'alice', email: 'alice@example.test' });
  await d.community.comment('alice', d.bobShare.shareId, '남긴 댓글', key());
  await d.communityRepo.createReport({ productId: PRODUCT, reportId: 'rep-2351-fw', shareId: d.share.shareId, subjectId: 'bob', reason: '신고', clientKey: 'rep-key-fw01' });
  await d.community.sanctionMember(adminPrincipal, 'alice', { kind: 'force_withdraw', reason: '심각한 위반' });
  const guard = guardFor(d, 'alice');
  assert.equal((await blockedAt(guard, httpRequest('GET', '/api/workspace'))).code, 'account_suspended');
  assert.equal(await blockedAt(guard, httpRequest('GET', '/api/community/me/sanction')), null);
  assert.equal(await blockedAt(guard, httpRequest('POST', '/api/community/me/sanction/appeal', { body: '다시 봐 주세요' })), null);
  await d.community.appealSanction('alice', { body: '다시 봐 주세요' });
  // 공개 트리·댓글은 즉시 빠진다
  await assert.rejects(() => d.shares.read(d.share.shareId, {}), error => error.status === 404);
  assert.ok(!(await d.community.commentsPage(d.bobShare.shareId, null)).comments.some(row => row.body === '남긴 댓글'));
  // 90일 정리(일반 탈퇴와 같은 삭제 길)
  clockMs += 91 * DAY;
  await d.accountService.forceDeleteSubject({ subjectId: 'alice' });
  assert.equal(await d.accountRepo.emailFor({ productId: PRODUCT, subjectId: 'alice' }), null, '계정 자료는 지워진다');
  assert.equal((await d.communityRepo.listSanctions({ productId: PRODUCT, subjectId: 'alice' }))[0].kind, 'force_withdraw', '제재 기록은 남는다');
  assert.equal((await d.communityRepo.listAppeals({ productId: PRODUCT, subjectId: 'alice' })).length, 1, '이의 신청도 남는다');
  assert.ok((await d.communityRepo.listReports({ productId: PRODUCT, limit: 10 })).some(row => row.id === 'rep-2351-fw'), '신고 기록은 남는다');
  assert.ok(ACCOUNT_PRESERVED_TABLES.includes('lovetree_community_sanction_appeals'), '탈퇴 정리가 이의 표를 지우지 않는다');
  const blockedJoin = await d.emailStore({ method: 'POST', path: '/internal/account/email', headers: { authorization: 'Bearer good-token' }, body: JSON.stringify({ email: 'alice@example.test' }) });
  assert.equal(blockedJoin.status, 403, '같은 이메일 재가입은 막힌다');
  assert.equal((await d.community.memberSanctions(adminPrincipal, 'alice')).emailBlocked, true);
  // 관리자가 풀면 다시 가입할 수 있다
  await d.community.liftSanction(adminPrincipal, 'alice', { reason: '재가입 허용' });
  assert.equal((await d.community.memberSanctions(adminPrincipal, 'alice')).emailBlocked, false);
  const rejoin = await d.emailStore({ method: 'POST', path: '/internal/account/email', headers: { authorization: 'Bearer good-token' }, body: JSON.stringify({ email: 'alice@example.test' }) });
  assert.equal(rejoin.status, 200);
});

// ─────────────────────────────────────────────────────────────────────────────
// #2351 3단계 대표 결정(12-10): 재가입 막기 HMAC 해시·정지 회원의 공감·즐겨찾기 숫자 빼기·정지 중 모든 쓰기 막기.
import { emailHashOf, sanctionEmailHash, sanctionEmailHashCandidates } from '../server/member-sanctions.js';

const signUp = (d, email, token = 'good-token') => d.emailStore({ method: 'POST', path: '/internal/account/email', headers: { authorization: 'Bearer ' + token }, body: JSON.stringify({ email }) });

test('#2351 결정(12-10): 재가입 막기 해시는 서버 비밀값 HMAC — 저장값은 SHA-256과 다르고, 옛 SHA-256 행도 막으며, 풀면 다시 가입된다', async () => {
  const secret = 'test-proxy-secret-2351-hmac';
  const d = await setup({ emailHashSecret: secret });
  const email = 'Alice@Example.test ';
  await d.accountRepo.upsertEmail({ productId: PRODUCT, subjectId: 'alice', email: 'alice@example.test' });
  await d.community.sanctionMember(adminPrincipal, 'alice', { kind: 'force_withdraw', reason: '심각한 위반' });
  const stored = (await d.communityRepo.listSanctions({ productId: PRODUCT, subjectId: 'alice' }))[0].emailHash;
  assert.equal(stored, sanctionEmailHash(email, secret), '대소문자·앞뒤 빈칸을 고른 뒤 HMAC으로 남긴다');
  assert.notEqual(stored, emailHashOf(email), '키 없는 SHA-256은 남기지 않는다');
  assert.notEqual(sanctionEmailHash(email, 'other-secret'), stored, '비밀값이 다르면 맞춰 볼 수 없다');
  assert.equal(await d.accountRepo.isSanctionedEmail({ productId: PRODUCT, emailHash: stored }), true);
  assert.equal(await d.accountRepo.isSanctionedEmail({ productId: PRODUCT, emailHash: emailHashOf(email) }), false);
  assert.equal((await signUp(d, 'alice@example.test')).status, 403, '같은 이메일 새 가입은 막힌다');
  // #2377 시기의 옛 SHA-256 행(운영에 있으면)도 같은 이메일을 막는다 — 가입 때 두 해시를 모두 본다.
  await d.accountRepo.blockSanctionedEmail({ productId: PRODUCT, emailHash: emailHashOf('legacy@example.test'), blockedBy: 'admin' });
  assert.deepEqual(sanctionEmailHashCandidates('legacy@example.test', secret), [sanctionEmailHash('legacy@example.test', secret), emailHashOf('legacy@example.test')]);
  const legacy = await signUp(d, 'legacy@example.test', 'second-token');
  assert.equal(legacy.status, 403);
  assert.equal(legacy.body.error.code, 'account_email_blocked');
  // 관리자가 풀면 막기도 풀린다(제재 행의 HMAC 값으로 푼다).
  await d.community.liftSanction(adminPrincipal, 'alice', { reason: '재가입 허용' });
  assert.equal((await d.community.memberSanctions(adminPrincipal, 'alice')).emailBlocked, false);
  assert.equal((await signUp(d, 'alice@example.test')).status, 200);
  // 비밀값이 없는 곳(로컬·시험)은 옛 해시로 남긴다.
  assert.equal(sanctionEmailHash(email, ''), emailHashOf(email));
});

test('#2351 결정(12-10): 정지 중인 회원의 공감·즐겨찾기는 남의 숫자·내 소식에서 빠지고, 풀리면 다시 센다(본인 표시는 그대로)', async () => {
  const d = await setup();
  const momentId = d.tree.moments[0].id;
  await d.community.favorite('bob', d.share.shareId, true);
  await d.community.react('bob', d.share.shareId, true, 'heart');
  await d.momentCommunity.react('bob', d.share.shareId, momentId, true);
  const counts = async viewer => {
    const stats = await d.communityRepo.stats({ productId: PRODUCT, shareId: d.share.shareId, viewerSubjectId: viewer });
    const summary = (await d.communityRepo.listDiscoverableSummaries({ productId: PRODUCT, viewerSubjectId: viewer, limit: 50 })).find(row => row.share.shareId === d.share.shareId);
    const moment = await d.communityRepo.momentStats({ productId: PRODUCT, shareId: d.share.shareId, momentId, viewerSubjectId: viewer });
    return { favorites: stats.favorites, hearts: stats.hearts, heartKind: stats.reactions.heart, listFavorites: summary.stats.favorites, listHearts: summary.stats.hearts, momentHearts: moment.hearts, favored: stats.favored, hearted: stats.hearted, mine: stats.mine, momentHearted: moment.hearted };
  };
  const before = await counts(null);
  assert.deepEqual([before.favorites, before.hearts, before.heartKind, before.listFavorites, before.listHearts, before.momentHearts], [1, 1, 1, 1, 1, 1]);
  const newsBefore = (await d.myNews.list('alice')).lines.filter(line => line.kind === 'heart' || line.kind === 'favorite');
  assert.ok(newsBefore.length >= 2, '정지 전에는 내 소식에 ♡·담기 줄이 있다');
  await d.community.sanctionMember(adminPrincipal, 'bob', { kind: 'suspend', reason: '스팸' });
  const during = await counts(null);
  assert.deepEqual([during.favorites, during.hearts, during.heartKind, during.listFavorites, during.listHearts, during.momentHearts], [0, 0, 0, 0, 0, 0], '정지 중에는 남의 숫자에서 빠진다');
  const own = await counts('bob');
  assert.deepEqual([own.favored, own.hearted, own.mine, own.momentHearted], [true, true, ['heart'], true], '본인 표시는 그대로');
  assert.equal((await d.myNews.list('alice')).lines.filter(line => line.kind === 'heart' || line.kind === 'favorite').length, 0, '정지 회원의 ♡·담기는 내 소식에서도 빠진다');
  await d.community.liftSanction(adminPrincipal, 'bob', { reason: '확인 완료' });
  const after = await counts(null);
  assert.deepEqual([after.favorites, after.hearts, after.heartKind, after.listFavorites, after.listHearts, after.momentHearts], [1, 1, 1, 1, 1, 1], '풀리면 다시 센다');
  // 쓰기 제한(정지 아님)은 숫자를 빼지 않는다(공개 숨김과 같은 경계).
  await d.community.sanctionMember(adminPrincipal, 'bob', { kind: 'restrict_write' });
  assert.equal((await counts(null)).favorites, 1);
});

test('#2351 결정(12-10): 정지·영구 정지 중에는 내 비공개 기록 저장까지 모든 쓰기가 경계에서 막히고, 읽기·내 제재·이의 신청만 열린다', async () => {
  const d = await setup();
  await d.community.sanctionMember(adminPrincipal, 'bob', { kind: 'suspend', reason: '반복 위반' });
  await d.community.sanctionMember(adminPrincipal, 'alice', { kind: 'suspend_permanent', reason: '반복 위반' });
  for (const who of ['bob', 'alice']) {
    const guard = guardFor(d, who);
    for (const request of [
      httpRequest('PUT', '/api/workspace', { state: {} }),
      httpRequest('PATCH', '/api/workspace', { trees: [] }),
      httpRequest('POST', '/api/media', {}),
      httpRequest('DELETE', '/api/community/shares/' + 'b'.repeat(24) + '/favorite'),
      httpRequest('PUT', '/api/community/follows/someone'),
      httpRequest('POST', '/api/feedback', { body: '의견' }),
      httpRequest('POST', '/api/community/shares/' + 'b'.repeat(24) + '/report', { reason: '신고' })
    ]) {
      const error = await blockedAt(guard, request);
      assert.ok(isRestricted(error), who + ' ' + request.method + ' ' + request.path + ' 는 정지 중 막힌다');
      assert.equal(error.details.action, 'suspended');
    }
    for (const request of [
      httpRequest('GET', '/api/workspace'),
      httpRequest('GET', '/api/community/my-news'),
      httpRequest('GET', '/api/community/me/sanction'),
      httpRequest('POST', '/api/community/me/sanction/appeal', { body: '다시 봐 주세요' })
    ]) assert.equal(await blockedAt(guard, request), null, who + ' ' + request.method + ' ' + request.path + ' 는 열려 있다');
  }
  // 쓰기 제한은 지금처럼 공개 쓰기만 막는다 — 내 비공개 기록 저장은 된다.
  await d.community.liftSanction(adminPrincipal, 'bob', {});
  await d.community.sanctionMember(adminPrincipal, 'bob', { kind: 'restrict_write' });
  assert.equal(await blockedAt(guardFor(d, 'bob'), httpRequest('PUT', '/api/workspace', { state: {} })), null);
  // 정지가 끝나면 다시 저장된다.
  clockMs += 31 * DAY;
  assert.equal(await blockedAt(guardFor(d, 'alice'), httpRequest('PUT', '/api/workspace', { state: {} })) !== null, true, '영구 정지는 끝나지 않는다');
});

// ─────────────────────────────────────────────────────────────────────────────
// #2351 묶음 B: 정지 회원의 본인 읽기와 강제 탈퇴 해제 시 복원을 고정한다.
test('#2351 보완: 정지 회원은 로그인되고 본인 트리를 읽지만 쓰기는 막히고 공개는 숨겨진다', async () => {
  const d = await setup();
  await d.community.sanctionMember(adminPrincipal, 'alice', { kind: 'suspend', reason: '운영 정책 위반' });
  // 로그인 경계: 읽기·본인 기록은 열리고 쓰기 경로만 막힌다.
  const guard = guardFor(d, 'alice');
  assert.equal(await blockedAt(guard, httpRequest('GET', '/api/workspace')), null, '본인 기록 읽기는 열린다');
  assert.equal(await blockedAt(guard, httpRequest('GET', '/api/community/me/sanction')), null, '내 제재 조회는 열린다');
  const blockedWrite = await blockedAt(guard, httpRequest('PUT', '/api/workspace', { state: {} }));
  assert.ok(isRestricted(blockedWrite), '본인 기록 쓰기는 막힌다');
  // 본인 트리 문서와 주인 응답은 그대로 읽힌다(공개 응답과 별개).
  const stored = await d.workspaceRepo.load({ productId: PRODUCT, subjectId: 'alice' });
  assert.ok(stored?.doc?.trees?.some(tree => tree.id === d.tree.id), '본인 트리 문서를 읽을 수 있다');
  const own = await d.shares.getTreeVisibility('alice', d.tree.id);
  assert.equal(own.moderationHidden, true, '정지 중에도 주인 화면에는 운영 숨김으로 표시된다(숨김 판정에 정지 포함)');
  // 공개는 여전히 막혀 있다.
  await assert.rejects(() => d.shares.read(d.share.shareId, {}), error => error.status === 404);
  await assert.rejects(() => d.community.favorite('alice', d.bobShare.shareId, true), isRestricted);
  // 남의 쪽에서도 정지 회원의 트리는 담기·댓글 대상이 아니다.
  await assert.rejects(() => d.community.favorite('bob', d.share.shareId, true), error => error.status === 404, '정지 회원 트리에는 담을 수 없다');
  await assert.rejects(() => d.community.comment('bob', d.share.shareId, '응원해요', key()), error => error.status === 404, '정지 회원 트리에는 댓글을 달 수 없다');
});

test('#2351 보완: 강제 탈퇴를 풀면 공개 트리·댓글이 그대로 돌아온다', async () => {
  const d = await setup();
  await d.community.comment('alice', d.bobShare.shareId, '남긴 댓글', key());
  await d.community.sanctionMember(adminPrincipal, 'alice', { kind: 'force_withdraw', reason: '심각한 위반' });
  await assert.rejects(() => d.shares.read(d.share.shareId, {}), error => error.status === 404, '강제 탈퇴 직후 공개 트리는 막힌다');
  assert.ok(!(await d.community.commentsPage(d.bobShare.shareId, null)).comments.some(row => row.body === '남긴 댓글'), '댓글도 즉시 빠진다');
  await d.community.liftSanction(adminPrincipal, 'alice', { reason: '이의 받아들임' });
  const restored = await d.shares.read(d.share.shareId, {});
  assert.equal(restored.tree.moments.length, 3, '풀면 공개 트리가 돌아온다');
  assert.ok((await d.community.commentsPage(d.bobShare.shareId, null)).comments.some(row => row.body === '남긴 댓글'), '풀면 댓글도 돌아온다');
});
