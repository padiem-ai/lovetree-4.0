// #3063 이야기책: 보낸 때의 사본, 고른 메모만, 남이 열면 새는 값 0, 제재·차단·없앤 링크·탈퇴와 되살리기.
// 메모리 시험은 항상 돈다. PostgreSQL 시험은 CI 의 tests/*-postgres.test.mjs 에서 돈다.
// 연결 문자열이 없으면 그 시험만 건너뛴다. 운영 데이터베이스에는 적용하지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryV5TreeExtrasRepo } from '../server/testing/memory-v5-tree-extras-repo.js';
import { createMemoryV5StoryBooksRepo } from '../server/testing/memory-v5-story-books-repo.js';
import { createMemoryCommunityRepo } from '../server/testing/memory-community-repo.js';
import { createV5StoryBookService, STORY_LIMITS, storyNoteOf } from '../server/v5-story-book-service.js';
import { createCommunityService } from '../server/community-service.js';
import { REQUEST_RATE_LIMITS } from '../server/rate-limit.js';
import { reportTargetKind } from '../server/report-target-kind.js';

const CLOCK = '2026-12-01T00:00:00.000Z';
const DAY = '2026-12-01';
const TREE = 'treeStory1';
const VIDEO = 'dQw4w9WgXcQ';
const YT = 'https://www.youtube.com/watch?v=' + VIDEO;
const PAGE = 'https://example.com/page';
const PNG = 'https://cdn.example/a.png';
const MP4 = 'https://cdn.example/clip.mp4';
const BOOK_ID = /^sb\.[A-Za-z0-9_-]{43}$/;
const FUTURE = '2099-01-01T00:00:00.000Z';
const OWNER = 'storyOwner1';
const VIEWER = 'storyViewer1';
const PRODUCT = 'lt-story-mem';
const SECRET_SUBJECT = '비밀대상';
const SECRET_MAIL = 'owner@example.invalid';
const CHOSEN = '고른 비밀 메모';
const UNCHOSEN = '안 고른 메모';
const DATA_MEMO = 'data:image/jpeg;base64,aaaa';

const isCode = (status, code) => (error) => {
  assert.equal(error.status, status);
  assert.equal(error.code, code);
  return true;
};

function moment(id, parentId, extra = {}) {
  return {
    id, parentId, links: extra.links || [], title: extra.title || '순간', note: extra.note || '',
    emotion: '설렘', date: DAY, relation: parentId ? '이어' : '', url: extra.url || '', createdAt: CLOCK
  };
}

function document(title = '처음 제목') {
  return {
    version: 1,
    prefs: { theme: 'night' },
    trees: [{
      id: TREE, subject: SECRET_SUBJECT, title, openView: 'tree', coverMomentId: '',
      createdAt: CLOCK, updatedAt: CLOCK,
      moments: [
        moment('mRoot', null, { url: YT, title: '영상 순간', note: '고른 한마디' }),
        moment('mPage', 'mRoot', { url: PAGE, title: '글 순간', note: SECRET_MAIL + ' 쪽지', links: ['mRoot'] }),
        moment('mPng', 'mPage', { url: PNG, title: '사진 순간' }),
        moment('mFile', 'mPng', { url: MP4, title: '파일 영상' }),
        moment('mData', 'mFile', { url: YT, title: '붙여 넣은 메모' })
      ]
    }]
  };
}

const extrasBody = {
  extra: {
    moments: {
      mRoot: { memo: CHOSEN, start: 1.25, end: 0.1, whole: true, put: 1700000000000, ticks: [{ line: 0, t: 1, who: '나' }] },
      mPage: { memo: UNCHOSEN, put: 1700000000001 },
      mPng: { memo: DATA_MEMO },
      mData: { memo: DATA_MEMO, ticks: [{ line: 0, t: 2, who: OWNER }] }
    }
  }
};

function world(productId = PRODUCT) {
  const workspace = createMemoryWorkspaceRepo();
  const extras = createMemoryV5TreeExtrasRepo();
  const repo = createMemoryV5StoryBooksRepo();
  const community = createMemoryCommunityRepo();
  const service = createV5StoryBookService({
    repo, workspaceRepo: workspace, extrasRepo: extras, communityRepo: community, productId
  });
  return { workspace, extras, repo, community, service, productId };
}

async function plant(box, subjectId, title = '처음 제목', revision = 0, key = 'plant') {
  const saved = await box.workspace.commit({
    productId: box.productId, subjectId, doc: document(title), expectedRevision: revision,
    clientKey: key, requestHash: key
  });
  assert.equal(saved.status, 'saved');
  await box.extras.save({ productId: box.productId, subjectId, treeId: TREE, extras: extrasBody });
  return saved;
}

function dumped(book) {
  return JSON.stringify(book);
}

function assertNoLeak(book, subjectId) {
  const text = dumped(book);
  const keys = [];
  const walk = (value) => {
    if (Array.isArray(value)) { value.forEach(walk); return; }
    if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) { keys.push(key); walk(child); }
    }
  };
  walk(book);
  for (const key of ['subjectId', 'subject_id', 'email', 'put', 'ticks', 'image']) {
    assert.equal(keys.includes(key), false, key);
  }
  for (const secret of [subjectId, VIEWER, SECRET_SUBJECT, SECRET_MAIL, UNCHOSEN, 'data:', '.png', '.mp4', '@']) {
    assert.equal(text.includes(secret), false, secret);
  }
}

function assertSnapshot(book) {
  assert.equal(book.title, '처음 제목');
  assert.equal('treeId' in book, false);
  assert.deepEqual(book.moments.map((item) => item.id), ['mRoot', 'mPage', 'mData']);
  const root = book.moments[0];
  assert.equal(root.videoId, VIDEO);
  assert.equal(root.start, 1.25);
  assert.equal(root.end, 1.25);
  assert.equal(root.whole, true);
  assert.equal(root.note, undefined, '메모가 있는 순간의 한마디는 싣지 않는다');
  assert.equal(root.memo, CHOSEN);
  assert.deepEqual(root.links, []);
  const page = book.moments[1];
  assert.equal(page.videoId, undefined);
  assert.deepEqual(page.links, [PAGE]);
  assert.equal(page.note, undefined);
  assert.equal(page.memo, undefined);
  const pasted = book.moments[2];
  assert.equal(pasted.videoId, VIDEO);
  assert.equal(pasted.note, undefined);
  assert.equal(pasted.memo, undefined);
  assert.equal(BOOK_ID.test(book.bookId), true);
}

test('보낸 때의 사본만 남고, 고른 메모 말고는 빠지며, 트리를 고쳐도 책은 그대로다', async () => {
  const box = world();
  await plant(box, OWNER);
  const first = await box.service.send({ subjectId: OWNER, body: { treeId: TREE, memoIds: ['mRoot', 'mData'] } });
  const second = await box.service.send({ subjectId: OWNER, body: { treeId: TREE, memoIds: ['mRoot', 'mData'] } });
  assert.notEqual(first.book.bookId, second.book.bookId);
  assertSnapshot(first.book);
  assertNoLeak(first.book, OWNER);
  const stored = await box.repo.find({ productId: PRODUCT, bookId: first.book.bookId });
  assert.equal(stored.subjectId, OWNER);
  assert.deepEqual(Object.keys(stored.book).sort(), ['moments', 'title']);
  assertNoLeak(stored.book, OWNER);
  assert.equal(dumped(stored.book).includes(OWNER), false);

  const listed = await box.service.listMine({ subjectId: OWNER });
  assert.equal(listed.books.length, 2);
  assert.equal(listed.books.every((item) => item.operatorHidden === false), true);
  assert.equal(listed.books.some((item) => item.treeId === TREE && item.bookId === first.book.bookId), true);
  const opened = await box.service.open({ bookId: first.book.bookId, viewerSubjectId: null });
  assert.equal(opened.book.title, '처음 제목');
  assert.equal('treeId' in opened.book, false);
  assertNoLeak(opened.book, OWNER);

  const edited = await box.workspace.commit({
    productId: PRODUCT, subjectId: OWNER, doc: document('바꾼 제목'), expectedRevision: 1,
    clientKey: 'edit', requestHash: 'edit'
  });
  assert.equal(edited.status, 'saved');
  await box.extras.save({
    productId: PRODUCT, subjectId: OWNER, treeId: TREE,
    extras: { extra: { moments: { mRoot: { memo: '새 메모', start: 9, end: 10 } } } }
  });
  const again = await box.service.open({ bookId: first.book.bookId, viewerSubjectId: VIEWER });
  assert.equal(again.book.title, '처음 제목');
  assert.equal(again.book.moments[0].note, undefined);
  assert.equal(again.book.moments[0].memo, CHOSEN);
  assert.equal(again.book.moments[0].start, 1.25);
  const other = await box.service.open({ bookId: second.book.bookId, viewerSubjectId: VIEWER });
  assert.equal(other.book.title, '처음 제목');

  await assert.rejects(
    () => box.service.send({ subjectId: OWNER, body: { treeId: TREE, email: SECRET_MAIL } }),
    isCode(400, 'invalid_story')
  );
  await assert.rejects(
    () => box.service.send({ subjectId: OWNER, body: { treeId: TREE, memoIds: ['없는순간'] } }),
    isCode(400, 'invalid_story')
  );

  const removed = await box.service.remove({ subjectId: OWNER, bookId: first.book.bookId });
  assert.equal(removed.deleted, true);
  assert.equal(await box.repo.find({ productId: PRODUCT, bookId: first.book.bookId }), null);
  await assert.rejects(
    () => box.service.open({ bookId: first.book.bookId, viewerSubjectId: null }),
    isCode(404, 'story_not_found')
  );
  await assert.rejects(
    () => box.service.remove({ subjectId: VIEWER, bookId: second.book.bookId }),
    isCode(403, 'story_forbidden')
  );
});

