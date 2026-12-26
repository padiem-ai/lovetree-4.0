import test from 'node:test';
import assert from 'node:assert/strict';
import { createTree, addMoment } from '../src/domain.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryShareRepo } from '../server/testing/memory-share-repo.js';
import { createMemoryCommunityRepo } from '../server/testing/memory-community-repo.js';
import { createCommunityService, createCommunityHandler } from '../server/community-service.js';
import { createMomentCommunityService } from '../server/moment-community-service.js';
import { createCommunityRepo } from '../server/db/community-postgres.js';
import { createMomentCommunityRepo } from '../server/db/moment-community-postgres.js';
import { createProxy } from '../functions/_lib/proxy.js';
import { createDiscoverProjectionRepo } from '../server/db/discover-projection-postgres.js';
import { createShareService } from '../server/share-service.js';
import { ApiError } from '../server/errors.js';
import { AI_MODERATION_ACTOR, createAutoModerator, shouldStartAiModeration } from '../server/ai-auto-moderation.js';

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
  const admin = { roleFor: async ({ subjectId }) => subjectId === 'admin' ? 'admin' : (subjectId === 'tester1' ? 'tester' : (subjectId === 'ai1' ? 'ai_customer' : null)) };
  const communityRepo = createMemoryCommunityRepo({ now: extra.now || (() => CLOCK), roleFor: admin.roleFor });
  communityRepo.seedShares([share]);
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

test('#3135 중계는 트리 댓글 신고와 개인 가림에 맞는 요청만 전달한다', async () => {
  const report = '/api/community/shares/ssssssssssssssssssssssss/comments/comment-1/report';
  const hide = '/api/community/me/viewer-hides/comment/comment-1';
  const env = { LOVETREE_API_ORIGIN: 'https://api.lovetree.example' };
  for (const [path, method] of [[report, 'POST'], [hide, 'PUT'], [hide, 'DELETE'], [report, 'GET'], [hide, 'POST']]) {
    const calls = [];
    const proxy = createProxy({ fetcher: async (url, init) => {
      calls.push([url, init.method, init.headers.get('cookie'), init.body ? await new Response(init.body).text() : null]);
      return Response.json({});
    } });
    const body = method === 'POST' ? JSON.stringify({ reason: '신고 사유' }) : method === 'PUT' ? '{}' : null;
    const headers = new Headers({ 'content-type': 'application/json' });
    headers.set('cookie', 'session=fixture');
    const request = new Request('https://lovetree.example' + path, { method, headers, body });
    const response = await proxy({ request, env });
    const allowed = path === report ? method === 'POST' : method === 'PUT' || method === 'DELETE';
    assert.equal(response.status, allowed ? 200 : 405);
    assert.deepEqual(calls, allowed ? [[env.LOVETREE_API_ORIGIN + path, method, 'session=fixture', body]] : []);
  }
});

test('신고 댓글 활동 시각은 트리 댓글을 숨긴 거래에서 둘러보기와 주간 순위에 함께 반영한다', async () => {
  const report = { report_id: 'report-2351', comment_id: 'comment-2351', share_id: 'share-2351' };
  async function hide(kind, { changed = true, unchangedStatus = 'hidden', failRefresh = false } = {}) {
    const events = [];
    const client = {
      release() { events.push('release'); },
      async query(text, args) {
        const sql = text.trim().replace(/\s+/g, ' ');
        if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(sql)) events.push(sql);
        else if (sql.includes('FOR UPDATE OF c')) {
          assert.deepEqual(args, [PRODUCT, report.report_id]);
          events.push('lock-comment');
        } else if (sql.startsWith('UPDATE lovetree_community_reports')) {
          events.push('report');
          return { rows: [{ ...report, status: args[2], resolved_at: CLOCK }], rowCount: 1 };
        } else if (sql.startsWith('UPDATE lovetree_community_comments')) {
          assert.match(sql, /SET status='hidden'.*status='visible'/);
          if (sql.includes('FROM lovetree_community_reports')) {
            assert.deepEqual(args, [PRODUCT, report.report_id]);
            assert.match(sql, /r\.product_id=\$1 AND r\.report_id=\$2 AND c\.product_id=r\.product_id AND c\.comment_id=r\.comment_id/);
          } else assert.deepEqual(args, [PRODUCT, report.comment_id]);
          events.push('hide');
          const comment = { comment_id: report.comment_id, share_id: report.share_id, target_kind: kind };
          const fields = sql.split('RETURNING ')[1];
          const row = Object.fromEntries(Object.entries(comment).filter(([key]) => fields.includes(key)));
          return { rows: changed ? [row] : [], rowCount: changed ? 1 : 0 };
        } else if (sql.startsWith('SELECT status FROM lovetree_community_comments')) {
          assert.deepEqual(args, [PRODUCT, report.comment_id]);
          assert.equal(changed, false);
          return { rows: [{ status: unchangedStatus }], rowCount: 1 };
        } else if (sql.startsWith('INSERT INTO lovetree_community_moderation_audit')) {
          events.push(sql.includes("'hide_comment'") ? 'audit-comment' : 'audit-report');
        } else if (sql.includes('to_regclass')) {
          return { rows: [{ available: true }] };
        } else if (sql.includes('pg_advisory_xact_lock')) {
          assert.deepEqual(args, [PRODUCT]);
          events.push('lock-projection');
        } else if (sql.includes('UPDATE lovetree_discover_projection')) {
          assert.deepEqual(args, [PRODUCT, [report.share_id]]);
          assert.match(sql, /activity_at=COALESCE\(\(SELECT max\(created_at\).*target_kind='tree'.*status='visible'\), p.created_at\)/);
          assert.match(sql, /UPDATE lovetree_discover_week_rank r SET activity_at=c.activity_at FROM changed c/);
          events.push('refresh');
          if (failRefresh) throw new Error('refresh failed');
        } else assert.fail(sql);
        return { rows: [], rowCount: 1 };
      }
    };
    const pool = {
      async connect() { events.push('connect'); return client; },
      async query(sql, args) {
        assert.match(sql, /^SELECT \* FROM lovetree_community_reports/);
        assert.deepEqual(args, [PRODUCT, report.report_id]);
        return { rows: [report] };
      }
    };
    const discoverProjection = createDiscoverProjectionRepo(pool, { onCommitted: () => events.push('invalidate') });
    const communityRepo = createMomentCommunityRepo(createCommunityRepo(pool, { discoverProjection }), pool);
    const service = createCommunityService({ communityRepo, productId: PRODUCT, admin: { roleFor: async () => 'admin' } });
    const result = service.moderate(adminPrincipal, report.report_id, { status: 'resolved', visibility: 'hidden' });
    if (failRefresh) await assert.rejects(result, /refresh failed/);
    else if (unchangedStatus === 'deleted') assert.deepEqual(await result, { id: report.report_id, status: 'resolved', hidden: false, resolvedAt: CLOCK });
    else assert.deepEqual(await result, { id: report.report_id, status: 'resolved', hidden: true, resolvedAt: CLOCK });
    return events;
  }

  const start = ['connect', 'BEGIN', 'lock-comment'];
  const tree = [...start, 'hide', 'lock-projection', 'report', 'audit-report', 'audit-comment', 'refresh'];
  const committed = await hide('tree');
  assert.ok(committed.includes('refresh'), `활동 시각 갱신 누락: ${committed.join(' → ')}`);
  assert.deepEqual(committed, [...tree, 'COMMIT', 'invalidate', 'release']);
  assert.deepEqual(await hide('tree', { failRefresh: true }), [...tree, 'ROLLBACK', 'release']);
  assert.deepEqual(await hide('moment'), [...start, 'hide', 'report', 'audit-report', 'audit-comment', 'COMMIT', 'release']);
  assert.deepEqual(await hide('tree', { changed: false }), [...start, 'hide', 'report', 'audit-report', 'COMMIT', 'release']);
  assert.deepEqual(await hide('tree', { changed: false, unchangedStatus: 'deleted' }), [...start, 'hide', 'report', 'audit-report', 'COMMIT', 'release']);
});

