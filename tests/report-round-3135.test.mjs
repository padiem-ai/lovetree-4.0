// #3135 신고 처리 한 바퀴: 회원이 신고할 수 있는 것마다 신고 → 운영 목록 → 가리기 → 회원 화면에서 사라짐 → 되살리기 → 다시 보임,
// 그리고 그냥 닫기 · 같은 신고 두 번 · 이미 없어진 것 신고 · 처리하는 사이 주인이 삭제함 · 처리 기록을 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTree, addMoment } from '../src/domain.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryV5TreeExtrasRepo } from '../server/testing/memory-v5-tree-extras-repo.js';
import { createMemoryShareRepo } from '../server/testing/memory-share-repo.js';
import { createMemoryCommunityRepo } from '../server/testing/memory-community-repo.js';
import { createMemoryV5StoryBooksRepo } from '../server/testing/memory-v5-story-books-repo.js';
import { createCommunityService, createCommunityHandler } from '../server/community-service.js';
import { createMomentCommunityService, createMomentCommunityHandler } from '../server/moment-community-service.js';
import { createV5StoryBookService } from '../server/v5-story-book-service.js';
import { ApiError } from '../server/errors.js';

const PRODUCT = 'lovetree-round';
const CLOCK = '2026-12-01T00:00:00.000Z';
const VIDEO = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const SHARE = 'shareRound0000000000001';
const principal = subjectId => ({ productId: PRODUCT, subjectId });
const noLimit = { rate: () => {} };
const admin = { roleFor: async ({ subjectId }) => subjectId === 'admin' ? 'admin' : null };