test('계정당 서른 권을 넘기면 보내지 않고, 하나를 삭제하면 다시 보낼 수 있다', async () => {
  const box = world();
  await plant(box, OWNER);
  for (let i = 0; i < STORY_LIMITS.perAccount; i += 1) {
    const bookId = 'sb.' + randomBytes(32).toString('base64url');
    await box.repo.insert({
      productId: PRODUCT, bookId, subjectId: OWNER, treeId: TREE,
      book: { title: '채움', moments: [{ id: 'm', links: [PAGE] }] }
    });
  }
  await assert.rejects(
    () => box.service.send({ subjectId: OWNER, body: { treeId: TREE, memoIds: [] } }),
    isCode(409, 'too_many_story_books')
  );
  const listed = await box.service.listMine({ subjectId: OWNER });
  await box.repo.remove({ productId: PRODUCT, bookId: listed.books[0].bookId, subjectId: OWNER });
  const sent = await box.service.send({ subjectId: OWNER, body: { treeId: TREE, memoIds: ['mRoot'] } });
  assert.equal(BOOK_ID.test(sent.book.bookId), true);
  assert.equal(STORY_LIMITS.perAccount, 30);
  assert.equal(STORY_LIMITS.bookBytes, 60000);
  assert.equal(REQUEST_RATE_LIMITS.v5StorySend.account[0].limit, 6);
  assert.equal(REQUEST_RATE_LIMITS.v5StorySend.account[0].windowMs, 60 * 60 * 1000);
});

test('서로 차단한 사이는 열리지 않고, 손님과 보낸 사람은 열린다', async () => {
  const box = world();
  await plant(box, OWNER);
  const sent = await box.service.send({ subjectId: OWNER, body: { treeId: TREE, memoIds: [] } });
  const bookId = sent.book.bookId;
  await box.community.blockOwner({ productId: PRODUCT, blockerSubjectId: VIEWER, blockedSubjectId: OWNER });
  await assert.rejects(() => box.service.open({ bookId, viewerSubjectId: VIEWER }), isCode(404, 'share_unviewable'));
  assert.equal((await box.service.open({ bookId, viewerSubjectId: null })).book.bookId, bookId);
  assert.equal((await box.service.open({ bookId, viewerSubjectId: OWNER })).book.bookId, bookId);
  await box.community.unblockOwner({ productId: PRODUCT, blockerSubjectId: VIEWER, blockedSubjectId: OWNER });
  assert.equal((await box.service.open({ bookId, viewerSubjectId: VIEWER })).book.bookId, bookId);
  await box.community.blockOwner({ productId: PRODUCT, blockerSubjectId: OWNER, blockedSubjectId: VIEWER });
  await assert.rejects(() => box.service.open({ bookId, viewerSubjectId: VIEWER }), isCode(404, 'share_unviewable'));
  assert.equal((await box.service.open({ bookId, viewerSubjectId: OWNER })).book.bookId, bookId);
});

test('제재 다섯 종류: 경고와 쓰기 제한은 열리고, 정지·영구 정지·강제 탈퇴는 보낸 사람에게도 열리지 않는다', async () => {
  const box = world();
  await plant(box, OWNER);
  const sent = await box.service.send({ subjectId: OWNER, body: { treeId: TREE, memoIds: [] } });
  const bookId = sent.book.bookId;
  const apply = (kind, endsAt) => box.community.applySanction({
    productId: PRODUCT, subjectId: OWNER, kind, reason: kind, endsAt, actorSubjectId: 'ops', at: CLOCK
  });
  const hidden = async (yes) => {
    if (yes) {
      await assert.rejects(() => box.service.open({ bookId, viewerSubjectId: VIEWER }), isCode(404, 'story_not_found'));
      await assert.rejects(() => box.service.open({ bookId, viewerSubjectId: OWNER }), isCode(404, 'story_not_found'));
    } else {
      assert.equal((await box.service.open({ bookId, viewerSubjectId: VIEWER })).book.bookId, bookId);
      assert.equal((await box.service.open({ bookId, viewerSubjectId: OWNER })).book.bookId, bookId);
    }
  };
  await apply('warn', FUTURE);
  await hidden(false);
  await apply('restrict_write', FUTURE);
  await hidden(false);
  await assert.rejects(
    () => box.service.send({ subjectId: OWNER, body: { treeId: TREE, memoIds: [] } }),
    isCode(403, 'member_write_restricted')
  );
  await apply('suspend', FUTURE);
  await hidden(true);
  await apply('lift', null);
  await hidden(false);
  await apply('suspend_permanent', null);
  await hidden(true);
  await apply('lift', null);
  await hidden(false);
  await apply('force_withdraw', null);
  await hidden(true);
  await apply('lift', null);
  await hidden(false);
});

test('탈퇴 대기 중에는 책이 남아 있어도 열리지 않고, 되살리면 다시 열린다', async () => {
  const box = world();
  await plant(box, OWNER);
  const sent = await box.service.send({ subjectId: OWNER, body: { treeId: TREE, memoIds: ['mRoot'] } });
  box.community.setPendingDeletion({ productId: PRODUCT, subjectId: OWNER, pending: true });
  await assert.rejects(
    () => box.service.open({ bookId: sent.book.bookId, viewerSubjectId: VIEWER }),
    isCode(404, 'story_not_found')
  );
  await assert.rejects(
    () => box.service.open({ bookId: sent.book.bookId, viewerSubjectId: OWNER }),
    isCode(404, 'story_not_found')
  );
  const kept = await box.repo.find({ productId: PRODUCT, bookId: sent.book.bookId });
  assert.equal(kept.book.moments[0].memo, CHOSEN);
  box.community.setPendingDeletion({ productId: PRODUCT, subjectId: OWNER, pending: false });
  const opened = await box.service.open({ bookId: sent.book.bookId, viewerSubjectId: VIEWER });
  assert.equal(opened.book.moments[0].memo, CHOSEN);
});

test('신고 종류 story 가 운영 목록에서 공유·댓글과 섞여도 깨지지 않는다', async () => {
  const box = world();
  await plant(box, OWNER);
  const sent = await box.service.send({ subjectId: OWNER, body: { treeId: TREE, memoIds: ['mRoot'] } });
  const reported = await box.service.report({
    subjectId: VIEWER, bookId: sent.book.bookId, reason: '이유', clientKey: 'report-1'
  });
  assert.equal(reported.targetKind, 'story');
  const share = await box.community.createReport({
    productId: PRODUCT, reportId: 'share-report-1', shareId: 's'.repeat(24),
    subjectId: VIEWER, reason: '공유 이유', clientKey: 'report-2'
  });
  assert.equal(share.targetKind, 'share');
  const comment = await box.community.createReport({
    productId: PRODUCT, reportId: 'comment-report-1', shareId: 's'.repeat(24), commentId: 'comment-1',
    subjectId: VIEWER, reason: '댓글 이유', clientKey: 'report-3'
  });
  assert.equal(comment.targetKind, 'comment');
  assert.equal(reportTargetKind({ shareId: sent.book.bookId }), 'story');
  const ops = createCommunityService({
    communityRepo: box.community, shareRepo: {}, workspaceRepo: box.workspace, productId: PRODUCT,
    storyBooksRepo: box.repo,
    admin: { roleFor: async () => 'admin' }
  });
  const rows = await ops.reports({ subjectId: 'ops' });
  const storyRow = rows.find((row) => row.targetKind === 'story' && row.shareId === sent.book.bookId);
  assert.equal(storyRow.story.missing, false);
  assert.equal(storyRow.story.title, '처음 제목');
  assert.equal(storyRow.story.operatorHidden, false);
  assert.equal(storyRow.story.moments[0].note, undefined);
  assert.equal(storyRow.story.moments[0].memo, CHOSEN);
  assert.equal(JSON.stringify(storyRow).includes(SECRET_MAIL), false);
  assert.equal(rows.some((row) => row.targetKind === 'share'), true);
  assert.equal(rows.some((row) => row.targetKind === 'comment'), true);
  const tester = createCommunityService({
    communityRepo: box.community, shareRepo: {}, workspaceRepo: box.workspace, productId: PRODUCT,
    storyBooksRepo: box.repo, admin: { roleFor: async () => 'tester' }
  });
  const member = createCommunityService({
    communityRepo: box.community, shareRepo: {}, workspaceRepo: box.workspace, productId: PRODUCT,
    storyBooksRepo: box.repo, admin: { roleFor: async () => 'member' }
  });
  await assert.rejects(() => tester.reports({ subjectId: 'tester' }), isCode(403, 'admin_forbidden'));
  await assert.rejects(() => member.reports({ subjectId: VIEWER }), isCode(403, 'admin_forbidden'));

  const hidden = await ops.moderate({ subjectId: 'ops' }, reported.id, { status: 'resolved', visibility: 'hidden', reason: '내림' });
  assert.equal(hidden.status, 'resolved');
  assert.equal(hidden.hidden, true);
  const hiddenAt = (await box.repo.find({ productId: PRODUCT, bookId: sent.book.bookId })).hiddenAt;
  assert.equal(typeof hiddenAt, 'string');
  const again = await ops.moderate({ subjectId: 'ops' }, reported.id, { status: 'resolved', visibility: 'hidden' });
  assert.equal(again.hidden, true);
  assert.equal((await box.repo.find({ productId: PRODUCT, bookId: sent.book.bookId })).hiddenAt, hiddenAt);
  await assert.rejects(() => box.service.open({ bookId: sent.book.bookId, viewerSubjectId: VIEWER }), isCode(404, 'story_not_found'));
  await assert.rejects(() => box.service.open({ bookId: sent.book.bookId, viewerSubjectId: OWNER }), isCode(404, 'story_not_found'));
  const mine = await box.service.listMine({ subjectId: OWNER });
  assert.equal(mine.books.find((item) => item.bookId === sent.book.bookId).operatorHidden, true);
  const audits = box.community.auditRows();
  assert.equal(audits.some((row) => row.action === 'resolved' && row.targetType === 'report'), true);
  assert.equal(audits.some((row) => row.action === 'hide_share'), false);
  assert.equal(box.community.inspect().hiddenShares.length, 0);

  const restored = await ops.moderate({ subjectId: 'ops' }, reported.id, { status: 'dismissed', visibility: 'visible' });
  assert.equal(restored.hidden, false);
  assert.equal((await box.service.open({ bookId: sent.book.bookId, viewerSubjectId: OWNER })).book.moments[0].memo, CHOSEN);
  assert.equal((await box.service.listMine({ subjectId: OWNER })).books.find((item) => item.bookId === sent.book.bookId).operatorHidden, false);

  await box.service.remove({ subjectId: OWNER, bookId: sent.book.bookId });
  const after = await box.community.createReport({
    productId: PRODUCT, reportId: 'story-report-2', shareId: sent.book.bookId,
    subjectId: VIEWER, reason: '없앤 뒤', clientKey: 'report-4'
  });
  assert.equal(after.targetKind, 'story');
  const gone = await ops.reports({ subjectId: 'ops' });
  const missing = gone.find((row) => row.id === 'story-report-2');
  assert.equal(missing.story.missing, true);
  const closed = await ops.moderate({ subjectId: 'ops' }, 'story-report-2', { status: 'resolved', visibility: 'hidden' });
  assert.equal(closed.status, 'resolved');
  assert.equal(closed.hidden, false);
});

