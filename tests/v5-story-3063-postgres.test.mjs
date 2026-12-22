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
import { createV5StoryBookService, STORY_LIMITS } from '../server/v5-story-book-service.js';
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
        moment('mRoot', null, { url: YT, title: '영상 순간', note: SECRET_MAIL + ' 한마디' }),
        moment('mPage', 'mRoot', { url: PAGE, title: '글 순간', note: '쪽지', links: ['mRoot'] }),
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
  for (const key of ['subjectId', 'subject_id', 'email', 'put', 'ticks', 'note', 'image']) {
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
  assert.equal(root.memo, CHOSEN);
  assert.deepEqual(root.links, []);
  const page = book.moments[1];
  assert.equal(page.videoId, undefined);
  assert.deepEqual(page.links, [PAGE]);
  assert.equal(page.memo, undefined);
  const pasted = book.moments[2];
  assert.equal(pasted.videoId, VIDEO);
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
  await assert.rejects(() => box.service.open({ bookId, viewerSubjectId: VIEWER }), isCode(404, 'story_not_found'));
  assert.equal((await box.service.open({ bookId, viewerSubjectId: null })).book.bookId, bookId);
  assert.equal((await box.service.open({ bookId, viewerSubjectId: OWNER })).book.bookId, bookId);
  await box.community.unblockOwner({ productId: PRODUCT, blockerSubjectId: VIEWER, blockedSubjectId: OWNER });
  assert.equal((await box.service.open({ bookId, viewerSubjectId: VIEWER })).book.bookId, bookId);
  await box.community.blockOwner({ productId: PRODUCT, blockerSubjectId: OWNER, blockedSubjectId: VIEWER });
  await assert.rejects(() => box.service.open({ bookId, viewerSubjectId: VIEWER }), isCode(404, 'story_not_found'));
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
  const sent = await box.service.send({ subjectId: OWNER, body: { treeId: TREE, memoIds: [] } });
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
    admin: { roleFor: async () => 'admin' }
  });
  const rows = await ops.reports({ subjectId: 'ops' });
  assert.equal(rows.some((row) => row.targetKind === 'story' && row.shareId === sent.book.bookId), true);
  assert.equal(rows.some((row) => row.targetKind === 'share'), true);
  assert.equal(rows.some((row) => row.targetKind === 'comment'), true);
  await box.service.remove({ subjectId: OWNER, bookId: sent.book.bookId });
  const after = await box.community.createReport({
    productId: PRODUCT, reportId: 'story-report-2', shareId: sent.book.bookId,
    subjectId: VIEWER, reason: '없앤 뒤', clientKey: 'report-4'
  });
  assert.equal(after.targetKind, 'story');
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
  assert.doesNotMatch(migration, /\bemail\s+text\b/i);
  assert.match(rollback, /DROP TABLE IF EXISTS lovetree_v5_story_books/);
  assert.match(rollback, /information_schema\.tables/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS lovetree_v5_story_books/);
  assert.match(schema, /lovetree_v5_story_books_workspace_fk/);
});

const DATABASE_URL = process.env.LOVETREE_TEST_DATABASE_URL ?? '';
const skip = DATABASE_URL ? false : 'isolated PostgreSQL unavailable';

async function runSql(pool, sql) {
  const statements = sql
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean);
  for (const statement of statements) await pool.query(statement);
}

test('PostgreSQL: 사본·제재·차단·탈퇴·되살리기·마이그레이션 두 번·표가 없을 때', { skip }, async () => {
  const { applySchema, createPool, createWorkspaceRepo } = await import('../server/db/postgres.js');
  const { createV5StoryBooksRepo } = await import('../server/db/v5-story-books-postgres.js');
  const { createV5TreeExtrasRepo } = await import('../server/db/v5-tree-extras-postgres.js');
  const { createCommunityRepo } = await import('../server/db/community-postgres.js');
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
    assert.deepEqual(columns.rows.map((row) => row.column_name), ['product_id', 'book_id', 'subject_id', 'tree_id', 'book', 'created_at']);
    const workspace = createWorkspaceRepo(pool);
    const extras = createV5TreeExtrasRepo(pool);
    const repo = createV5StoryBooksRepo(pool);
    const community = createCommunityRepo(pool);
    const service = createV5StoryBookService({
      repo, workspaceRepo: workspace, extrasRepo: extras, communityRepo: community, productId
    });
    const saveTree = async (subjectId, title, revision, key) => {
      const saved = await workspace.commit({
        productId, subjectId, doc: document(title), expectedRevision: revision, clientKey: key, requestHash: key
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
    await saveTree(owner, '바꾼 제목', 1, 'pg-edit');
    await extras.save({
      productId, subjectId: owner, treeId: TREE,
      extras: { extra: { moments: { mRoot: { memo: '새 메모', start: 9, end: 10 } } } }
    });
    const again = await service.open({ bookId: sent.book.bookId, viewerSubjectId: viewer });
    assert.equal(again.book.title, '처음 제목');
    assert.equal(again.book.moments[0].memo, CHOSEN);
    assertNoLeak(again.book, owner);

    await community.blockOwner({ productId, blockerSubjectId: viewer, blockedSubjectId: owner });
    await assert.rejects(() => service.open({ bookId: sent.book.bookId, viewerSubjectId: viewer }), isCode(404, 'story_not_found'));
    assert.equal((await service.open({ bookId: sent.book.bookId, viewerSubjectId: null })).book.bookId, sent.book.bookId);
    await community.unblockOwner({ productId, blockerSubjectId: viewer, blockedSubjectId: owner });
    await community.blockOwner({ productId, blockerSubjectId: owner, blockedSubjectId: viewer });
    await assert.rejects(() => service.open({ bookId: sent.book.bookId, viewerSubjectId: viewer }), isCode(404, 'story_not_found'));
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
      admin: { roleFor: async () => 'admin' }
    });
    const opsRows = await ops.reports({ subjectId: 'ops' });
    assert.equal(opsRows.some((row) => row.targetKind === 'story'), true);

    await service.remove({ subjectId: owner, bookId: sent.book.bookId });
    assert.equal(await repo.find({ productId, bookId: sent.book.bookId }), null);
    await assert.rejects(() => service.open({ bookId: sent.book.bookId, viewerSubjectId: null }), isCode(404, 'story_not_found'));

    await saveTree(leaver, '처음 제목', 0, 'pg-leaver');
    const leaving = await service.send({ subjectId: leaver, body: { treeId: TREE, memoIds: [] } });
    await leave(leaver);
    assert.equal(await repo.find({ productId, bookId: leaving.book.bookId }), null);

    await runSql(pool, rollback);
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