async function setup() {
  const workspaceRepo = createMemoryWorkspaceRepo();
  const workspace = createWorkspaceService({ repo: workspaceRepo, productId: PRODUCT });
  let tree = createTree({ subject: '윤슬', title: '첫 무대', note: '첫 마음', emotion: '설렘', date: '2026-12-01', url: VIDEO }, CLOCK);
  tree = addMoment(tree, { title: '둘째 무대', note: '둘째 마음', url: VIDEO, date: '2026-12-02' }, tree.moments[0].id, CLOCK);
  await workspace.write(principal('owner'), { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-round' });
  const shareRepo = createMemoryShareRepo();
  let share = await shareRepo.create({ productId: PRODUCT, shareId: SHARE, subjectId: 'owner', treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', momentCount: tree.moments.length });
  share = await shareRepo.setDiscoverable({ productId: PRODUCT, subjectId: 'owner', shareId: SHARE, discoverable: true });
  const extrasRepo = createMemoryV5TreeExtrasRepo();
  const storyBooksRepo = createMemoryV5StoryBooksRepo({ now: () => CLOCK });
  const communityRepo = createMemoryCommunityRepo({ now: () => CLOCK, roleFor: admin.roleFor });
  communityRepo.seedShares([share]);
  let n = 0;
  const makeId = () => 'r' + String(++n).padStart(23, '0');
  const now = () => Date.parse(CLOCK);
  const community = createCommunityService({ communityRepo, shareRepo, workspaceRepo, productId: PRODUCT, admin, makeId, now, rateLimiter: noLimit, storyBooksRepo });
  const moments = createMomentCommunityService({ communityRepo, shareRepo, workspaceRepo, productId: PRODUCT, admin, makeId, now, rateLimiter: noLimit });
  const story = createV5StoryBookService({ repo: storyBooksRepo, workspaceRepo, extrasRepo, communityRepo, productId: PRODUCT });
  const authenticate = async request => {
    const subjectId = request.headers?.account;
    if (!subjectId) throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.');
    return principal(subjectId);
  };
  const communityHandler = createCommunityHandler({ authenticate, service: community, productId: PRODUCT });
  const handler = createMomentCommunityHandler({ authenticate, service: moments, productId: PRODUCT, fallback: communityHandler });
  return { tree, workspaceRepo, workspace, extrasRepo, storyBooksRepo, shareRepo, share, communityRepo, community, moments, story, handler };
}

let seq = 0;
const call = (handle, method, path, { body, account, key, query } = {}) => handle({
  method, path, query: new URLSearchParams(query || ''),
  headers: { ...(account ? { account } : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...(key ? { 'idempotency-key': key } : {}) },
  body: body ? JSON.stringify(body) : ''
});
const key = () => 'round-key-' + String(++seq).padStart(5, '0');
const adminReports = async (d) => {
  const res = await call(d.handler, 'GET', '/api/community/admin/reports', { account: 'admin' });
  assert.equal(res.status, 200);
  return res.body.reports;
};
const moderate = (d, id, body) => call(d.handler, 'PATCH', '/api/community/admin/reports/' + id, { account: 'admin', body });

// ---------- 1. 트리 ----------
test('#3135 한 바퀴: 트리 신고 → 운영 목록 → 가리기 → 사라짐 → 되살리기 → 다시 보임', async () => {
  const d = await setup();
  const sent = await call(d.handler, 'POST', `/api/community/shares/${SHARE}/report`, { account: 'bob', key: key(), body: { reason: '트리 신고' } });
  assert.equal(sent.status, 201);
  const row = (await adminReports(d)).find(r => r.id === sent.body.report.id);
  assert.deepEqual([row.targetKind, row.shareId, row.reason, row.status, row.hidden], ['share', SHARE, '트리 신고', 'open', false]);
  const visible = async () => (await call(d.handler, 'GET', `/api/community/shares/${SHARE}/comments`, { account: 'bob' })).status;
  assert.equal(await visible(), 200);
  const hidden = await moderate(d, row.id, { status: 'resolved', visibility: 'hidden' });
  assert.equal(hidden.body.report.hidden, true);
  assert.equal(await visible(), 404);
  const restored = await moderate(d, row.id, { status: 'dismissed', visibility: 'visible' });
  assert.equal(restored.body.report.hidden, false);
  assert.equal(await visible(), 200);
  const audits = d.communityRepo.inspect().audits;
  assert.deepEqual(audits.map(a => a.action), ['resolved', 'hide_share', 'dismissed', 'restore_share']);
});

test('#3135 한 바퀴: 트리 신고 닫기 · 같은 신고 두 번 · 없어진 트리 · 처리 중 삭제 · 기록', async () => {
  const d = await setup();
  const k = key();
  const first = await call(d.handler, 'POST', `/api/community/shares/${SHARE}/report`, { account: 'bob', key: k, body: { reason: '두 번' } });
  const again = await call(d.handler, 'POST', `/api/community/shares/${SHARE}/report`, { account: 'bob', key: k, body: { reason: '두 번' } });
  assert.equal(first.status, 201); assert.equal(again.body.report.id, first.body.report.id);
  assert.equal((await adminReports(d)).filter(r => r.id === first.body.report.id).length, 1);
  const dismissed = await moderate(d, first.body.report.id, { status: 'dismissed', visibility: 'visible' });
  assert.deepEqual([dismissed.body.report.status, dismissed.body.report.hidden], ['dismissed', false]);
  assert.equal((await call(d.handler, 'GET', `/api/community/shares/${SHARE}/comments`, { account: 'bob' })).status, 200);
  // 처리하는 사이 주인이 공유를 닫아도 처리는 기록된다
  const second = await call(d.handler, 'POST', `/api/community/shares/${SHARE}/report`, { account: 'bob', key: key(), body: { reason: '처리 중 삭제' } });
  await d.shareRepo.revoke({ productId: PRODUCT, subjectId: 'owner', shareId: SHARE });
  const late = await moderate(d, second.body.report.id, { status: 'dismissed', visibility: 'visible' });
  assert.equal(late.status, 200);
  assert.equal((await adminReports(d)).find(r => r.id === second.body.report.id).status, 'dismissed');
  // 이미 없어진 트리
  const gone = await call(d.handler, 'POST', `/api/community/shares/${SHARE}/report`, { account: 'carol', key: key(), body: { reason: '없음' } });
  assert.equal(gone.status, 410);
  const audits = d.communityRepo.inspect().audits;
  assert.ok(audits.some(a => a.action === 'dismissed'));
});

// ---------- 2. 순간 ----------
test('#3135 한 바퀴: 순간 신고 → 운영 목록 → 가리기 → 사라짐 → 되살리기 → 다시 보임', async () => {
  const d = await setup(); const momentId = d.tree.moments[1].id;
  const sent = await call(d.handler, 'POST', `/api/community/shares/${SHARE}/moments/${momentId}/report`, { account: 'bob', key: key(), body: { reason: '순간 신고' } });
  assert.equal(sent.status, 201);
  const row = (await adminReports(d)).find(r => r.id === sent.body.report.id);
  assert.deepEqual([row.targetKind, row.shareId, row.momentId, row.reason, row.status, row.hidden], ['moment', SHARE, momentId, '순간 신고', 'open', false]);
  const visible = async () => { try { await d.moments.stats({ viewerSubjectId: 'bob', shareId: SHARE, momentId }); return 200; } catch (e) { return e.status; } };
  assert.equal(await visible(), 200);
  const hidden = await moderate(d, row.id, { status: 'resolved', visibility: 'hidden' });
  assert.equal(hidden.body.report.hidden, true);
  assert.equal(await visible(), 404);
  const restored = await moderate(d, row.id, { status: 'dismissed', visibility: 'visible' });
  assert.equal(restored.body.report.hidden, false);
  assert.equal(await visible(), 200);
  const audits = d.communityRepo.inspect().audits;
  assert.ok(audits.some(a => a.action === 'hide_moment'));
  assert.ok(audits.some(a => a.action === 'restore_moment'));
});

test('#3135 한 바퀴: 순간 신고 닫기 · 같은 신고 두 번 · 없어진 순간 · 처리 중 삭제 · 기록', async () => {
  const d = await setup(); const momentId = d.tree.moments[1].id;
  const k = key();
  const first = await call(d.handler, 'POST', `/api/community/shares/${SHARE}/moments/${momentId}/report`, { account: 'bob', key: k, body: { reason: '두 번' } });
  const again = await call(d.handler, 'POST', `/api/community/shares/${SHARE}/moments/${momentId}/report`, { account: 'bob', key: k, body: { reason: '두 번' } });
  assert.equal(first.status, 201); assert.equal(again.body.report.id, first.body.report.id);
  assert.equal((await adminReports(d)).filter(r => r.id === first.body.report.id).length, 1);
  const dismissed = await moderate(d, first.body.report.id, { status: 'dismissed', visibility: 'visible' });
  assert.deepEqual([dismissed.body.report.status, dismissed.body.report.hidden], ['dismissed', false]);
  const second = await call(d.handler, 'POST', `/api/community/shares/${SHARE}/moments/${momentId}/report`, { account: 'bob', key: key(), body: { reason: '처리 중 삭제' } });
  const doc = await d.workspaceRepo.load({ productId: PRODUCT, subjectId: 'owner' });
  await d.workspaceRepo.commit({ productId: PRODUCT, subjectId: 'owner', doc: { ...doc.doc, trees: doc.doc.trees.map(t => ({ ...t, moments: t.moments.filter(m => m.id !== momentId) })) }, expectedRevision: doc.revision, clientKey: 'remove-moment', requestHash: 'remove-moment' });
  const late = await moderate(d, second.body.report.id, { status: 'dismissed', visibility: 'visible' });
  assert.equal(late.status, 200);
  assert.equal((await adminReports(d)).find(r => r.id === second.body.report.id).status, 'dismissed');
  const gone = await call(d.handler, 'POST', `/api/community/shares/${SHARE}/moments/missing-moment/report`, { account: 'carol', key: key(), body: { reason: '없음' } });
  assert.equal(gone.status, 404);
});

// ---------- 3. 트리 댓글 ----------
test('#3135 한 바퀴: 트리 댓글 신고 → 운영 목록 → 가리기 → 사라짐 → 되살리기 → 다시 보임', async () => {
  const d = await setup();
  const written = await call(d.handler, 'POST', `/api/community/shares/${SHARE}/comments`, { account: 'carol', key: key(), body: { body: '신고할 댓글' } });
  assert.equal(written.status, 201); const commentId = written.body.comment.id;
  const sent = await call(d.handler, 'POST', `/api/community/shares/${SHARE}/comments/${commentId}/report`, { account: 'bob', key: key(), body: { reason: '댓글 신고' } });
  assert.equal(sent.status, 201);
  const row = (await adminReports(d)).find(r => r.id === sent.body.report.id);
  assert.deepEqual([row.targetKind, row.shareId, row.commentId, row.status, row.hidden], ['comment', SHARE, commentId, 'open', false]);
  const listed = async () => {
    const res = await call(d.handler, 'GET', `/api/community/shares/${SHARE}/comments`, { account: 'bob' });
    assert.equal(res.status, 200);
    return res.body.comments.some(c => c.id === commentId);
  };
  assert.equal(await listed(), true);
  const hidden = await moderate(d, row.id, { status: 'resolved', visibility: 'hidden' });
  assert.equal(hidden.body.report.hidden, true);
  assert.equal(await listed(), false);
  const restored = await moderate(d, row.id, { status: 'dismissed', visibility: 'visible' });
  assert.equal(restored.body.report.hidden, false);
  assert.equal(await listed(), true);
  const audits = d.communityRepo.inspect().audits;
  assert.ok(audits.some(a => a.action === 'hide_comment'));
  assert.ok(audits.some(a => a.action === 'restore_comment'));
});

test('#3135 한 바퀴: 트리 댓글 신고 닫기 · 같은 신고 두 번 · 없어진 댓글 · 처리 중 삭제 · 기록', async () => {
  const d = await setup();
  const written = await call(d.handler, 'POST', `/api/community/shares/${SHARE}/comments`, { account: 'carol', key: key(), body: { body: '신고할 댓글' } });
  const commentId = written.body.comment.id;
  const k = key();
  const first = await call(d.handler, 'POST', `/api/community/shares/${SHARE}/comments/${commentId}/report`, { account: 'bob', key: k, body: { reason: '두 번' } });
  const again = await call(d.handler, 'POST', `/api/community/shares/${SHARE}/comments/${commentId}/report`, { account: 'bob', key: k, body: { reason: '두 번' } });
  assert.equal(first.status, 201); assert.equal(again.body.report.id, first.body.report.id);
  const dismissed = await moderate(d, first.body.report.id, { status: 'dismissed', visibility: 'visible' });
  assert.deepEqual([dismissed.body.report.status, dismissed.body.report.hidden], ['dismissed', false]);
  const second = await call(d.handler, 'POST', `/api/community/shares/${SHARE}/comments/${commentId}/report`, { account: 'dave', key: key(), body: { reason: '처리 중 삭제' } });
  await d.communityRepo.deleteComment({ productId: PRODUCT, commentId, subjectId: 'carol' });
  const late = await moderate(d, second.body.report.id, { status: 'resolved', visibility: 'hidden' });
  assert.equal(late.status, 200);
  assert.equal((await adminReports(d)).find(r => r.id === second.body.report.id).status, 'resolved');
  const gone = await call(d.handler, 'POST', `/api/community/shares/${SHARE}/comments/missing-comment/report`, { account: 'erin', key: key(), body: { reason: '없음' } });
  assert.equal(gone.status, 404);
});

// ---------- 4. 순간 댓글 ----------
test('#3135 한 바퀴: 순간 댓글 신고 → 운영 목록 → 가리기 → 사라짐 → 되살리기 → 다시 보임', async () => {
  const d = await setup(); const momentId = d.tree.moments[1].id;
  const written = await call(d.handler, 'POST', `/api/community/shares/${SHARE}/moments/${momentId}/comments`, { account: 'carol', key: key(), body: { body: '순간 댓글' } });
  assert.equal(written.status, 201); const commentId = written.body.comment.id;
  const sent = await call(d.handler, 'POST', `/api/community/shares/${SHARE}/moments/${momentId}/comments/${commentId}/report`, { account: 'bob', key: key(), body: { reason: '순간 댓글 신고' } });
  assert.equal(sent.status, 201);
  const row = (await adminReports(d)).find(r => r.id === sent.body.report.id);
  assert.deepEqual([row.targetKind, row.shareId, row.commentId, row.status, row.hidden], ['comment', SHARE, commentId, 'open', false]);
  const listed = async () => {
    const res = await call(d.handler, 'GET', `/api/community/shares/${SHARE}/moments/${momentId}/comments`, { account: 'dave' });
    assert.equal(res.status, 200);
    return res.body.comments.some(c => c.id === commentId);
  };
  assert.equal(await listed(), true);
  const hidden = await moderate(d, row.id, { status: 'resolved', visibility: 'hidden' });
  assert.equal(hidden.body.report.hidden, true);
  assert.equal(await listed(), false);
  const restored = await moderate(d, row.id, { status: 'dismissed', visibility: 'visible' });
  assert.equal(restored.body.report.hidden, false);
  assert.equal(await listed(), true);
  const audits = d.communityRepo.inspect().audits;
  assert.ok(audits.some(a => a.action === 'hide_comment'));
  assert.ok(audits.some(a => a.action === 'restore_comment'));
});

test('#3135 한 바퀴: 순간 댓글 신고 닫기 · 같은 신고 두 번 · 없어진 댓글 · 처리 중 삭제 · 기록', async () => {
  const d = await setup(); const momentId = d.tree.moments[1].id;
  const written = await call(d.handler, 'POST', `/api/community/shares/${SHARE}/moments/${momentId}/comments`, { account: 'carol', key: key(), body: { body: '순간 댓글' } });
  const commentId = written.body.comment.id;
  const k = key();
  const first = await call(d.handler, 'POST', `/api/community/shares/${SHARE}/moments/${momentId}/comments/${commentId}/report`, { account: 'bob', key: k, body: { reason: '두 번' } });
  const again = await call(d.handler, 'POST', `/api/community/shares/${SHARE}/moments/${momentId}/comments/${commentId}/report`, { account: 'bob', key: k, body: { reason: '두 번' } });
  assert.equal(first.status, 201); assert.equal(again.body.report.id, first.body.report.id);
  const dismissed = await moderate(d, first.body.report.id, { status: 'dismissed', visibility: 'visible' });
  assert.deepEqual([dismissed.body.report.status, dismissed.body.report.hidden], ['dismissed', false]);
  const second = await call(d.handler, 'POST', `/api/community/shares/${SHARE}/moments/${momentId}/comments/${commentId}/report`, { account: 'dave', key: key(), body: { reason: '처리 중 삭제' } });
  await d.communityRepo.deleteComment({ productId: PRODUCT, commentId, subjectId: 'carol' });
  const late = await moderate(d, second.body.report.id, { status: 'resolved', visibility: 'hidden' });
  assert.equal(late.status, 200);
  assert.equal((await adminReports(d)).find(r => r.id === second.body.report.id).status, 'resolved');
  const gone = await call(d.handler, 'POST', `/api/community/shares/${SHARE}/moments/${momentId}/comments/missing-comment/report`, { account: 'erin', key: key(), body: { reason: '없음' } });
  assert.equal(gone.status, 404);
});

// ---------- 5. 이야기책 ----------
test('#3135 한 바퀴: 이야기책 신고 → 운영 목록 → 가리기 → 사라짐 → 되살리기 → 다시 보임', async () => {
  const d = await setup();
  const sentBook = await d.story.send({ subjectId: 'owner', body: { treeId: d.tree.id, momentIds: [d.tree.moments[0].id], memoIds: [d.tree.moments[0].id] } });
  const bookId = sentBook.book.bookId;
  const sent = await d.story.report({ subjectId: 'bob', bookId, reason: '책 신고', clientKey: key() });
  assert.equal(sent.targetKind, 'story');
  const row = (await adminReports(d)).find(r => r.id === sent.id);
  assert.equal(row.targetKind, 'story');
  assert.equal(row.story.title, '윤슬');
  assert.equal(row.story.moments.length, 1);
  assert.equal(row.hidden, false);
  assert.equal((await d.story.open({ bookId, viewerSubjectId: 'bob' })).book.bookId, bookId);
  const hidden = await moderate(d, row.id, { status: 'resolved', visibility: 'hidden' });
  assert.equal(hidden.body.report.hidden, true);
  await assert.rejects(() => d.story.open({ bookId, viewerSubjectId: 'bob' }), e => e.status === 404);
  const restored = await moderate(d, row.id, { status: 'dismissed', visibility: 'visible' });
  assert.equal(restored.body.report.hidden, false);
  assert.equal((await d.story.open({ bookId, viewerSubjectId: 'bob' })).book.bookId, bookId);
  const audits = d.communityRepo.inspect().audits;
  assert.deepEqual(audits.map(a => a.action), ['resolved', 'dismissed']);
});

test('#3135 한 바퀴: 이야기책 신고 닫기 · 같은 신고 두 번 · 없어진 책 · 처리 중 삭제 · 기록', async () => {
  const d = await setup();
  const sentBook = await d.story.send({ subjectId: 'owner', body: { treeId: d.tree.id, momentIds: [d.tree.moments[0].id], memoIds: [d.tree.moments[0].id] } });
  const bookId = sentBook.book.bookId;
  const k = key();
  const first = await d.story.report({ subjectId: 'bob', bookId, reason: '두 번', clientKey: k });
  const again = await d.story.report({ subjectId: 'bob', bookId, reason: '두 번', clientKey: k });
  assert.equal(again.id, first.id);
  const dismissed = await moderate(d, first.id, { status: 'dismissed', visibility: 'visible' });
  assert.deepEqual([dismissed.body.report.status, dismissed.body.report.hidden], ['dismissed', false]);
  const second = await d.story.report({ subjectId: 'bob', bookId, reason: '처리 중 삭제', clientKey: key() });
  await d.story.remove({ subjectId: 'owner', bookId });
  const late = await moderate(d, second.id, { status: 'dismissed', visibility: 'visible' });
  assert.equal(late.status, 200);
  const goneRow = (await adminReports(d)).find(r => r.id === second.id);
  assert.deepEqual([goneRow.status, goneRow.story.missing], ['dismissed', true]);
  const goneBook = sentBook.book.bookId;
  await assert.rejects(() => d.story.report({ subjectId: 'carol', bookId: goneBook, reason: '없음', clientKey: key() }), e => e.status === 404);
});

// ---------- 6. 여러 트리로 엮은 이야기책 ----------
async function setupWoven() {
  const workspaceRepo = createMemoryWorkspaceRepo();
  const workspace = createWorkspaceService({ repo: workspaceRepo, productId: PRODUCT });
  let one = createTree({ subject: '첫 트리', note: '첫 순간', emotion: '설렘', date: '2026-12-01', url: VIDEO }, CLOCK);
  let two = createTree({ subject: '둘째 트리', note: '둘째 순간', emotion: '웃음', date: '2026-12-02', url: VIDEO }, CLOCK);
  await workspace.write(principal('owner'), { state: { version: 1, trees: [one, two] }, expectedRevision: 0, clientKey: 'seed-woven' });
  const shareRepo = createMemoryShareRepo();
  const shareOne = await shareRepo.create({ productId: PRODUCT, shareId: 'shareRoundA000000000001', subjectId: 'owner', treeId: one.id, entryMomentId: one.moments[0].id, view: 'book', momentCount: 1 });
  const shareTwo = await shareRepo.create({ productId: PRODUCT, shareId: 'shareRoundB000000000001', subjectId: 'owner', treeId: two.id, entryMomentId: two.moments[0].id, view: 'book', momentCount: 1 });
  const extrasRepo = createMemoryV5TreeExtrasRepo();
  const storyBooksRepo = createMemoryV5StoryBooksRepo({ now: () => CLOCK });
  const communityRepo = createMemoryCommunityRepo({ now: () => CLOCK, roleFor: admin.roleFor });
  communityRepo.seedShares([shareOne, shareTwo]);
  let n = 0;
  const makeId = () => 'w' + String(++n).padStart(23, '0');
  const now = () => Date.parse(CLOCK);
  const community = createCommunityService({ communityRepo, shareRepo, workspaceRepo, productId: PRODUCT, admin, makeId, now, rateLimiter: noLimit, storyBooksRepo });
  const story = createV5StoryBookService({ repo: storyBooksRepo, workspaceRepo, extrasRepo, communityRepo, productId: PRODUCT });
  const authenticate = async request => {
    const subjectId = request.headers?.account;
    if (!subjectId) throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.');
    return principal(subjectId);
  };
  const handler = createCommunityHandler({ authenticate, service: community, productId: PRODUCT });
  return { one, two, shareOne, shareTwo, workspaceRepo, extrasRepo, storyBooksRepo, shareRepo, communityRepo, community, story, handler };
}

test('#3135 여러 트리로 엮은 이야기책: 트리 하나를 가리면 그 트리의 쪽만 빠지고 나머지는 열린다', async () => {
  const d = await setupWoven();
  const sent = await d.story.send({ subjectId: 'owner', body: { moments: [
    { treeId: d.one.id, momentId: d.one.moments[0].id },
    { treeId: d.two.id, momentId: d.two.moments[0].id }
  ] } });
  const bookId = sent.book.bookId;
  assert.equal(sent.book.moments.length, 2);
  await d.communityRepo.setShareHidden({ productId: PRODUCT, shareId: d.shareOne.shareId, actorSubjectId: 'admin', hidden: true });
  const opened = await d.story.open({ bookId, viewerSubjectId: 'bob' });
  assert.deepEqual(opened.book.moments.map(m => m.note || m.memo || m.title), ['둘째 순간']);
  assert.equal(opened.book.moments.length, 1);
  await d.communityRepo.setShareHidden({ productId: PRODUCT, shareId: d.shareOne.shareId, actorSubjectId: 'admin', hidden: false });
  assert.equal((await d.story.open({ bookId, viewerSubjectId: 'bob' })).book.moments.length, 2);
});

test('#3135 여러 트리로 엮은 이야기책: 남는 쪽이 없거나 가림을 읽지 못하면 지금처럼 닫는다', async () => {
  const d = await setupWoven();
  const sent = await d.story.send({ subjectId: 'owner', body: { moments: [
    { treeId: d.one.id, momentId: d.one.moments[0].id },
    { treeId: d.two.id, momentId: d.two.moments[0].id }
  ] } });
  const bookId = sent.book.bookId;
  for (const share of [d.shareOne, d.shareTwo]) await d.communityRepo.setShareHidden({ productId: PRODUCT, shareId: share.shareId, actorSubjectId: 'admin', hidden: true });
  await assert.rejects(() => d.story.open({ bookId, viewerSubjectId: 'bob' }), e => e.status === 404);
  for (const share of [d.shareOne, d.shareTwo]) await d.communityRepo.setShareHidden({ productId: PRODUCT, shareId: share.shareId, actorSubjectId: 'admin', hidden: false });
  assert.equal((await d.story.open({ bookId, viewerSubjectId: 'bob' })).book.moments.length, 2);
  d.communityRepo.storyHiddenSources = async () => { throw new Error('읽기 실패'); };
  await assert.rejects(() => d.story.open({ bookId, viewerSubjectId: 'bob' }), e => e.status === 404);
});