test('한마디와 메모가 같으면 한마디만 남고, 메모가 있으면 메모만 남으며, 메모가 없는 순간의 긴 한마디는 500자로 자른다', async () => {
  const box = world('lt-story-note');
  const doc = document('제목');
  doc.trees[0].moments[0].note = '같은 글';
  const sameExtras = JSON.parse(JSON.stringify(extrasBody));
  sameExtras.extra.moments.mRoot.memo = '같은 글';
  const saved = await box.workspace.commit({
    productId: box.productId, subjectId: OWNER, doc, expectedRevision: 0, clientKey: 'same', requestHash: 'same'
  });
  assert.equal(saved.status, 'saved');
  await box.extras.save({ productId: box.productId, subjectId: OWNER, treeId: TREE, extras: sameExtras });
  const same = await box.service.send({ subjectId: OWNER, body: { treeId: TREE, memoIds: ['mRoot'] } });
  assert.equal(same.book.moments[0].note, '같은 글');
  assert.equal(same.book.moments[0].memo, undefined);

  doc.trees[0].moments[0].note = '가'.repeat(500);
  const longSaved = await box.workspace.commit({
    productId: box.productId, subjectId: OWNER, doc, expectedRevision: 1, clientKey: 'long', requestHash: 'long'
  });
  assert.equal(longSaved.status, 'saved');
  // 메모가 있으면 메모만 싣는다. 받은 책의 쪽이 보여 주지 않는 한마디는 사본에 넣지 않는다
  const both = await box.service.send({ subjectId: OWNER, body: { treeId: TREE, memoIds: ['mRoot'] } });
  assert.equal(both.book.moments[0].note, undefined);
  assert.equal(both.book.moments[0].memo, '같은 글');
  assert.equal(JSON.stringify(both.book).includes('가가'), false, '한마디가 다른 칸으로도 나가지 않는다');
  // 메모가 없는 순간을 고르면 그 순간의 한마디가 간다(받은 책의 쪽이 그 자리에 보여 준다)
  const bareExtras = JSON.parse(JSON.stringify(extrasBody));
  bareExtras.extra.moments.mRoot.memo = '';
  await box.extras.save({ productId: box.productId, subjectId: OWNER, treeId: TREE, extras: bareExtras });
  const long = await box.service.send({ subjectId: OWNER, body: { treeId: TREE, memoIds: ['mRoot'] } });
  assert.equal(long.book.moments[0].note, '가'.repeat(500));
  assert.equal(long.book.moments[0].memo, undefined);

  const fitted = '나'.repeat(498) + '\uD83D\uDE00';
  assert.equal(fitted.length, 500);
  doc.trees[0].moments[0].note = fitted;
  const pairSaved = await box.workspace.commit({
    productId: box.productId, subjectId: OWNER, doc, expectedRevision: 2, clientKey: 'pair', requestHash: 'pair'
  });
  assert.equal(pairSaved.status, 'saved');
  const pair = await box.service.send({ subjectId: OWNER, body: { treeId: TREE, memoIds: ['mRoot'] } });
  assert.equal(pair.book.moments[0].note, fitted);
  assert.equal(pair.book.moments[0].note.length, 500);
  assert.equal(storyNoteOf('가'.repeat(600)), '가'.repeat(500));
  const over = '나'.repeat(499) + '\uD83D\uDE00';
  assert.equal(over.length, 501);
  assert.equal(storyNoteOf(over), '나'.repeat(499));
  assert.equal(storyNoteOf(over).includes('\uD83D'), false);
});

test('이야기책 신고는 공유 숨김으로 넘어가지 않는다', async () => {
  const calls = [];
  const { createAutoModerator } = await import('../server/ai-auto-moderation.js');
  const moderator = createAutoModerator({
    enabled: true, productId: PRODUCT, communityRepo: {},
    shareRepo: { async load() { calls.push('load'); return null; } }, workspaceRepo: {}
  });
  const bookId = 'sb.' + 'c'.repeat(43);
  assert.equal(moderator.reviewReport({ shareId: bookId, targetKind: 'story' }), false);
  assert.equal(moderator.reviewReport({ shareId: bookId }), false);
  assert.deepEqual(calls, []);
});

test('표가 아직 없으면 목록은 비고 보내기는 503 이며 프로세스는 죽지 않는다', async () => {
  const workspace = createMemoryWorkspaceRepo();
  const extras = createMemoryV5TreeExtrasRepo();
  const missing = {
    async insert() { return { created: false, missing: true, row: null }; },
    async find() { return null; },
    async listByOwner() { return { missing: true, rows: [] }; },
    async countByOwner() { return { missing: true, n: 0 }; },
    async remove() { return { missing: true, removed: false }; }
  };
  const service = createV5StoryBookService({
    repo: missing, workspaceRepo: workspace, extrasRepo: extras, productId: PRODUCT
  });
  await plant({ workspace, extras, productId: PRODUCT }, OWNER);
  assert.deepEqual(await service.listMine({ subjectId: OWNER }), { books: [] });
  await assert.rejects(
    () => service.send({ subjectId: OWNER, body: { treeId: TREE, memoIds: [] } }),
    isCode(503, 'story_store_unavailable')
  );
  await assert.rejects(
    () => service.open({ bookId: 'sb.' + 'a'.repeat(43), viewerSubjectId: null }),
    isCode(404, 'story_not_found')
  );
});

test('마이그레이션은 더하기만 하고 두 번 적용과 되돌리기 문서가 있다', async () => {
  const migration = await readFile(new URL('../server/db/migrations/v5-story-books-261223.sql', import.meta.url), 'utf8');
  const rollback = await readFile(new URL('../server/db/rollbacks/v5-story-books-261223-rollback.sql', import.meta.url), 'utf8');
  const schema = await readFile(new URL('../server/db/schema.sql', import.meta.url), 'utf8');
  assert.match(migration, /CREATE TABLE IF NOT EXISTS lovetree_v5_story_books/);
  assert.match(migration, /CREATE INDEX IF NOT EXISTS lovetree_v5_story_books_owner_idx/);
  assert.match(migration, /to_regclass\('lovetree_v5_story_books'\)/);
  assert.match(migration, /information_schema\.columns/);
  assert.match(migration, /hidden_at timestamptz/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS hidden_at timestamptz/);
  assert.doesNotMatch(migration, /\bemail\s+text\b/i);
  assert.match(rollback, /DROP TABLE IF EXISTS lovetree_v5_story_books/);
  assert.match(rollback, /information_schema\.tables/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS lovetree_v5_story_books/);
  assert.match(schema, /lovetree_v5_story_books_workspace_fk/);
  assert.match(schema, /ALTER TABLE lovetree_v5_story_books ADD COLUMN IF NOT EXISTS hidden_at timestamptz/);
  const admin = await readFile(new URL('../src/admin.js', import.meta.url), 'utf8');
  const card = admin.slice(admin.indexOf('function storyReportBody'), admin.indexOf('function momentHideBar'));
  assert.match(card, /없어진 책/);
  assert.match(card, /검토 완료·책 내리기/);
  assert.match(card, /신고 기각·책 다시 열기/);
  assert.match(card, /운영자가 내린 책/);
  assert.match(card, /isStory \? '' :/);
  assert.equal(card.includes('data-direct-act="hide-tree"'), true);
  assert.equal(card.indexOf('hide-tree') > card.indexOf("isStory ? '' :"), true);
});

async function plantWith(box, moments, extraMoments, key = 'pick') {
  const doc = document('처음 제목');
  doc.trees[0].moments = moments;
  const saved = await box.workspace.commit({
    productId: box.productId, subjectId: OWNER, doc, expectedRevision: 0, clientKey: key, requestHash: key
  });
  assert.equal(saved.status, 'saved');
  await box.extras.save({ productId: box.productId, subjectId: OWNER, treeId: TREE, extras: { extra: { moments: extraMoments } } });
}
const many = (n) => Array.from({ length: n }, (_, i) => moment('m' + i, i ? 'm' + (i - 1) : null, { url: YT, title: '순간 ' + i, note: '한마디 ' + i }));

test('고른 순간만 고른 차례로 담고, 표지를 함께 보관하며, 값이 없으면 트리 차례다', async () => {
  const box = world('lt-story-pick');
  await plantWith(box, many(5), { m1: { memo: '메모 하나' }, m3: { memo: '메모 셋' } });
  const send = (body) => box.service.send({ subjectId: OWNER, body: { treeId: TREE, ...body } });

  const plain = await send({});
  assert.deepEqual(plain.book.moments.map((item) => item.id), ['m0', 'm1', 'm2', 'm3', 'm4']);
  assert.equal('cover' in plain.book, false);

  // 책에 넣지 않은 순간의 메모(m1)는 고른 메모로 와도 나가지 않는다
  const picked = await send({ momentIds: ['m3', 'm0', 'm4'], memoIds: ['m3', 'm1'], coverId: 'm4' });
  const opened = (await box.service.open({ bookId: picked.book.bookId })).book;
  assert.deepEqual(opened, picked.book);
  assert.deepEqual(opened.moments.map((item) => [item.id, item.note, item.memo]), [['m3', undefined, '메모 셋'], ['m0', undefined, undefined], ['m4', undefined, undefined]]);
  assert.equal(dumped(opened).includes('한마디'), false, '메모가 있는 순간과 고르지 않은 순간의 한마디는 싣지 않는다');
  // 메모가 없는 순간(m0)을 고르면 그 순간의 한마디가 간다
  const noted = (await send({ momentIds: ['m3', 'm0'], memoIds: ['m3', 'm0'] })).book;
  assert.deepEqual(noted.moments.map((item) => [item.id, item.note, item.memo]), [['m3', undefined, '메모 셋'], ['m0', '한마디 0', undefined]]);
  assert.equal(opened.cover, 'm4');
  assert.equal(dumped(opened).includes('메모 하나'), false);
  const row = await box.repo.find({ productId: box.productId, bookId: picked.book.bookId });
  assert.deepEqual(Object.keys(row.book).sort(), ['cover', 'moments', 'title']);
});