test('#3349 메모리: 이미 가렸거나 삭제된 댓글은 상태를 유지하고 신고 처리만 기록한다', async () => {
  for (const [status, hidden] of [['hidden', true], ['deleted', false]]) {
    const { community, communityRepo, share: { shareId } } = await setup();
    const comment = await community.comment('carol', shareId, '신고 대상 댓글', 'comment-3349');
    const report = await community.reportTreeComment('bob', shareId, comment.id, '댓글 신고', 'report-3349');
    const target = { productId: PRODUCT, commentId: comment.id };
    await communityRepo.deleteComment({ ...target, subjectId: hidden ? 'admin' : 'carol', admin: hidden });
    assert.equal((await communityRepo.getComment(target)).status, status);
    const start = communityRepo.auditRows().length;
    const result = await community.moderate(adminPrincipal, report.id, { status: 'resolved', visibility: 'hidden' });
    assert.deepEqual(result, { id: report.id, status: 'resolved', hidden, resolvedAt: CLOCK });
    assert.equal((await communityRepo.getComment(target)).status, status);
    const audits = communityRepo.auditRows().slice(start);
    assert.deepEqual(audits.map(row => [row.targetType, row.targetId, row.action]), [['report', report.id, 'resolved']]);
  }
});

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

test('#3135 자기 트리 신고는 순간 신고와 같은 방식으로 거절한다', async () => {
 const d = await setup();
 await assert.rejects(() => d.community.report('alice', d.share.shareId, '내 트리 신고', 'key-own-tree-3135'),
  error => error.status === 400 && error.code === 'cannot_report_own_tree');
 const other = await d.community.report('bob', d.share.shareId, '남의 트리 신고', 'key-other-tree-3135');
 assert.equal(other.status, 'open');
 assert.equal((await d.community.reports(adminPrincipal)).filter(r => r.shareId === d.share.shareId && !r.momentId && !r.commentId).length, 1, '내 신고는 저장되지 않고 남의 신고만 남는다');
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

test('#2351 묶음 C 이유 선택지 코드+설명을 저장하고 운영센터 목록에 코드·설명이 보이며 옛 자유 글도 그대로 읽힌다', async () => {
  const d = await setup();
  const target = d.tree.moments[1];
  // 선택지+설명: 기존 reason 칸에 코드와 설명이 함께 저장된다.
  const coded = await d.community.reportMoment('bob', d.share.shareId, target.id, { code: 'spam', detail: '광고 링크가 반복돼요' }, 'key-code-2351c');
  assert.equal(coded.status, 'open');
  const reports1 = await d.community.reports(adminPrincipal);
  const listedCoded = reports1.find(r => r.id === coded.id);
  assert.equal(listedCoded.reportReasonCode, 'spam');
  assert.equal(listedCoded.reportReasonDetail, '광고 링크가 반복돼요');
  assert.ok(listedCoded.reason.startsWith('moment-report:v1:spam'), '옛 reason 칸 모양으로 저장');
  // 기타는 설명 필수, 나머지는 설명이 없어도 된다.
  await assert.rejects(() => d.community.reportMoment('carol', d.share.shareId, target.id, { code: 'other', detail: '   ' }, 'key-other-empty'),
    error => error.status === 400 && error.code === 'report_reason_required');
  const other = await d.community.reportMoment('carol', d.share.shareId, target.id, { code: 'other', detail: '직접 설명' }, 'key-other-ok');
  assert.equal(other.status, 'open');
  const bare = await d.community.reportMoment('dave', d.share.shareId, target.id, { code: 'copyright' }, 'key-bare-copyright');
  assert.equal(bare.status, 'open');
  // 모르는 코드는 받지 않는다.
  await assert.rejects(() => d.community.reportMoment('bob', d.share.shareId, target.id, { code: 'bogus', detail: 'x' }, 'key-bogus-code'),
    error => error.status === 400 && error.code === 'report_reason_invalid');
  // 핸들러도 같은 객체를 받는다.
  const viaHandler = await call(d.handler, 'POST', `/api/community/shares/${d.share.shareId}/moments/${target.id}/report`, { account: 'erin', body: { reason: { code: 'privacy', detail: '이메일이 보여요' } } });
  assert.equal(viaHandler.status, 201);
  // 옛 자유 글 신고는 코드 없이 그대로 읽힌다.
  const legacy = await d.community.reportMoment('frank', d.share.shareId, target.id, '옛 방식 자유 글 신고', 'key-legacy-free');
  const reports2 = await d.community.reports(adminPrincipal);
  const listedLegacy = reports2.find(r => r.id === legacy.id);
  assert.equal(listedLegacy.reason, '옛 방식 자유 글 신고');
  assert.equal(listedLegacy.reportReasonCode, undefined);
  assert.equal(reports2.find(r => r.id === other.id).reportReasonDetail, '직접 설명');
  assert.equal(reports2.find(r => r.id === bare.id).reportReasonDetail, '');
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

test('#3135 트리 댓글을 신고하면 그 댓글만 가리고 되돌린다', async () => {
  const { community, handler, communityRepo, share, tree } = await setup();
  const productId = PRODUCT, shareId = share.shareId;
  const create = commentId => communityRepo.createComment({ productId, shareId, commentId, subjectId: 'carol',
    body: '댓글 ' + commentId, clientKey: commentId, targetKind: 'tree' });
  const a = await create('one'), b = await create('two');
  await communityRepo.createMomentComment({ productId, shareId, commentId: 'other', subjectId: 'carol',
    body: '순간 댓글', clientKey: 'other', momentId: tree.moments[0].id, targetKind: 'moment' });
  const send = (account, id, address = shareId) => call(handler, 'POST',
    `/api/community/shares/${address}/comments/${id}/report`, { account, body: { reason: 'spam' } });
  assert.equal((await send(null, a.id)).status, 401);
  assert.equal((await send('bob', a.id, 'x'.repeat(24))).status, 404);
  assert.equal((await send('bob', 'other')).status, 404);
  assert.equal((await send('carol', a.id)).status, 400);
  assert.equal(communityRepo.inspect().reports.length, 0);
  const response = await send('alice', a.id);
  assert.equal(response.status, 201);
  assert.equal((await send('alice', a.id)).body.report.id, response.body.report.id);
  assert.equal((await send('alice', b.id)).status, 409);
  const reports = await community.reports(adminPrincipal);
  assert.deepEqual(reports.map(r => [r.targetKind, r.commentId, r.shareId]), [['comment', a.id, shareId]]);
  const state = async () => Promise.all([a, b].map(async c => (await communityRepo.getComment({ productId, commentId: c.id })).status));
  await community.moderate(adminPrincipal, reports[0].id, { status: 'resolved', visibility: 'hidden' });
  assert.deepEqual(await state(), ['hidden', 'visible']);
  assert.equal((await send('bob', a.id)).status, 404);
  assert.deepEqual(communityRepo.inspect().hiddenShares, []);
  assert.deepEqual(communityRepo.inspect().hiddenMoments, []);
  await community.moderate(adminPrincipal, reports[0].id, { status: 'dismissed', visibility: 'visible' });
  assert.deepEqual(await state(), ['visible', 'visible']);
});

for (const [label, hide] of [
  ['주인이 신고자를 차단', d => d.communityRepo.blockOwner({ productId: PRODUCT, blockerSubjectId: 'alice', blockedSubjectId: 'bob' })],
  ['신고자가 주인을 차단', d => d.communityRepo.blockOwner({ productId: PRODUCT, blockerSubjectId: 'bob', blockedSubjectId: 'alice' })],
  ['공유 취소', d => d.shareRepo.revoke({ productId: PRODUCT, subjectId: 'alice', shareId: d.share.shareId })],
  ['공유 가림', d => d.communityRepo.setShareHidden({ productId: PRODUCT, shareId: d.share.shareId, actorSubjectId: 'admin', hidden: true })],
  ['댓글 가림', (d, parent, reply) => d.communityRepo.deleteComment({ productId: PRODUCT, commentId: reply.id, subjectId: 'admin', admin: true })],
  ['개인 가림', (d, parent, reply) => d.community.setViewerHide('bob', 'comment', reply.id)],
  ['원댓글 가림', (d, parent) => d.communityRepo.deleteComment({ productId: PRODUCT, commentId: parent.id, subjectId: 'admin', admin: true })],
  ['원댓글 작성자가 신고자를 차단', d => d.communityRepo.blockOwner({ productId: PRODUCT, blockerSubjectId: 'dave', blockedSubjectId: 'bob' })]
]) {
  test(`#3135 트리 댓글 신고에서 볼 수 없는 답글과 없는 댓글은 같은 404: ${label}`, async () => {
    const d = await setup();
    const { shareId } = d.share;
    const path = `/api/community/shares/${shareId}/comments`;
    const parent = await d.community.comment('dave', shareId, '원댓글', 'first');
    const reply = await d.community.comment('carol', shareId, '신고 대상 답글', 'reply', parent.id);
    const visible = async () => {
      const out = await call(d.handler, 'GET', path, { account: 'bob' });
      return out.body.comments?.some(c => c.id === reply.id && c.body === reply.body) ?? false;
    };
    assert.equal(await visible(), true);
    await hide(d, parent, reply);
    assert.equal(await visible(), false);
    const send = id => call(d.handler, 'POST', `${path}/${id}/report`, { account: 'bob', body: { reason: 'spam' } });
    const missing = await send('missing-comment');
    assert.equal(missing.status, 404);
    assert.deepEqual(missing.body.error, { code: 'comment_not_found', message: '댓글을 찾을 수 없어요.' });
    const denied = await send(reply.id);
    assert.deepEqual([denied.status, denied.body], [missing.status, missing.body]);
    assert.deepEqual(d.communityRepo.inspect().reports, []);
  });
}

test('#3135 지운 원댓글의 자리에 보이는 답글은 첫 쪽 밖에서도 신고할 수 있다', async () => {
  const { community, communityRepo, handler, share: { shareId } } = await setup();
  const parent = await community.comment('dave', shareId, '원댓글', 'first');
  const reply = await community.comment('carol', shareId, '남은 답글', 'reply', parent.id);
  await communityRepo.deleteComment({ productId: PRODUCT, commentId: parent.id, subjectId: 'dave' });
  for (let i = 0; i < 50; i++) {
    await communityRepo.createComment({ productId: PRODUCT, shareId, commentId: 'z' + i, subjectId: 'dave', body: '뒤의 댓글', clientKey: 'z' + i });
  }
  const first = await community.commentsPage(shareId, 'bob');
  assert.equal(first.comments.some(c => c.id === reply.id), false);
  const next = await community.commentsPage(shareId, 'bob', { before: first.nextBefore });
  assert.ok(next.comments.some(c => c.id === reply.id && c.body === reply.body));
  const out = await call(handler, 'POST', `/api/community/shares/${shareId}/comments/${reply.id}/report`, { account: 'bob', body: { reason: 'spam' } });
  assert.equal(out.status, 201);
  assert.deepEqual(communityRepo.inspect().reports.map(r => r.commentId), [reply.id]);
});

for (const [label, author, hide] of [
  ['신고자가 작성자를 차단', 'carol', d => d.communityRepo.blockOwner({ productId: PRODUCT, blockerSubjectId: 'bob', blockedSubjectId: 'carol' })],
  ['작성자가 신고자를 차단', 'carol', d => d.communityRepo.blockOwner({ productId: PRODUCT, blockerSubjectId: 'carol', blockedSubjectId: 'bob' })],
  ['작성자 정지', 'carol', d => d.communityRepo.applySanction({ productId: PRODUCT, subjectId: 'carol', kind: 'suspend',
    endsAt: '2026-12-01T00:00:00.000Z', actorSubjectId: 'admin' })],
  ['작성자 탈퇴 대기', 'carol', d => d.communityRepo.setPendingDeletion({ productId: PRODUCT, subjectId: 'carol', pending: true })],
  ['주인이 AI 댓글 숨김', 'ai1', d => d.community.setAiReactionSettings(d.share.subjectId, { scope: 'no_comments' })]
]) {
  test(`#3135 트리 댓글 신고는 작성자가 보이지 않으면 없는 댓글과 같다: ${label}`, async () => {
    const d = await setup();
    const path = `/api/community/shares/${d.share.shareId}/comments`;
    const target = await d.community.comment(author, d.share.shareId, '신고 대상 ' + label, 'target-comment');
    const sibling = await d.community.comment('dave', d.share.shareId, '다른 댓글', 'sibling-comment');
    const read = () => d.communityRepo.getComment({ productId: PRODUCT, commentId: target.id });
    const before = await read();
    const list = async () => {
      const response = await call(d.handler, 'GET', path, { account: 'bob' });
      assert.equal(response.status, 200);
      return response.body.comments;
    };
    assert.ok((await list()).some(c => c.id === target.id && c.body === target.body));
    await hide(d);
    assert.deepEqual((await list()).map(c => c.id), [sibling.id]);
    const send = id => call(d.handler, 'POST', `${path}/${id}/report`, { account: 'bob', body: { reason: 'spam' } });
    const missing = await send('missing-comment');
    assert.equal(missing.body.error.code, 'comment_not_found');
    const denied = await send(target.id);
    assert.equal(denied.status, 404);
    assert.deepEqual(denied.body, missing.body);
    assert.deepEqual(d.communityRepo.inspect().reports, []);
    assert.deepEqual(await read(), before);
    assert.equal((await send(sibling.id)).status, 201);
    assert.deepEqual(d.communityRepo.inspect().reports.map(r => r.commentId), [sibling.id]);
  });
}

test('#3135 트리와 댓글을 처리한 까닭은 처리 기록에만 남고 신고자가 적은 글은 그대로다', async () => {
  const d = await setup();
  const shareId = d.share.shareId;
  const momentId = d.tree.moments[0].id;
  const commentId = 'comment-reason';
  await d.communityRepo.createMomentComment({
    productId: PRODUCT, shareId, momentId, commentId, targetKind: 'moment',
    subjectId: 'carol', body: '댓글', clientKey: 'make-comment'
  });
  const comment = await d.communityRepo.createReport({
    productId: PRODUCT, shareId, commentId, reportId: 'report-comment',
    subjectId: 'bob', reason: '신고 글', clientKey: 'report-comment'
  });
  const tree = await d.community.report('bob', shareId, '신고 글', 'report-tree');
  for (const [report, target] of [[tree, 'share'], [comment, 'comment']]) {
    const start = d.communityRepo.auditRows().length;
    const act = (status, visibility, reason) => d.community.moderate(adminPrincipal, report.id, { status, visibility, reason });
    assert.equal((await act('resolved', 'hidden', ' 검토 내용 ')).hidden, true);
    assert.equal((await act('dismissed', 'visible', ' 다시 확인 ')).hidden, false);
    const rows = d.communityRepo.auditRows().slice(start);
    assert.equal(rows.length, 4);
    for (const [action, reason] of [['resolved', '검토 내용'], ['hide_' + target, '검토 내용'],
      ['dismissed', '다시 확인'], ['restore_' + target, '다시 확인']]) {
      assert.equal(rows.find(row => row.action === action)?.reason, reason, target + ' ' + action);
    }
    const listed = (await d.community.reports(adminPrincipal)).find(row => row.id === report.id);
    assert.equal(listed.reason, '신고 글');
  }
});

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

async function aiSetup({ judge, clock } = {}) {
  const stamp = clock || sharedClock();
  const base = await setup({ now: stamp.now });
  let n = 0;
  const moderator = createAutoModerator({
    communityRepo: base.communityRepo, shareRepo: base.shareRepo, workspaceRepo: base.workspaceRepo,
    productId: PRODUCT, enabled: true, autoHide: true, judge, dailyLimit: 20, maxConcurrent: 1, now: stamp.now,
    makeId: () => 'attempt' + String(++n).padStart(8, '0')
  });
  let idn = 0;
  const admin = { roleFor: async ({ subjectId }) => subjectId === 'admin' ? 'admin' : null };
  const community = createCommunityService({
    communityRepo: base.communityRepo, shareRepo: base.shareRepo, workspaceRepo: base.workspaceRepo,
    productId: PRODUCT, admin, makeId: () => 'r' + String(++idn).padStart(23, '0'), now: () => Date.parse(stamp.now()), autoModeration: moderator
  });
  const moments = createMomentCommunityService({
    communityRepo: base.communityRepo, shareRepo: base.shareRepo, workspaceRepo: base.workspaceRepo,
    productId: PRODUCT, admin, makeId: () => 'm' + String(++idn).padStart(23, '0'), now: () => Date.parse(stamp.now()), autoModeration: moderator
  });
  return { ...base, clock: stamp, moderator, community, moments };
}

test('#2351 4단계 같은 해시의 완료 판단은 신고로도 다시 부르지 않고 실패·사람 처리 뒤 신고는 다시 판단한다', () => {
  const hash = 'a'.repeat(64);
  const ai = { actorSubjectId: AI_MODERATION_ACTOR };
  const human = { actorSubjectId: 'admin' };
  const previous = (state, contentHash = hash) => ({ state, contentHash });
  for (const state of ['allow', 'review', 'hidden']) {
    assert.equal(shouldStartAiModeration({ latest: ai, previous: previous(state), contentHash: hash, trigger: 'report' }), false, state);
    assert.equal(shouldStartAiModeration({ latest: ai, previous: previous(state), contentHash: hash, trigger: 'publish' }), false, state);
  }
  assert.equal(shouldStartAiModeration({ latest: ai, previous: previous('error'), contentHash: hash, trigger: 'report' }), true);
  assert.equal(shouldStartAiModeration({ latest: ai, previous: previous('error'), contentHash: hash, trigger: 'publish' }), false);
  assert.equal(shouldStartAiModeration({ latest: human, previous: previous('allow'), contentHash: hash, trigger: 'report' }), true);
  assert.equal(shouldStartAiModeration({ latest: human, previous: previous('allow'), contentHash: hash, trigger: 'publish' }), false);
  assert.equal(shouldStartAiModeration({ latest: human, previous: previous('allow', 'b'.repeat(64)), contentHash: hash, trigger: 'publish' }), true);
  assert.equal(shouldStartAiModeration({ latest: human, previous: null, contentHash: hash, trigger: 'publish' }), true);
  assert.equal(shouldStartAiModeration({ latest: null, previous: null, contentHash: hash, trigger: 'publish' }), true);
});

test('#2351 4단계 실패 뒤 신고는 다시 판단하고 신고 이유·계정은 판단 요청에 넣지 않는다', async () => {
  const reason = '신고이유-유출금지-2351b';
  const { calls, judge } = scripted(() => ({ status: 'unavailable' }));
  const d = await aiSetup({ judge });
  const momentId = d.tree.moments[1].id;
  await d.moderator.reviewPublicTree(d.share.shareId);
  await d.moderator.waitForIdle();
  const afterPublish = calls.length;
  await d.moderator.reviewPublicTree(d.share.shareId);
  await d.moderator.waitForIdle();
  assert.equal(calls.length, afterPublish, '실패 뒤 저장 이벤트는 다시 부르지 않는다');
  await d.community.report('bob', d.share.shareId, reason, 'key-report-share-2351b');
  await d.community.reportMoment('carol', d.share.shareId, momentId, reason, 'key-report-moment-2351b');
  await d.moderator.waitForIdle();
  assert.equal(calls.length, afterPublish + 2);
  const retried = calls.slice(afterPublish);
  assert.deepEqual(retried.map(item => item.target.target_type).sort(), ['moment', 'share']);
  assert.equal(JSON.stringify(retried).includes(reason), false);
  assert.equal(JSON.stringify(retried).includes('bob'), false);
  assert.equal(JSON.stringify(retried).includes('carol'), false);
  assert.equal(JSON.stringify(retried).includes('@'), false);
});

test('#2351 4단계 허용·검토·숨김은 같은 내용 신고로 다시 부르지 않고 사람 확인 뒤 신고만 다시 판단한다', async () => {
  const { calls, judge } = scripted(payload => {
    if (payload.target.text.includes('둘째')) return { status: 'ok', decision: { target_id: payload.target.target_id, verdict: 'review', category: 'hate', confidence: 0.99 } };
    return allowDecision(payload);
  });
  const d = await aiSetup({ judge });
  const momentId = d.tree.moments[1].id;
  await d.moderator.reviewPublicTree(d.share.shareId);
  await d.moderator.waitForIdle();
  const settled = calls.length;
  await d.community.reportMoment('bob', d.share.shareId, momentId, '같은 내용 신고', 'key-same-hash-2351b');
  await d.community.report('carol', d.share.shareId, '트리도 같은 내용', 'key-same-share-2351b');
  await d.moderator.waitForIdle();
  assert.equal(calls.length, settled, '완료된 같은 해시는 신고해도 다시 부르지 않는다');
  await d.community.resolveAiReview(adminPrincipal, 'moment', momentId, { action: 'keep', reason: '사람 확인' });
  await d.moderator.reviewPublicTree(d.share.shareId);
  await d.moderator.waitForIdle();
  assert.equal(calls.length, settled, '사람이 본 같은 내용은 저장만으로 다시 부르지 않는다');
  await d.community.reportMoment('bob', d.share.shareId, momentId, '사람 처리 뒤 신고', 'key-human-report-2351b');
  await d.moderator.waitForIdle();
  assert.equal(calls.length, settled + 1);
  assert.equal(calls.at(-1).target.target_id, momentId);
  assert.equal(JSON.stringify(calls.at(-1)).includes('사람 처리 뒤 신고'), false);
  const hidden = scripted(payload => {
    if (payload.target.target_type === 'moment') return { status: 'ok', decision: { target_id: payload.target.target_id, verdict: 'hide', category: 'spam', confidence: 0.99 } };
    return allowDecision(payload);
  });
  const gone = await aiSetup({ judge: hidden.judge });
  await gone.moderator.reviewPublicTree(gone.share.shareId);
  await gone.moderator.waitForIdle();
  const before = hidden.calls.length;
  assert.equal(gone.moderator.reviewReport({ shareId: gone.share.shareId, targetKind: 'moment', momentId: gone.tree.moments[0].id }), true);
  await gone.moderator.waitForIdle();
  assert.equal(hidden.calls.length, before, '이미 숨긴 대상은 신고가 와도 판단하지 않는다');
});

test('#2351 4단계 순간 댓글 신고도 실패 뒤에만 다시 판단하고 댓글 본문만 보낸다', async () => {
  const reason = '댓글신고-유출금지-2351b';
  let failed = 0;
  const { calls, judge } = scripted(payload => {
    if (payload.target.target_type === 'comment') {
      failed += 1;
      if (failed === 1) return { status: 'unavailable' };
    }
    return allowDecision(payload);
  });
  const d = await aiSetup({ judge });
  const momentId = d.tree.moments[0].id;
  const comment = await d.moments.comment('bob', d.share.shareId, momentId, '댓글 본문만 보낸다', 'key-moment-comment-2351b');
  await d.moderator.waitForIdle();
  assert.equal(calls.filter(item => item.target.target_type === 'comment').length, 1);
  assert.equal(calls.at(-1).target.text, '댓글 본문만 보낸다');
  assert.equal(calls.at(-1).target.url, '');
  assert.deepEqual(Object.keys(calls.at(-1)).sort(), ['locale', 'mode', 'policy_version', 'target']);
  await d.moments.comment('bob', d.share.shareId, momentId, '같은 키', 'key-moment-comment-2351b');
  await d.moderator.waitForIdle();
  assert.equal(calls.filter(item => item.target.target_type === 'comment').length, 1, '같은 저장 키는 다시 판단하지 않는다');
  await d.moments.reportComment('carol', d.share.shareId, momentId, comment.id, reason, 'key-comment-report-2351b');
  await d.moderator.waitForIdle();
  assert.equal(calls.filter(item => item.target.target_type === 'comment').length, 2);
  assert.equal(JSON.stringify(calls.at(-1)).includes(reason), false);
  assert.equal(JSON.stringify(calls.at(-1)).includes('carol'), false);
});

test('#3135 신고한 댓글은 신고한 사람의 안 보기 기록이 되고 그 사람에게만 빠지며 다시 보기는 가림만 푼다', async () => {
  const d = await setup();
  const momentId = d.tree.moments[0].id;
  const comment = await d.communityRepo.createMomentComment({
    productId: PRODUCT, commentId: 'comment-hide-3135', shareId: d.share.shareId, momentId,
    subjectId: 'carol', body: '가려질 댓글 내용입니다', clientKey: 'ck-hide-3135', targetKind: 'moment'
  });
  let id = 0;
  const moments = createMomentCommunityService({
    communityRepo: d.communityRepo, shareRepo: d.shareRepo, workspaceRepo: d.workspaceRepo,
    productId: PRODUCT, makeId: () => 'h' + String(++id).padStart(23, '0'), now: () => Date.UTC(2026, 10, 1)
  });
  const report = await moments.reportComment('bob', d.share.shareId, momentId, comment.id, 'spam', 'key-hide-report-3135');
  assert.equal(report.status, 'open');
  const hides = await d.communityRepo.listViewerHides({ productId: PRODUCT, subjectId: 'bob' });
  const hide = hides.find((row) => row.kind === 'comment' && row.id === comment.id);
  assert.ok(hide, '신고한 사람의 안 보기 기록이 생긴다');
  assert.match(hide.title, /가려질 댓글/, '무엇을 가렸는지 짧게 알아볼 수 있다');
  assert.equal((await moments.comments(d.share.shareId, momentId, 'bob')).some((row) => row.id === comment.id), false, '신고한 사람에게만 댓글이 빠진다');
  assert.equal((await moments.comments(d.share.shareId, momentId, 'carol')).some((row) => row.id === comment.id), true, '댓글을 쓴 사람에게는 그대로 보인다');
  assert.equal((await moments.comments(d.share.shareId, momentId, 'dave')).some((row) => row.id === comment.id), true, '다른 사람에게는 그대로 보인다');
  assert.equal((await moments.stats({ shareId: d.share.shareId, momentId, viewerSubjectId: 'bob' })).comments, 0, '신고한 사람의 댓글 수에서 빠진다');
  assert.equal((await moments.stats({ shareId: d.share.shareId, momentId, viewerSubjectId: 'dave' })).comments, 1, '다른 사람의 댓글 수는 그대로다');
  await d.community.removeViewerHide('bob', 'comment', comment.id);
  assert.equal((await moments.comments(d.share.shareId, momentId, 'bob')).some((row) => row.id === comment.id), true, '다시 보기는 가림만 푼다');
  assert.equal((await moments.stats({ shareId: d.share.shareId, momentId, viewerSubjectId: 'bob' })).comments, 1, '댓글 수도 다시 맞는다');
  const reports = await d.community.reports(adminPrincipal);
  assert.equal(reports.find((row) => row.id === report.id)?.status, 'open', '다시 보기는 신고 처리 상태를 바꾸지 않는다');
});

test('#3135 댓글 가림 제약이 옛 상태여도 신고는 성공하고 안 보기 기록 없이 지금처럼 목록에 남는다', async () => {
  const d = await setup();
  const momentId = d.tree.moments[0].id;
  const comment = await d.communityRepo.createMomentComment({
    productId: PRODUCT, commentId: 'comment-old-3135', shareId: d.share.shareId, momentId,
    subjectId: 'carol', body: '옛 제약에서도 신고할 댓글', clientKey: 'ck-old-3135', targetKind: 'moment'
  });
  const original = d.communityRepo.upsertViewerHide.bind(d.communityRepo);
  d.communityRepo.upsertViewerHide = async (input) => {
    if (input.kind === 'comment') {
      const error = new Error('check constraint lovetree_viewer_hides_kind_check');
      error.code = '23514';
      throw error;
    }
    return original(input);
  };
  let id = 0;
  const moments = createMomentCommunityService({
    communityRepo: d.communityRepo, shareRepo: d.shareRepo, workspaceRepo: d.workspaceRepo,
    productId: PRODUCT, makeId: () => 'o' + String(++id).padStart(23, '0'), now: () => Date.UTC(2026, 10, 1)
  });
  const report = await moments.reportComment('bob', d.share.shareId, momentId, comment.id, 'spam', 'key-old-constraint-3135');
  assert.equal(report.status, 'open', '제약이 옛 상태여도 신고는 성공한다');
  assert.equal((await d.community.reports(adminPrincipal)).filter((row) => row.id === report.id).length, 1, '신고 행은 남는다');
  assert.equal((await d.communityRepo.listViewerHides({ productId: PRODUCT, subjectId: 'bob' })).filter((row) => row.kind === 'comment').length, 0, '제약이 거절하면 안 보기 기록은 생기지 않는다');
  assert.equal((await moments.comments(d.share.shareId, momentId, 'bob')).some((row) => row.id === comment.id), true, '서버 댓글 목록에는 남아 화면이 이 탭에서만 가릴 수 있다');
});

test('메모리: 순간·댓글 신고 되돌리기는 직접 보이기와 같게 풀고, 삭제·제재·탈퇴 대기는 되살리지 않으며, 운영자만 처리 기록을 남긴다', async () => {
  const d = await setup();
  const moment = d.tree.moments[1];
  const momentReport = await d.community.reportMoment('bob', d.share.shareId, moment.id, '순간 신고', 'key-undo-moment');
  assert.equal((await d.community.moderate(adminPrincipal, momentReport.id, { status: 'resolved', visibility: 'hidden', reason: '가림' })).hidden, true);
  assert.ok(!(await d.shares.read(d.share.shareId, {})).tree.moments.some((m) => m.id === moment.id));
  await assert.rejects(() => d.community.moderate(principal('bob'), momentReport.id, { status: 'dismissed', visibility: 'visible', reason: '남의 처리' }), (error) => error.status === 403 && error.code === 'admin_forbidden');
  assert.ok(!(await d.shares.read(d.share.shareId, {})).tree.moments.some((m) => m.id === moment.id));
  assert.equal((await d.community.moderate(adminPrincipal, momentReport.id, { status: 'dismissed', visibility: 'visible', reason: '되돌림' })).hidden, false);
  assert.ok((await d.shares.read(d.share.shareId, {})).tree.moments.some((m) => m.id === moment.id));
  let audits = d.communityRepo.auditRows();
  assert.ok(audits.some((row) => row.action === 'restore_moment' && row.targetId === moment.id && row.actorSubjectId === 'admin' && row.reason === '되돌림'));
  assert.ok(audits.some((row) => row.action === 'dismissed' && row.reportId === momentReport.id && row.actorSubjectId === 'admin'));

  const momentId = d.tree.moments[0].id;
  const comment = await d.communityRepo.createMomentComment({ productId: PRODUCT, commentId: 'comment-undo-1', shareId: d.share.shareId, momentId, subjectId: 'carol', body: '되돌릴 댓글', clientKey: 'ck-undo-1', targetKind: 'moment' });
  const commentReport = await d.communityRepo.createReport({ productId: PRODUCT, reportId: 'report-undo-c1', shareId: d.share.shareId, subjectId: 'bob', reason: '댓글 신고', clientKey: 'key-undo-comment-1', commentId: comment.id });
  assert.equal((await d.community.moderate(adminPrincipal, commentReport.id, { status: 'resolved', visibility: 'hidden', reason: '가림' })).hidden, true);
  const listed = async () => d.communityRepo.listMomentComments({ productId: PRODUCT, shareId: d.share.shareId, momentId, viewerSubjectId: 'dave' });
  assert.equal((await listed()).some((row) => row.id === comment.id), false);
  await assert.rejects(() => d.community.moderate(principal('bob'), commentReport.id, { status: 'dismissed', visibility: 'visible', reason: '남의 처리' }), (error) => error.status === 403 && error.code === 'admin_forbidden');
  assert.equal((await listed()).some((row) => row.id === comment.id), false);
  assert.equal((await d.community.moderate(adminPrincipal, commentReport.id, { status: 'dismissed', visibility: 'visible', reason: '댓글 되돌림' })).hidden, false);
  assert.equal((await listed()).some((row) => row.id === comment.id), true);
  audits = d.communityRepo.auditRows();
  assert.ok(audits.some((row) => row.action === 'restore_comment' && row.targetId === comment.id && row.actorSubjectId === 'admin' && row.reason === '댓글 되돌림'));
  assert.ok(audits.some((row) => row.action === 'dismissed' && row.reportId === commentReport.id && row.actorSubjectId === 'admin'));

  const deleted = await d.communityRepo.createMomentComment({ productId: PRODUCT, commentId: 'comment-undo-2', shareId: d.share.shareId, momentId, subjectId: 'carol', body: '스스로 지운 댓글', clientKey: 'ck-undo-2', targetKind: 'moment' });
  const deletedReport = await d.communityRepo.createReport({ productId: PRODUCT, reportId: 'report-undo-c2', shareId: d.share.shareId, subjectId: 'bob', reason: '댓글 신고', clientKey: 'key-undo-comment-2', commentId: deleted.id });
  await d.communityRepo.deleteComment({ productId: PRODUCT, commentId: deleted.id, subjectId: 'carol' });
  await d.community.moderate(adminPrincipal, deletedReport.id, { status: 'dismissed', visibility: 'visible', reason: '되돌림' });
  assert.equal(d.communityRepo.inspect().comments.find((row) => row.id === deleted.id).status, 'deleted');
  assert.equal((await listed()).some((row) => row.id === deleted.id), false);

  const suspended = await d.communityRepo.createMomentComment({ productId: PRODUCT, commentId: 'comment-undo-3', shareId: d.share.shareId, momentId, subjectId: 'dave', body: '정지 회원 댓글', clientKey: 'ck-undo-3', targetKind: 'moment' });
  const suspendedReport = await d.communityRepo.createReport({ productId: PRODUCT, reportId: 'report-undo-c3', shareId: d.share.shareId, subjectId: 'bob', reason: '댓글 신고', clientKey: 'key-undo-comment-3', commentId: suspended.id });
  await d.community.moderate(adminPrincipal, suspendedReport.id, { status: 'resolved', visibility: 'hidden', reason: '가림' });
  await d.communityRepo.applySanction({ productId: PRODUCT, subjectId: 'dave', kind: 'suspend', reason: '정지', endsAt: '2099-01-01T00:00:00.000Z', actorSubjectId: 'admin' });
  await d.community.moderate(adminPrincipal, suspendedReport.id, { status: 'dismissed', visibility: 'visible', reason: '되돌림' });
  assert.equal((await listed()).some((row) => row.id === suspended.id), false);

  const pending = await d.communityRepo.createMomentComment({ productId: PRODUCT, commentId: 'comment-undo-4', shareId: d.share.shareId, momentId, subjectId: 'erin', body: '탈퇴 대기 댓글', clientKey: 'ck-undo-4', targetKind: 'moment' });
  const pendingReport = await d.communityRepo.createReport({ productId: PRODUCT, reportId: 'report-undo-c4', shareId: d.share.shareId, subjectId: 'bob', reason: '댓글 신고', clientKey: 'key-undo-comment-4', commentId: pending.id });
  await d.community.moderate(adminPrincipal, pendingReport.id, { status: 'resolved', visibility: 'hidden', reason: '가림' });
  d.communityRepo.setPendingDeletion({ productId: PRODUCT, subjectId: 'erin', pending: true });
  await d.community.moderate(adminPrincipal, pendingReport.id, { status: 'dismissed', visibility: 'visible', reason: '되돌림' });
  assert.equal((await listed()).some((row) => row.id === pending.id), false);
});