test('남의 번호, 없는 번호, 겹친 번호, 200개를 넘는 번호, 책에 없는 표지는 받지 않는다', async () => {
  const box = world('lt-story-pick-bad');
  const rows = many(202);
  rows[1].url = PAGE;
  await plantWith(box, rows, {});
  const send = (body) => box.service.send({ subjectId: OWNER, body: { treeId: TREE, ...body } });
  const ids = rows.map((item) => item.id);
  for (const momentIds of [[], ['m0', 'm0'], ['m0', 'mOther'], ['m0', 7], ['m0', null], 'm0', null, {}, ids.slice(0, 201)]) {
    await assert.rejects(() => send({ momentIds }), isCode(400, 'invalid_story'), JSON.stringify(momentIds)?.slice(0, 40));
  }
  // m1 은 링크만 있는 순간이라 표지가 될 수 없고, m2 는 이 책에 없다
  for (const coverId of ['', 'm1', 'm2', 'mOther', 7, null]) {
    await assert.rejects(() => send({ momentIds: ['m0', 'm1'], coverId }), isCode(400, 'invalid_story'), String(coverId));
  }
  assert.equal((await box.repo.countByOwner({ productId: box.productId, subjectId: OWNER })).n, 0);
  // 고르지 않으면 200개가 넘는 트리는 지금처럼 보낼 수 없고, 200개를 고르면 보낼 수 있다
  await assert.rejects(() => send({}), isCode(400, 'invalid_story'));
  const full = await send({ momentIds: ids.slice(2).reverse() });
  assert.equal(full.book.moments.length, 200);
  assert.equal(full.book.moments[0].id, 'm201');
  const longest = Array.from({ length: STORY_LIMITS.moments }, (_, i) => String(i).padStart(120, 'x'));
  assert.ok(Buffer.byteLength(JSON.stringify({ treeId: 'x'.repeat(80), momentIds: longest, memoIds: longest, coverId: longest[0] })) <= STORY_LIMITS.bodyBytes);
});

test('탈락으로 표시한 순간은 골라도 책에 들어가지 않고 표지도 될 수 없다', async () => {
  const box = world('lt-story-out');
  await plantWith(box, many(3), { m1: { out: true, memo: '탈락 메모' }, m2: { out: false } });
  const send = (body) => box.service.send({ subjectId: OWNER, body: { treeId: TREE, ...body } });
  for (const body of [{ memoIds: ['m1'] }, { momentIds: ['m2', 'm1', 'm0'], memoIds: ['m1'] }]) {
    const { book } = await send(body);
    assert.deepEqual(book.moments.map((item) => item.id), body.momentIds ? ['m2', 'm0'] : ['m0', 'm2']);
    assert.equal(/탈락 메모|한마디 1/.test(dumped(book)), false);
  }
  await assert.rejects(() => send({ coverId: 'm1' }), isCode(400, 'invalid_story'));
  await assert.rejects(() => send({ momentIds: ['m1'] }), isCode(400, 'invalid_story'));
});

test('차례와 표지가 생기기 전에 보낸 책은 그대로 열린다', async () => {
  const box = world('lt-story-old');
  const bookId = 'sb.' + 'o'.repeat(43);
  const moments = [{ id: 'mA', videoId: VIDEO, start: 0, end: 5, title: '옛 순간', links: [] }];
  await box.repo.insert({ productId: box.productId, bookId, subjectId: OWNER, treeId: TREE, book: { title: '옛 책', moments } });
  const { book } = await box.service.open({ bookId });
  assert.deepEqual(book, { bookId, title: '옛 책', sentAt: book.sentAt, moments });
});

// ---------- 엮은 책(#3213 73-9): 짝으로 보내는 요청, 엮은 제목 · 누구의 이야기 · 표지, 느낌 · 세로 · 담은 날 ----------
// 같은 확인을 메모리 저장소와 실제 PostgreSQL 에서 한 번씩 돌린다(아래 wovenChecks).
const WEAVE_A = 'treeWeaveA1';
const WEAVE_B = 'treeWeaveB1';
const WEAVE_BIG = 'treeWeaveBig';
const WEAVE_WIDE = 'treeWeaveWide';
const THEIRS = 'treeTheirs1';
// 한 권에 섞을 수 있는 트리 수보다 하나 많은 작은 트리들.
const MANY = Array.from({ length: STORY_LIMITS.trees + 1 }, (_, i) => 'treeMany' + String(i).padStart(2, '0'));
const SHORTS = 'https://www.youtube.com/shorts/' + VIDEO;
const HEAD = '비밀 일기의 첫 줄이 제목으로 옮겨 간 순간이에요';
const AT1 = Date.UTC(2026, 9, 1, 3);
const AT2 = Date.UTC(2026, 9, 3, 3);
// 넓은 트리: 순간 200개가 저마다 가장 긴 제목 · 한마디 · 메모 · 통째 · 느낌 · 세로 · 담은 날을 모두 가진다. 사본이 가질 수 있는 칸을 다 채운 책이다.
// 끝의 19바이트는 전에 순간마다 함께 실리던 한마디 칸("note":"한마디",)의 크기다. 그 칸이 빠져도 가장 촘촘한 책이 책 한도에 닿게 한다.
const WIDE_MEMO = '메모 "따옴" \\ 😀\n둘째 줄!' + 'm'.repeat(19);
const WIDE_TITLE = 'a'.repeat(80);
// 표의 제약(lovetree_v5_story_books_book_shape)이 재는 값: PostgreSQL 이 jsonb 를 글로 바꾼 길이. 칸 이름 뒤와 쉼표 뒤에 빈칸이 하나씩 붙는다.
const TABLE_TEXT_BYTES = 65536;
function jsonbTextBytes(book) {
  let spaces = 0;
  const walk = (value) => {
    if (Array.isArray(value)) { spaces += Math.max(0, value.length - 1); value.forEach(walk); return; }
    if (value && typeof value === 'object') {
      const keys = Object.keys(value);
      spaces += keys.length + Math.max(0, keys.length - 1);
      for (const key of keys) walk(value[key]);
    }
  };
  walk(book);
  return Buffer.byteLength(JSON.stringify(book), 'utf8') + spaces;
}
const wideIds = (from, to) => Array.from({ length: to - from }, (_, i) => 'w' + (from + i));
const weaveTree = (id, title, moments) => ({ id, subject: SECRET_SUBJECT, title, openView: 'tree', coverMomentId: '', createdAt: CLOCK, updatedAt: CLOCK, moments });
const weaveDoc = () => ({
  version: 1,
  prefs: { theme: 'night' },
  trees: [
    weaveTree(WEAVE_A, '첫 트리', [
      moment('mSame', null, { url: YT, title: 'A 영상', note: 'A 한마디' }),
      moment('mHead', 'mSame', { url: YT, title: HEAD }),
      moment('mShort', 'mHead', { url: SHORTS, title: '쇼츠' }),
      moment('mOut', 'mShort', { url: YT, title: '탈락 순간' }),
      moment('mPage', 'mOut', { url: PAGE, title: '글 순간' }),
      moment('mFlat', 'mPage', { url: SHORTS, title: '가로로 정한 쇼츠' })
    ]),
    weaveTree(WEAVE_B, '둘째 트리', [
      moment('mSame', null, { url: YT, title: 'B 영상', note: 'B 한마디' }),
      { ...moment('mTall', 'mSame', { url: YT, title: 'B 세로' }), mediaMetadata: { vertical: true } }
    ]),
    weaveTree(WEAVE_BIG, '큰 트리', Array.from({ length: 200 }, (_, i) => moment('g' + i, i ? 'g' + (i - 1) : null, { url: YT, title: '가'.repeat(80) }))),
    weaveTree(WEAVE_WIDE, '넓은 트리', Array.from({ length: 200 }, (_, i) => moment('w' + i, i ? 'w' + (i - 1) : null, { url: YT, title: WIDE_TITLE, note: '한마디' }))),
    ...MANY.map((id, i) => weaveTree(id, '작은 트리 ' + i, [moment('k0', null, { url: YT, title: '작은 영상 ' + i })]))
  ]
});
const weaveExtras = {
  [WEAVE_A]: {
    mSame: { memo: 'A 메모-비밀', shape: '하트', at: AT1, start: 3, end: 9, put: 1700000000000, ticks: [{ line: 0, t: 1, who: '나' }] },
    mHead: { memo: HEAD + '\n둘째 줄-비밀', at: AT2 },
    mOut: { out: true, memo: '탈락 메모-비밀', at: AT1 },
    mPage: { memo: '글 메모-비밀', shape: '별', vertical: false },
    mFlat: { vertical: false, shape: '없는 느낌', at: 12.5 }
  },
  [WEAVE_B]: { mSame: { memo: 'B 메모-비밀', shape: '멋짐', vertical: true, at: 0 } },
  [WEAVE_WIDE]: Object.fromEntries(wideIds(0, 200).map((id, i) => [id, { memo: WIDE_MEMO, whole: true, shape: '귀여움', vertical: true, at: AT1 + i, start: 1.25, end: 2.5 }]))
};
const bytes = (book) => Buffer.byteLength(JSON.stringify(book), 'utf8');

// box: { workspace, extras, repo, community, service, productId, owner, viewer, stranger, hash(key), pend(on) }
// box.textBytes(bookId): 실제 PostgreSQL 이 보관한 사본을 글로 바꾼 길이(표의 제약이 재는 값). 메모리 저장소에는 없다.
async function wovenChecks(box) {
  const { service, repo, productId, owner, viewer, stranger } = box;
  const save = async (subjectId, doc, key) => {
    const saved = await box.workspace.commit({ productId, subjectId, doc, expectedRevision: 0, clientKey: key, requestHash: box.hash(key) });
    assert.equal(saved.status, 'saved');
  };
  await save(owner, weaveDoc(), 'weave-owner');
  await save(stranger, { version: 1, prefs: { theme: 'night' }, trees: [weaveTree(THEIRS, '남의 트리', [moment('mSame', null, { url: YT, title: '남의 영상' })])] }, 'weave-stranger');
  for (const [treeId, moments] of Object.entries(weaveExtras)) await box.extras.save({ productId, subjectId: owner, treeId, extras: { extra: { moments } } });
  const send = (body, subjectId = owner) => service.send({ subjectId, body });
  const count = async () => (await repo.countByOwner({ productId, subjectId: owner })).n;
  const pair = (treeId, momentId, memo) => ({ treeId, momentId, ...(memo ? { memo: true } : {}) });
  const secrets = ['비밀', 'A 한마디', 'B 한마디', '탈락', owner, stranger, SECRET_SUBJECT, WEAVE_A, WEAVE_B];
  // 보관한 사본이 책 한도와 표의 제약 안인지 본다. 실제 PostgreSQL 에서는 표가 재는 크기가 여기서 센 값과 같은지도 본다.
  const fits = async (bookId, label) => {
    const row = await repo.find({ productId, bookId });
    assert.ok(bytes(row.book) <= STORY_LIMITS.bookBytes && jsonbTextBytes(row.book) <= TABLE_TEXT_BYTES, label);
    if (box.textBytes) assert.equal(await box.textBytes(bookId), jsonbTextBytes(row.book), label + ': 표의 제약이 재는 크기');
    return row;
  };

  // 1) 여러 트리의 순간을 새 트리 없이 한 권으로. 메모를 고르지 않아도 느낌 · 세로 · 담은 날이 들어간다
  const before = (await box.workspace.load({ productId, subjectId: owner })).doc;
  const all = [pair(WEAVE_B, 'mSame'), pair(WEAVE_A, 'mSame'), pair(WEAVE_A, 'mHead'), pair(WEAVE_A, 'mOut'), pair(WEAVE_A, 'mShort'), pair(WEAVE_A, 'mPage'), pair(WEAVE_A, 'mFlat'), pair(WEAVE_B, 'mTall')];
  const bare = (await send({ moments: all, title: '  내가 사랑한\n 9일 ', who: ' 우리 고양이 ', art: { cover: 2, photos: [4, 0, 6] } })).book;
  assert.equal(BOOK_ID.test(bare.bookId), true);
  assert.deepEqual({ title: bare.title, who: bare.who, art: bare.art, cover: bare.cover }, { title: '내가 사랑한 9일', who: '우리 고양이', art: { cover: 2, photos: ['m4', 'm1', 'm6'] }, cover: 'm4' }, '사진의 자리는 책 안 번호로 바뀌고, 탈락한 순간은 번호를 차지하지 않는다');
  assert.deepEqual(bare.moments, [
    { id: 'm1', videoId: VIDEO, start: 0, end: 0, title: 'B 영상', links: [], shape: '멋짐', vertical: true },
    { id: 'm2', videoId: VIDEO, start: 3, end: 9, title: 'A 영상', links: [], shape: '하트', at: AT1 },
    { id: 'm3', videoId: VIDEO, start: 0, end: 0, links: [], at: AT2 },
    { id: 'm4', videoId: VIDEO, start: 0, end: 0, title: '쇼츠', links: [], vertical: true },
    { id: 'm5', title: '글 순간', links: [PAGE], shape: '별' },
    { id: 'm6', videoId: VIDEO, start: 0, end: 0, title: '가로로 정한 쇼츠', links: [] },
    { id: 'm7', videoId: VIDEO, start: 0, end: 0, title: 'B 세로', links: [], vertical: true }
  ], '느낌은 다섯 가운데 하나일 때만, 세로는 정한 값이 먼저, 담은 날은 적어 둔 것만');
  for (const secret of secrets) assert.equal(dumped(bare).includes(secret), false, secret);
  const row = await fits(bare.bookId, '엮은 책');
  assert.deepEqual([row.treeId, Object.keys(row.book).sort()], [WEAVE_B, ['art', 'cover', 'moments', 'title', 'who']], '행의 트리 번호는 첫 순간의 트리다');
  assertNoLeak(row.book, owner);
  assert.deepEqual((await service.open({ bookId: bare.bookId, viewerSubjectId: viewer })).book, bare, '받는 사람이 여는 책이 보낸 책과 같다');
  assert.deepEqual((await box.workspace.load({ productId, subjectId: owner })).doc, before, '트리를 새로 만들지 않는다');
  assert.equal((await service.listMine({ subjectId: owner })).books[0].title, '내가 사랑한 9일');

  // 2) 메모는 고른 짝에만. 같은 번호를 쓰는 다른 트리의 순간에는 붙지 않는다. 메모 글은 늘 서버가 보낸 사람의 값에서 읽는다
  const picked = (await send({ moments: [pair(WEAVE_A, 'mSame', true), pair(WEAVE_B, 'mSame'), { ...pair(WEAVE_A, 'mHead'), memo: true }, { ...pair(WEAVE_A, 'mShort'), memo: false }] })).book;
  assert.deepEqual(picked.moments.map((item) => [item.id, item.title, item.note, item.memo]), [
    ['m1', 'A 영상', undefined, 'A 메모-비밀'], ['m2', 'B 영상', undefined, undefined], ['m3', HEAD, undefined, HEAD + '\n둘째 줄-비밀'], ['m4', '쇼츠', undefined, undefined]
  ]);
  assert.deepEqual(['title' in picked ? picked.title : null, 'who' in picked, 'art' in picked, 'cover' in picked], ['첫 트리', false, false, false], '제목 · 누구의 이야기 · 표지를 보내지 않으면 첫 순간의 트리 제목이고 그 칸들이 없다');
  const other = (await send({ moments: [pair(WEAVE_A, 'mSame'), pair(WEAVE_B, 'mSame', true)], art: { cover: 0 } })).book;
  assert.deepEqual(other.moments.map((item) => [item.note, item.memo]), [[undefined, undefined], [undefined, 'B 메모-비밀']]);
  assert.equal(JSON.stringify([picked, other]).includes('한마디'), false, '메모가 있는 순간의 한마디는 엮은 책에도 싣지 않는다');
  assert.deepEqual([other.art, 'cover' in other], [{ cover: 0, photos: [] }, false]);
  // 신고된 엮은 책은 운영 목록에 엮은 제목과 누구의 이야기인지까지 넘어간다. 누구의 이야기인지 적지 않은 책에는 그 칸이 없다
  for (const [book, key] of [[bare, 'weave-report-1'], [picked, 'weave-report-2']]) {
    assert.equal((await service.report({ subjectId: viewer, bookId: book.bookId, reason: '이유', clientKey: key })).targetKind, 'story');
  }
  const ops = createCommunityService({
    communityRepo: box.community, shareRepo: {}, workspaceRepo: box.workspace, productId, storyBooksRepo: repo, admin: { roleFor: async () => 'admin' }
  });
  const reported = await ops.reports({ subjectId: 'ops' });
  const seen = (book) => reported.find((item) => item.targetKind === 'story' && item.shareId === book.bookId).story;
  assert.deepEqual([seen(bare).title, seen(bare).who, seen(bare).moments.length, seen(bare).operatorHidden], ['내가 사랑한 9일', '우리 고양이', 7, false]);
  assert.deepEqual([seen(picked).title, 'who' in seen(picked), seen(picked).moments.length], ['첫 트리', false, 4]);

  // 3) 받지 않는 요청. 날짜 · 느낌 · 세로 · 메모 글은 요청으로 받지 않는다
  const n = await count();
  const one = pair(WEAVE_A, 'mSame');
  for (const body of [
    { moments: [{ ...one, at: AT1 }] }, { moments: [{ ...one, shape: '하트' }] }, { moments: [{ ...one, vertical: true }] }, { moments: [{ ...one, note: '글' }] },
    { moments: [{ ...one, memo: '메모 글' }] }, { moments: [{ ...one, memo: 1 }] }, { moments: [{ ...one, memo: null }] },
    { moments: [one], at: AT1 }, { moments: [one], coverId: 'mSame' }, { moments: [one], treeId: WEAVE_A }, { moments: [one], momentIds: ['mSame'] }, { moments: [one], memoIds: ['mSame'] },
    { moments: [] }, { moments: 'mSame' }, { moments: null }, { moments: [one, one] }, { moments: [one, { ...one, memo: true }] }, { moments: ['mSame'] }, { moments: [null] },
    { moments: [{ treeId: WEAVE_A }] }, { moments: [{ momentId: 'mSame' }] }, { moments: [pair(WEAVE_B, 'mHead')] }, { moments: [pair(WEAVE_A, 'm없음')] },
    { moments: Array.from({ length: 201 }, (_, i) => pair(WEAVE_BIG, 'g' + (i % 200))) },
    { moments: [pair(WEAVE_A, 'mOut')] },
    ...['', '   ', '가'.repeat(101), '\u200b\u200b', 'data:text/plain,x', 7, null, ['제목']].map((title) => ({ moments: [one], title })),
    ...['', '   ', '가'.repeat(25), '\u200b\u200b', 'data:text/plain,x', 7, null, ['이름']].map((who) => ({ moments: [one], who })),
    ...[{}, { cover: 4 }, { cover: -1 }, { cover: '1' }, { cover: 1.5 }, { photos: [0] }, { cover: 0, photos: [1] }, { cover: 0, photos: [-1] }, { cover: 0, photos: [0.5] }, { cover: 0, photos: [0, 0] }, { cover: 0, photos: ['m1'] }, { cover: 0, photos: 0 }, { cover: 0, image: 'data:image/png;base64,aa' }, 'art', null, [0]]
      .map((art) => ({ moments: [one], art })),
    // 표지 사진은 coverId 가 받는 것과 같은 조건이다: 책에 담긴 영상 순간만. 탈락한 순간과 링크 순간은 받지 않는다
    { moments: [one, pair(WEAVE_A, 'mOut'), pair(WEAVE_A, 'mShort')], art: { cover: 0, photos: [1] } },
    { moments: [one, pair(WEAVE_A, 'mPage')], art: { cover: 0, photos: [1] } },
    { moments: [one, pair(WEAVE_B, 'mSame'), pair(WEAVE_A, 'mHead'), pair(WEAVE_A, 'mShort')], art: { cover: 0, photos: [0, 1, 2, 3] } },
    // 전의 요청도 같은 검사를 받는다. coverId 와 art 는 함께 오지 않는다
    { treeId: WEAVE_A, coverId: 'mSame', art: { cover: 0 } }, { treeId: WEAVE_A, coverId: 'mSame', art: { cover: 0, photos: [0] } },
    { treeId: WEAVE_A, at: AT1 }, { treeId: WEAVE_A, title: '' }, { treeId: WEAVE_A, who: '가'.repeat(25) }, { treeId: WEAVE_A, art: { cover: 9 } },
    { treeId: WEAVE_A, momentIds: ['mSame', 'mPage'], art: { cover: 0, photos: [1] } }, { treeId: WEAVE_A, art: { cover: 0, photos: [3] } }
  ]) await assert.rejects(() => send(body), isCode(400, 'invalid_story'), JSON.stringify(body).slice(0, 80));
  // 남의 트리 번호와 없는 트리 번호를 섞으면 책 전체를 거절한다(없는 책과 같은 답)
  for (const treeId of [THEIRS, 'treeNone111']) await assert.rejects(() => send({ moments: [one, pair(treeId, 'mSame')] }), isCode(404, 'story_not_found'), treeId);
  await assert.rejects(() => send({ moments: [one] }, stranger), isCode(404, 'story_not_found'));
  assert.equal(await count(), n, '거절한 요청은 책을 남기지 않는다');

  // 4) 트리 수 한도. 트리마다 전용 값을 한 번씩만 읽고, 한도를 넘는 요청은 읽기 전에 거절한다
  const read = box.extras.get;
  let reads = 0;
  box.extras.get = (input) => { reads += 1; return read.call(box.extras, input); };
  try {
    await assert.rejects(() => send({ moments: MANY.map((id) => pair(id, 'k0')) }), isCode(400, 'invalid_story'));
    assert.equal(reads, 0, '트리 수 한도를 넘으면 전용 값을 읽지 않는다');
    const most = (await send({ moments: MANY.slice(0, STORY_LIMITS.trees).map((id) => pair(id, 'k0')) })).book;
    assert.deepEqual([most.moments.length, most.title, reads], [STORY_LIMITS.trees, '작은 트리 0', STORY_LIMITS.trees]);
    reads = 0;
    const big = Array.from({ length: 200 }, (_, i) => pair(WEAVE_BIG, 'g' + i));
    // 5) 사본 한도. 200개까지 받되 60000바이트를 넘으면 보내지 않는다
    await assert.rejects(() => send({ moments: big }), isCode(413, 'story_too_large'));
    assert.equal(reads, 1, '순간 200개가 한 트리의 것이면 전용 값은 한 번 읽는다');
    const half = (await send({ moments: big.slice(0, 100).reverse() })).book;
    assert.deepEqual([half.moments.length, half.moments[0].id, half.moments[99].id, half.title], [100, 'm1', 'm100', '큰 트리']);
    await fits(half.bookId, '큰 책');
  } finally { box.extras.get = read; }
  assert.equal(STORY_LIMITS.trees, 30, '화면이 한 권에 담는 순간은 서른까지다');
  const longest = Array.from({ length: STORY_LIMITS.moments }, (_, i) => ({ treeId: 'x'.repeat(80), momentId: String(i).padStart(120, 'x'), memo: true }));
  assert.ok(bytes({ moments: longest, title: '가'.repeat(100), who: '가'.repeat(24), art: { cover: 3, photos: [0, 1, 2] } }) <= STORY_LIMITS.bodyBytes, '가장 긴 요청도 본문 한도 안이다');
  // 가장 촘촘한 책: 순간 200개가 칸 열하나(번호 · 영상 · 시작 · 끝 · 통째 · 제목 · 링크 · 메모 · 느낌 · 세로 · 담은 날)를 모두 가지고, 제목 · 누구의 이야기 · 표지도 가장 길다.
  // 한마디와 메모는 한 순간에 함께 실리지 않는다(메모가 있으면 메모만).
  // 새 칸을 넣고도 책 한도(60000) 안이고, 표의 제약이 재는 크기(65536)를 넘지 않는다.
  const dense = (await send({ moments: wideIds(0, 200).map((id) => pair(WEAVE_WIDE, id, true)), title: '가'.repeat(100), who: '가'.repeat(24), art: { cover: 3, photos: [0, 1, 2] } })).book;
  assert.deepEqual(dense.moments[199], {
    id: 'm200', videoId: VIDEO, start: 1.25, end: 2.5, whole: true, title: WIDE_TITLE, links: [], memo: WIDE_MEMO, shape: '귀여움', vertical: true, at: AT1 + 199
  });
  assert.deepEqual([dense.moments.length, dense.art, dense.cover], [200, { cover: 3, photos: ['m1', 'm2', 'm3'] }, 'm1']);
  const kept = await fits(dense.bookId, '가장 촘촘한 책');
  const added = jsonbTextBytes(kept.book) - bytes(kept.book);
  assert.ok(bytes(kept.book) > STORY_LIMITS.bookBytes - 100, '책 한도에 닿을 만큼 크다: ' + bytes(kept.book));
  assert.equal(added, 200 * 21 + 199 + 14, '칸 열하나인 순간 하나에 빈칸 21개, 순간 사이에 199개, 책의 칸들에 14개가 붙는다');
  assert.ok(STORY_LIMITS.bookBytes + added <= TABLE_TEXT_BYTES, '책 한도에 꼭 맞는 책도 표의 제약 안이다');
  const old200 = (await send({ treeId: WEAVE_WIDE, memoIds: wideIds(0, 200) })).book;
  assert.deepEqual([old200.moments.length, old200.moments[0].id], [200, 'w0']);
  await fits(old200.bookId, '전의 요청으로 만든 가장 촘촘한 책');

  // 6) 전의 요청(지금 화면이 보내는 것)은 그대로 받는다. 번호는 순간 번호이고, 그 책에는 느낌 · 세로 · 담은 날을 넣지 않는다.
  //    날짜와 느낌을 그리는 화면이 나오기 전에 그 값이 먼저 나가지 않게 하려는 것이다. 메모를 고르든, 엮은 제목과 표지를 붙이든 같다
  const plain = (book) => book.moments.every((item) => !('shape' in item) && !('vertical' in item) && !('at' in item));
  const old = (await send({ treeId: WEAVE_A, momentIds: ['mSame', 'mShort', 'mHead'], memoIds: [], coverId: 'mShort' })).book;
  assert.deepEqual(old.moments, [
    { id: 'mSame', videoId: VIDEO, start: 3, end: 9, title: 'A 영상', links: [] },
    { id: 'mShort', videoId: VIDEO, start: 0, end: 0, title: '쇼츠', links: [] },
    { id: 'mHead', videoId: VIDEO, start: 0, end: 0, links: [] }
  ]);
  const oldMemo = (await send({ treeId: WEAVE_A, memoIds: ['mSame', 'mPage'] })).book;
  assert.deepEqual([oldMemo.moments.map((item) => item.memo), plain(oldMemo), plain(old200)], [['A 메모-비밀', undefined, undefined, '글 메모-비밀', undefined], true, true]);
  assert.deepEqual([old.title, old.cover, 'art' in old, 'who' in old], ['첫 트리', 'mShort', false, false]);
  // 전의 요청에도 엮은 제목 · 누구의 이야기 · 표지를 붙일 수 있다. 사진의 자리는 고른 차례(고르지 않으면 트리 차례)에서 센다
  const dressed = (await send({ treeId: WEAVE_A, momentIds: ['mSame', 'mOut', 'mShort'], title: '엮은 제목', who: '고양이', art: { cover: 1, photos: [2] } })).book;
  assert.deepEqual([dressed.title, dressed.who, dressed.art, dressed.cover, dressed.moments.map((item) => item.id)], ['엮은 제목', '고양이', { cover: 1, photos: ['mShort'] }, 'mShort', ['mSame', 'mShort']]);
  const inTree = (await send({ treeId: WEAVE_A, art: { cover: 0, photos: [5, 0] } })).book;
  assert.deepEqual([inTree.art, inTree.cover, inTree.moments.map((item) => item.id)], [{ cover: 0, photos: ['mFlat', 'mSame'] }, 'mFlat', ['mSame', 'mHead', 'mShort', 'mPage', 'mFlat']]);
  assert.deepEqual([plain(dressed), plain(inTree)], [true, true]);

  // 7) 엮은 책도 차단 · 쓰기 제한 · 정지 · 탈퇴 대기를 따른다
  const bookId = bare.bookId;
  const opens = async (viewerSubjectId) => (await service.open({ bookId, viewerSubjectId })).book.bookId === bookId;
  await box.community.blockOwner({ productId, blockerSubjectId: viewer, blockedSubjectId: owner });
  await assert.rejects(() => service.open({ bookId, viewerSubjectId: viewer }), isCode(404, 'share_unviewable'));
  assert.equal(await opens(null), true);
  await box.community.unblockOwner({ productId, blockerSubjectId: viewer, blockedSubjectId: owner });
  const apply = (kind, endsAt) => box.community.applySanction({ productId, subjectId: owner, kind, reason: kind, endsAt, actorSubjectId: 'ops', at: CLOCK });
  await apply('restrict_write', FUTURE);
  assert.equal(await opens(viewer), true);
  await assert.rejects(() => send({ moments: [one] }), isCode(403, 'member_write_restricted'));
  await apply('lift', null);
  await apply('suspend', FUTURE);
  for (const who of [viewer, owner, null]) await assert.rejects(() => service.open({ bookId, viewerSubjectId: who }), isCode(404, 'story_not_found'));
  await apply('lift', null);
  assert.equal(await opens(viewer), true);
  await box.pend(true);
  for (const who of [viewer, owner]) await assert.rejects(() => service.open({ bookId, viewerSubjectId: who }), isCode(404, 'story_not_found'));
  await box.pend(false);
  assert.equal(await opens(viewer), true);
}

test('엮은 책: 여러 트리의 짝 · 엮은 제목과 표지 · 느낌과 세로와 담은 날 · 메모가 새지 않음 · 받지 않는 요청 · 트리 수와 사본 한도 · 전의 요청 · 차단과 제재', async () => {
  const box = world('lt-story-weave');
  await wovenChecks({
    ...box, owner: OWNER, viewer: VIEWER, stranger: 'storyStranger1', hash: (key) => key,
    pend: async (pending) => box.community.setPendingDeletion({ productId: box.productId, subjectId: OWNER, pending })
  });
});

test('날짜와 표지가 생기기 전의 사본은 그대로 열리고, 사본의 표지 값이 책에 없는 순간을 가리키면 내보내지 않는다', async () => {
  const box = world('lt-story-old-art');
  const moments = [{ id: 'm1', videoId: VIDEO, start: 0, end: 5, title: '옛 순간', links: [] }, { id: 'm2', videoId: VIDEO, start: 1, end: 2, links: [], shape: '하트', vertical: true, at: AT1 }];
  const put = async (tail, book) => { const bookId = 'sb.' + tail.repeat(43); await box.repo.insert({ productId: box.productId, bookId, subjectId: OWNER, treeId: TREE, book }); return (await box.service.open({ bookId })).book; };
  const plain = await put('p', { title: '옛 책', moments: moments.slice(0, 1) });
  assert.deepEqual(plain, { bookId: plain.bookId, title: '옛 책', sentAt: plain.sentAt, moments: moments.slice(0, 1) });
  const drawn = await put('q', { title: '엮은 책', who: '고양이', cover: 'm2', art: { cover: 3, photos: ['m2', 'm1'] }, moments });
  assert.deepEqual(drawn, { bookId: drawn.bookId, title: '엮은 책', sentAt: drawn.sentAt, cover: 'm2', who: '고양이', art: { cover: 3, photos: ['m2', 'm1'] }, moments });
  for (const [tail, art] of [['r', { cover: 9, photos: [] }], ['s', { cover: 1, photos: ['m9'] }], ['t', { cover: 1, photos: ['m1', 'm2', 'm1', 'm2'] }], ['u', 'art']]) {
    assert.equal('art' in await put(tail, { title: '틀린 표지', art, moments }), false, tail);
  }
  for (const [tail, who] of [['v', 7], ['w', '']]) assert.equal('who' in await put(tail, { title: '틀린 이름', who, moments }), false, tail);
});

const DATABASE_URL = process.env.LOVETREE_TEST_DATABASE_URL ?? '';
const skip = DATABASE_URL ? false : 'isolated PostgreSQL unavailable';

async function runSql(pool, sql) {
  const lines = sql.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n');
  // $$ 로 감싼 DO 블록 안의 세미콜론은 문장 구분자가 아니므로 건너뛰고 분리한다.
  const statements = [];
  let buf = '', quoted = false, i = 0;
  while (i < lines.length) {
    if (lines.startsWith('$$', i)) { quoted = !quoted; buf += '$$'; i += 2; continue; }
    const c = lines[i];
    if (c === ';' && !quoted) { if (buf.trim()) statements.push(buf.trim()); buf = ''; }
    else buf += c;
    i++;
  }
  if (buf.trim()) statements.push(buf.trim());
  for (const statement of statements) await pool.query(statement);
}

test('PostgreSQL: 사본·제재·차단·탈퇴·되살리기·마이그레이션 두 번·표가 없을 때', { skip }, async () => {
  const { applySchema, createPool, createWorkspaceRepo } = await import('../server/db/postgres.js');
  const { createV5StoryBooksRepo } = await import('../server/db/v5-story-books-postgres.js');
  const { createV5TreeExtrasRepo } = await import('../server/db/v5-tree-extras-postgres.js');
  const { createCommunityRepo } = await import('../server/db/community-postgres.js');
  const { createMomentCommunityRepo } = await import('../server/db/moment-community-postgres.js');
  const { createAccountRepo } = await import('../server/db/account-postgres.js');
  const { subjectHash } = await import('../server/account-service.js');
  const { assertIsolatedTestDatabase } = await import('../server/testing/isolated-test-database.js');
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 4 });
  const tag = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const productId = 'lt-' + tag;
  const owner = 'owner' + tag;
  const viewer = 'viewer' + tag;
  const leaver = 'leaver' + tag;
  const migration = await readFile(new URL('../server/db/migrations/v5-story-books-261223.sql', import.meta.url), 'utf8');
  const rollback = await readFile(new URL('../server/db/rollbacks/v5-story-books-261223-rollback.sql', import.meta.url), 'utf8');
  const accounts = createAccountRepo(pool);
  const leave = (subjectId) => accounts.deleteAll({ productId, subjectId, subjectHash: subjectHash(subjectId) });
  try {
    await applySchema(pool);
    await runSql(pool, migration);
    await runSql(pool, migration);
    const columns = await pool.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'lovetree_v5_story_books'
        ORDER BY ordinal_position`
    );
    assert.deepEqual(columns.rows.map((row) => row.column_name), ['product_id', 'book_id', 'subject_id', 'tree_id', 'book', 'created_at', 'hidden_at']);
    const workspace = createWorkspaceRepo(pool);
    const extras = createV5TreeExtrasRepo(pool);
    const repo = createV5StoryBooksRepo(pool);
    const community = createMomentCommunityRepo(createCommunityRepo(pool), pool);
    const service = createV5StoryBookService({
      repo, workspaceRepo: workspace, extrasRepo: extras, communityRepo: community, productId
    });
    const saveTree = async (subjectId, title, revision, key) => {
      const saved = await workspace.commit({
        productId, subjectId, doc: document(title), expectedRevision: revision, clientKey: key,
        requestHash: (key + 'a'.repeat(64)).slice(0, 64)
      });
      assert.equal(saved.status, 'saved');
      await extras.save({ productId, subjectId, treeId: TREE, extras: extrasBody });
      return saved;
    };
    await saveTree(owner, '처음 제목', 0, 'pg-plant');
    const sent = await service.send({ subjectId: owner, body: { treeId: TREE, memoIds: ['mRoot', 'mData'] } });
    assertSnapshot(sent.book);
    assertNoLeak(sent.book, owner);
    const stored = await repo.find({ productId, bookId: sent.book.bookId });
    assert.deepEqual(Object.keys(stored.book).sort(), ['moments', 'title']);
    assertNoLeak(stored.book, owner);
    assert.equal(dumped(stored.book).includes(owner), false);
    const picked = await service.send({ subjectId: owner, body: { treeId: TREE, momentIds: ['mData', 'mRoot'], coverId: 'mRoot' } });
    const kept2 = await service.open({ bookId: picked.book.bookId });
    assert.deepEqual([kept2.book.moments.map((item) => item.id), kept2.book.cover], [['mData', 'mRoot'], 'mRoot']);
    assert.deepEqual(kept2.book, picked.book);
    await service.remove({ subjectId: owner, bookId: picked.book.bookId });
    await saveTree(owner, '바꾼 제목', 1, 'pg-edit');
    await extras.save({
      productId, subjectId: owner, treeId: TREE,
      extras: { extra: { moments: { mRoot: { memo: '새 메모', start: 9, end: 10 } } } }
    });
    const again = await service.open({ bookId: sent.book.bookId, viewerSubjectId: viewer });
    assert.equal(again.book.title, '처음 제목');
    assert.equal(again.book.moments[0].note, undefined);
    assert.equal(again.book.moments[0].memo, CHOSEN);
    assertNoLeak(again.book, owner);

    await community.blockOwner({ productId, blockerSubjectId: viewer, blockedSubjectId: owner });
    await assert.rejects(() => service.open({ bookId: sent.book.bookId, viewerSubjectId: viewer }), isCode(404, 'share_unviewable'));
    assert.equal((await service.open({ bookId: sent.book.bookId, viewerSubjectId: null })).book.bookId, sent.book.bookId);
    await community.unblockOwner({ productId, blockerSubjectId: viewer, blockedSubjectId: owner });
    await community.blockOwner({ productId, blockerSubjectId: owner, blockedSubjectId: viewer });
    await assert.rejects(() => service.open({ bookId: sent.book.bookId, viewerSubjectId: viewer }), isCode(404, 'share_unviewable'));
    assert.equal((await service.open({ bookId: sent.book.bookId, viewerSubjectId: owner })).book.bookId, sent.book.bookId);
    await community.unblockOwner({ productId, blockerSubjectId: owner, blockedSubjectId: viewer });

    const apply = (kind, endsAt) => community.applySanction({
      productId, subjectId: owner, kind, reason: kind, endsAt, actorSubjectId: 'ops', at: CLOCK
    });
    await apply('warn', FUTURE);
    assert.equal((await service.open({ bookId: sent.book.bookId, viewerSubjectId: viewer })).book.bookId, sent.book.bookId);
    await apply('restrict_write', FUTURE);
    assert.equal((await service.open({ bookId: sent.book.bookId, viewerSubjectId: viewer })).book.bookId, sent.book.bookId);
    await assert.rejects(
      () => service.send({ subjectId: owner, body: { treeId: TREE, memoIds: [] } }),
      isCode(403, 'member_write_restricted')
    );
    for (const kind of ['suspend', 'suspend_permanent', 'force_withdraw']) {
      await apply('lift', null);
      await apply(kind, kind === 'suspend' ? FUTURE : null);
      await assert.rejects(() => service.open({ bookId: sent.book.bookId, viewerSubjectId: viewer }), isCode(404, 'story_not_found'));
      await assert.rejects(() => service.open({ bookId: sent.book.bookId, viewerSubjectId: owner }), isCode(404, 'story_not_found'));
    }
    await apply('lift', null);
    assert.equal((await service.open({ bookId: sent.book.bookId, viewerSubjectId: owner })).book.bookId, sent.book.bookId);

    await accounts.requestPendingDeletion({ productId, subjectId: owner, subjectHash: subjectHash(owner) });
    await assert.rejects(() => service.open({ bookId: sent.book.bookId, viewerSubjectId: viewer }), isCode(404, 'story_not_found'));
    assert.equal((await repo.find({ productId, bookId: sent.book.bookId })).book.title, '처음 제목');
    await accounts.cancelPendingDeletion({ productId, subjectHash: subjectHash(owner) });
    assert.equal((await service.open({ bookId: sent.book.bookId, viewerSubjectId: viewer })).book.bookId, sent.book.bookId);

    const reported = await service.report({
      subjectId: viewer, bookId: sent.book.bookId, reason: '이유', clientKey: 'pg-report-' + tag
    });
    assert.equal(reported.targetKind, 'story');
    const ops = createCommunityService({
      communityRepo: community, shareRepo: {}, workspaceRepo: workspace, productId,
      storyBooksRepo: repo, admin: { roleFor: async () => 'admin' }
    });
    const opsRows = await ops.reports({ subjectId: 'ops' });
    const storyRow = opsRows.find((row) => row.targetKind === 'story' && row.shareId === sent.book.bookId);
    assert.equal(storyRow.story.missing, false);
    assert.deepEqual([storyRow.story.moments[0].note, storyRow.story.moments[0].memo], [undefined, CHOSEN]);
    const hidden = await ops.moderate({ subjectId: 'ops' }, reported.id, { status: 'resolved', visibility: 'hidden' });
    assert.equal(hidden.hidden, true);
    await assert.rejects(() => service.open({ bookId: sent.book.bookId, viewerSubjectId: owner }), isCode(404, 'story_not_found'));
    assert.equal((await service.listMine({ subjectId: owner })).books.find((item) => item.bookId === sent.book.bookId).operatorHidden, true);
    const audit = await pool.query(
      `SELECT action FROM lovetree_community_moderation_audit WHERE product_id = $1`, [productId]
    );
    assert.equal(audit.rows.some((row) => row.action === 'resolved'), true);
    assert.equal(audit.rows.some((row) => row.action === 'hide_share'), false);
    const hiddenShares = await pool.query(
      `SELECT 1 FROM lovetree_community_hidden_shares WHERE product_id = $1`, [productId]
    );
    assert.equal(hiddenShares.rowCount, 0);
    const restored = await ops.moderate({ subjectId: 'ops' }, reported.id, { status: 'dismissed', visibility: 'visible' });
    assert.equal(restored.hidden, false);
    assert.equal((await service.open({ bookId: sent.book.bookId, viewerSubjectId: owner })).book.bookId, sent.book.bookId);

    await service.remove({ subjectId: owner, bookId: sent.book.bookId });
    assert.equal(await repo.find({ productId, bookId: sent.book.bookId }), null);
    await assert.rejects(() => service.open({ bookId: sent.book.bookId, viewerSubjectId: null }), isCode(404, 'story_not_found'));

    await saveTree(leaver, '처음 제목', 0, 'pg-leaver');
    const leaving = await service.send({ subjectId: leaver, body: { treeId: TREE, memoIds: [] } });
    await leave(leaver);
    assert.equal(await repo.find({ productId, bookId: leaving.book.bookId }), null);

    await runSql(pool, rollback);
    await runSql(pool, rollback); // 두 번 실행해도 안전하다
    const gone = await pool.query(`SELECT to_regclass('lovetree_v5_story_books') AS name`);
    assert.equal(gone.rows[0].name, null);
    assert.equal(await repo.find({ productId, bookId: 'sb.' + 'b'.repeat(43) }), null);
    assert.deepEqual(await service.listMine({ subjectId: owner }), { books: [] });
    const kept = await workspace.load({ productId, subjectId: owner });
    await saveTree(owner, '처음 제목', kept.revision, 'pg-after-drop');
    await assert.rejects(
      () => service.send({ subjectId: owner, body: { treeId: TREE, memoIds: [] } }),
      isCode(503, 'story_store_unavailable')
    );
    await leave(owner);
  } finally {
    await runSql(pool, migration);
    await pool.query('DELETE FROM lovetree_community_member_sanctions WHERE product_id = $1', [productId]).catch(() => {});
    await pool.query('DELETE FROM lovetree_community_moderation_audit WHERE product_id = $1', [productId]).catch(() => {});
    await pool.query('DELETE FROM lovetree_community_reports WHERE product_id = $1', [productId]).catch(() => {});
    await pool.query('DELETE FROM lovetree_community_blocks WHERE product_id = $1', [productId]).catch(() => {});
    await pool.query('DELETE FROM lovetree_account_delete_pending WHERE product_id = $1', [productId]).catch(() => {});
    await pool.query('DELETE FROM lovetree_account_deletions WHERE product_id = $1', [productId]).catch(() => {});
    for (const subjectId of [owner, viewer, leaver]) await leave(subjectId).catch(() => {});
    await pool.end();
  }
});

test('PostgreSQL: 엮은 책 — 여러 트리의 짝 · 엮은 제목과 표지 · 느낌과 세로와 담은 날 · 메모가 새지 않음 · 트리 수와 사본 한도 · 표의 제약 · 전의 요청 · 차단과 제재 · 탈퇴 대기', { skip }, async () => {
  const { applySchema, createPool, createWorkspaceRepo } = await import('../server/db/postgres.js');
  const { createV5StoryBooksRepo } = await import('../server/db/v5-story-books-postgres.js');
  const { createV5TreeExtrasRepo } = await import('../server/db/v5-tree-extras-postgres.js');
  const { createCommunityRepo } = await import('../server/db/community-postgres.js');
  const { createMomentCommunityRepo } = await import('../server/db/moment-community-postgres.js');
  const { createAccountRepo } = await import('../server/db/account-postgres.js');
  const { subjectHash } = await import('../server/account-service.js');
  const { assertIsolatedTestDatabase } = await import('../server/testing/isolated-test-database.js');
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 4 });
  const tag = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const productId = 'lt-' + tag;
  const owner = 'wowner' + tag;
  const viewer = 'wviewer' + tag;
  const stranger = 'wstranger' + tag;
  const migration = await readFile(new URL('../server/db/migrations/v5-story-books-261223.sql', import.meta.url), 'utf8');
  const accounts = createAccountRepo(pool);
  const leave = (subjectId) => accounts.deleteAll({ productId, subjectId, subjectHash: subjectHash(subjectId) });
  try {
    await applySchema(pool);
    await runSql(pool, migration);
    const workspace = createWorkspaceRepo(pool);
    const extras = createV5TreeExtrasRepo(pool);
    const repo = createV5StoryBooksRepo(pool);
    const community = createMomentCommunityRepo(createCommunityRepo(pool), pool);
    const service = createV5StoryBookService({
      repo, workspaceRepo: workspace, extrasRepo: extras, communityRepo: community, productId
    });
    await wovenChecks({
      workspace, extras, repo, community, service, productId, owner, viewer, stranger,
      hash: (key) => (key + 'a'.repeat(64)).slice(0, 64),
      pend: (pending) => (pending
        ? accounts.requestPendingDeletion({ productId, subjectId: owner, subjectHash: subjectHash(owner) })
        : accounts.cancelPendingDeletion({ productId, subjectHash: subjectHash(owner) })),
      textBytes: async (bookId) => (await pool.query(
        'SELECT octet_length(book::text) AS n FROM lovetree_v5_story_books WHERE product_id = $1 AND book_id = $2', [productId, bookId]
      )).rows[0].n
    });
    // 표의 제약은 그대로이고 살아 있다: 사본은 객체이고 글로 바꾼 길이가 65536 까지다. 넘는 사본과 객체가 아닌 사본은 표가 막는다
    const shape = await pool.query(
      `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
        WHERE conname = 'lovetree_v5_story_books_book_shape' AND conrelid = 'lovetree_v5_story_books'::regclass`
    );
    assert.match(shape.rows[0].def, /jsonb_typeof\(book\) = 'object'/);
    assert.match(shape.rows[0].def, /octet_length\(\(book\)::text\) <= 65536/);
    const raw = (tail, book) => repo.insert({ productId, bookId: 'sb.' + tail.repeat(43), subjectId: owner, treeId: WEAVE_A, book });
    await assert.rejects(() => raw('y', { title: '큰 사본', moments: [{ id: 'm1', links: [], title: 'a'.repeat(TABLE_TEXT_BYTES) }] }), /lovetree_v5_story_books_book_shape/);
    await assert.rejects(() => raw('z', [{ title: '객체가 아닌 사본' }]), /lovetree_v5_story_books_book_shape/);
    // 표와 칸은 그대로다. 새 값은 모두 사본(book) 한 칸 안에 있다
    const columns = await pool.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'lovetree_v5_story_books'
        ORDER BY ordinal_position`
    );
    assert.deepEqual(columns.rows.map((row) => row.column_name), ['product_id', 'book_id', 'subject_id', 'tree_id', 'book', 'created_at', 'hidden_at']);
    const kept = await pool.query(
      `SELECT tree_id, book FROM lovetree_v5_story_books WHERE product_id = $1 AND subject_id = $2 AND book ? 'art' ORDER BY created_at LIMIT 1`,
      [productId, owner]
    );
    assert.deepEqual([kept.rows[0].tree_id, kept.rows[0].book.title, kept.rows[0].book.who, kept.rows[0].book.art, kept.rows[0].book.moments[1].at], [WEAVE_B, '내가 사랑한 9일', '우리 고양이', { cover: 2, photos: ['m4', 'm1', 'm6'] }, AT1]);
    // 탈퇴하면 엮은 책도 함께 삭제된다
    await leave(owner);
    assert.equal((await repo.countByOwner({ productId, subjectId: owner })).n, 0);
  } finally {
    await pool.query('DELETE FROM lovetree_community_member_sanctions WHERE product_id = $1', [productId]).catch(() => {});
    // 제재가 남긴 운영 기록을 치운다. 남으면 같은 DB 에서 다음 시험 파일이 스키마를 다시 적용할 때 운영 기록의 옛 제약에 걸린다
    await pool.query('DELETE FROM lovetree_community_moderation_audit WHERE product_id = $1', [productId]).catch(() => {});
    await pool.query('DELETE FROM lovetree_community_reports WHERE product_id = $1', [productId]).catch(() => {});
    await pool.query('DELETE FROM lovetree_community_blocks WHERE product_id = $1', [productId]).catch(() => {});
    await pool.query('DELETE FROM lovetree_account_delete_pending WHERE product_id = $1', [productId]).catch(() => {});
    await pool.query('DELETE FROM lovetree_account_deletions WHERE product_id = $1', [productId]).catch(() => {});
    for (const subjectId of [owner, viewer, stranger]) await leave(subjectId).catch(() => {});
    await pool.end();
  }
});
