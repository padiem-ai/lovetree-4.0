// #3135 공유 링크 차단·캐시·공개 상태 읽기 규칙 서버 시험(브라우저 없이 npm test 에서 항상 돈다).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTree, addMoment } from '../src/domain.js';
import { ApiError } from '../server/errors.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryShareRepo } from '../server/testing/memory-share-repo.js';
import { createMemoryTreeVisibilityRepo } from '../server/testing/memory-tree-visibility-repo.js';
import { createMemoryCommunityRepo } from '../server/testing/memory-community-repo.js';
import { createMemoryV5TreeExtrasRepo } from '../server/testing/memory-v5-tree-extras-repo.js';
import { createMemoryV5ShareStateRepo } from '../server/testing/memory-v5-share-state-repo.js';
import { createMemoryV5StoryBooksRepo } from '../server/testing/memory-v5-story-books-repo.js';
import { createShareService, createShareHandler } from '../server/share-service.js';
import { createCommunityService, createCommunityHandler } from '../server/community-service.js';
import { createMomentCommunityService, createMomentCommunityHandler } from '../server/moment-community-service.js';
import { createV5TreeExtrasService, createV5TreeExtrasHandler } from '../server/v5-tree-extras-service.js';
import { createV5ShareStateService, createV5ShareStateHandler } from '../server/v5-share-state-service.js';
import { createV5StoryBookService, createV5StoryBookHandler } from '../server/v5-story-book-service.js';
import { createCommunityRepo } from '../server/db/community-postgres.js';
import { applySchema, createPool } from '../server/db/postgres.js';
import { assertViewerAllowed, loadPublicShare } from '../server/public-share-access.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';
import { createProxy } from '../functions/_lib/proxy.js';
import { createTreePreview } from '../functions/_lib/tree-preview.mjs';

const PRODUCT = 'lovetree';
const CLOCK = '2026-12-13T00:00:00.000Z';
const DAY = '2026-12-13';
const SHARE = 's'.repeat(24);
const BOOK_ID = 'sb.' + 'b'.repeat(43);
const YT = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const YT2 = 'https://www.youtube.com/watch?v=AbC123xyZ_0';
const SKIP_PG = String.fromCodePoint(0xac74, 0xb108, 0xb700);
const DATABASE_URL = process.env.LOVETREE_TEST_DATABASE_URL || '';

const principal = subjectId => ({ productId: PRODUCT, subjectId });
const cookieOf = subjectId => ({ cookie: `__Host-lovetree-access=${subjectId}` });

async function fixture() {
  const workspaceRepo = createMemoryWorkspaceRepo();
  const workspace = createWorkspaceService({ repo: workspaceRepo, productId: PRODUCT });
  const shareRepo = createMemoryShareRepo();
  const visibilityRepo = createMemoryTreeVisibilityRepo();
  const communityRepo = createMemoryCommunityRepo({ now: () => CLOCK });
  let tree = createTree({ subject: '묻지', title: '주인 트리', note: '비밀 메모', emotion: '설렘', date: DAY, url: YT }, CLOCK);
  tree = addMoment(tree, { title: '둘째', note: '둘째 비밀', emotion: '기쁨', date: DAY, url: YT2 }, tree.moments[0].id, CLOCK);
  await workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-alice' });
  const bobTree = createTree({ subject: '손님', title: '밥 트리', note: '', emotion: '설렘', date: DAY, url: YT }, CLOCK);
  await workspace.write(principal('bob'), { state: { version: 1, trees: [bobTree] }, expectedRevision: 0, clientKey: 'seed-bob' });
  const carolTree = createTree({ subject: '캐롤', title: '캐롤 트리', note: '', emotion: '설렘', date: DAY, url: YT2 }, CLOCK);
  await workspace.write(principal('carol'), { state: { version: 1, trees: [carolTree] }, expectedRevision: 0, clientKey: 'seed-carol' });

  await visibilityRepo.set({ productId: PRODUCT, subjectId: 'alice', treeId: tree.id, visibility: 'public' });
  await visibilityRepo.set({ productId: PRODUCT, subjectId: 'carol', treeId: carolTree.id, visibility: 'public' });

  const share = await shareRepo.create({ productId: PRODUCT, shareId: SHARE, subjectId: 'alice', treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', momentCount: 2 });
  const carolShareId = 'c'.repeat(24);
  await shareRepo.create({ productId: PRODUCT, shareId: carolShareId, subjectId: 'carol', treeId: carolTree.id, entryMomentId: carolTree.moments[0].id, view: 'book', momentCount: 1 });
  communityRepo.seedShares([share, await shareRepo.load({ productId: PRODUCT, shareId: carolShareId })]);

  const extrasRepo = createMemoryV5TreeExtrasRepo();
  await extrasRepo.save({ productId: PRODUCT, subjectId: 'alice', treeId: tree.id, extras: { moments: {} } });
  const storyRepo = createMemoryV5StoryBooksRepo();
  await storyRepo.insert({ productId: PRODUCT, bookId: BOOK_ID, subjectId: 'alice', treeId: tree.id, book: { title: '이야기책', moments: [{ id: 'm1', links: [YT] }] } });

  const authenticate = async (request) => {
    const headers = request.headers || {};
    const auth = String(headers.authorization || '');
    let subjectId = '';
    if (auth.startsWith('Bearer ')) subjectId = auth.slice(7).trim();
    if (!subjectId) {
      const row = String(headers.cookie || '').split(';').map(part => part.trim()).find(part => part.startsWith('__Host-lovetree-access='));
      if (row) subjectId = row.slice('__Host-lovetree-access='.length);
    }
    if (!subjectId || subjectId === 'stale') throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.');
    if (subjectId === 'boom') throw new Error('auth store down');
    return principal(subjectId);
  };

  const rateLimiter = { rate: async () => {}, rateWindows: async () => {} };
  const shareService = createShareService({
    shareRepo, workspaceRepo, visibilityRepo, communityRepo, productId: PRODUCT,
    makeId: (() => { let n = 0; return () => String(++n).padStart(24, 'n'); })(),
    rateLimiter
  });
  const shareHandler = createShareHandler({ authenticate, service: shareService, workspace, productId: PRODUCT });
  const communityService = createCommunityService({
    communityRepo, shareRepo, workspaceRepo, visibilityRepo, productId: PRODUCT,
    admin: { roleFor: async () => null }, makeId: (() => { let n = 0; return () => String(++n).padStart(24, 'c'); })(),
    now: () => Date.UTC(2026, 11, 13), signupAtFor: async () => CLOCK, rateLimiter
  });
  const communityHandler = createCommunityHandler({ authenticate, service: communityService, productId: PRODUCT });
  const momentService = createMomentCommunityService({
    communityRepo, shareRepo, workspaceRepo, visibilityRepo, productId: PRODUCT, rateLimiter
  });
  const momentHandler = createMomentCommunityHandler({ authenticate, service: momentService, productId: PRODUCT, fallback: communityHandler });
  const extrasHandler = createV5TreeExtrasHandler({
    authenticate, service: createV5TreeExtrasService({ repo: extrasRepo, workspaceRepo, shareRepo, visibilityRepo, communityRepo, productId: PRODUCT }), productId: PRODUCT
  });
  const shareStateRepo = createMemoryV5ShareStateRepo();
  await shareStateRepo.save({ productId: PRODUCT, shareId: SHARE, subjectId: 'alice', state: { form: 'heart', n: 1, days: 1, bare: false, looks: {} } });
  const shareStateHandler = createV5ShareStateHandler({
    authenticate, service: createV5ShareStateService({ repo: shareStateRepo, workspaceRepo, shareRepo, visibilityRepo, communityRepo, productId: PRODUCT }), productId: PRODUCT
  });
  const storyService = createV5StoryBookService({ repo: storyRepo, workspaceRepo, extrasRepo, communityRepo, productId: PRODUCT });
  const storyHandler = createV5StoryBookHandler({ authenticate, service: storyService, productId: PRODUCT });

  const pickHandler = (path) => {
    if (path.startsWith('/api/v5/tree-extras')) return extrasHandler;
    if (path.startsWith('/api/v5/share-state')) return shareStateHandler;
    if (path.startsWith('/api/v5/story-books')) return storyHandler;
    if (path.startsWith('/api/public/shares/') || path.startsWith('/api/public/visits/') || path.startsWith('/api/visits/') || path.startsWith('/api/shares') || path.startsWith('/api/trees/')) return shareHandler;
    return momentHandler; // 안쪽에서 communityHandler 로 fallback
  };
  const call = async (method, path, { headers = {}, body = null, query = '' } = {}) => {
    const req = { method, path, query: new URLSearchParams(query), headers: { ...headers, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : '' };
    return pickHandler(path)(req);
  };
  return { workspaceRepo, workspace, shareRepo, visibilityRepo, communityRepo, extrasRepo, tree, bobTree, carolTree, carolShareId, shareService, storyService, storyRepo, call };
}

test('#3135 한 트리 책에도 원본 짝을 보관하되 보내기·읽기·운영 목록에는 책 번호만 쓴다', async () => {
  const { tree, storyService, storyRepo, communityRepo, workspaceRepo } = await fixture();
  const subjectId = 'alice', productId = PRODUCT;
  const [first, last] = tree.moments;
  const body = { treeId: tree.id, coverId: last.id };
  const { book } = await storyService.send({ subjectId, body });
  const { bookId } = book;
  const raw = await storyRepo.find({ productId, bookId });
  assert.deepEqual(raw.book.moments.map(m => m.from), [first, last].map(m => tree.id + ':' + m.id));
  assert.deepEqual([book.cover, book.moments.map(m => m.id)], ['m2', ['m1', 'm2']]);
  await storyService.report({ subjectId: 'bob', bookId, reason: 'spam', clientKey: 'book-test' });
  const ops = createCommunityService({ communityRepo, workspaceRepo, shareRepo: {}, productId,
    storyBooksRepo: storyRepo, admin: { roleFor: async () => 'admin' } });
  const [{ story }] = await ops.reports({ subjectId: 'ops' });
  assert.deepEqual(story.moments, book.moments);
  const opened = await storyService.open({ bookId });
  assert.deepEqual(opened.book, book);
  const mine = await storyService.listMine({ subjectId, treeId: tree.id });
  assert.ok(mine.books.some(b => b.bookId === bookId));
  assert.equal(JSON.stringify(mine).includes(tree.id), false);
  assert.deepEqual(await storyService.listMine({ subjectId, treeId: 'notHere' }), { books: [] });
  for (const id of [tree.id, first.id, last.id, '"from"']) {
    assert.equal(JSON.stringify([book, opened, story]).includes(id), false);
  }
});

test('#3135 엮은 책은 같은 번호라도 원본 트리별로 가리고, 복원하면 사본 그대로 열린다', async () => {
  const { tree, workspace, storyService, storyRepo, communityRepo, visibilityRepo } = await fixture();
  const subjectId = 'alice', productId = PRODUCT, actorSubjectId = 'ops';
  const other = { ...tree, id: 'otherTree', title: '다른 트리' };
  await workspace.write(principal(subjectId), { state: { version: 1, trees: [tree, other] }, expectedRevision: 1, clientKey: 'weave' });
  const momentId = tree.moments[0].id;
  const moments = [other, tree].map(t => ({ treeId: t.id, momentId }));
  const { book } = await storyService.send({ subjectId, body: { moments, art: { cover: 1, photos: [1] } } });
  const { bookId } = book;
  const before = await storyRepo.find({ productId, bookId });
  const open = viewerSubjectId => storyService.open({ bookId, viewerSubjectId });
  const toggle = (treeId, hidden) => communityRepo.setMomentHidden({ productId, subjectId, treeId, momentId, actorSubjectId, hidden });
  const hideTree = hidden => communityRepo.setShareHidden({ productId, shareId: SHARE, actorSubjectId, hidden });
  const closed = { status: 404, code: 'story_not_found' };
  await toggle(tree.id, true);
  for (const viewer of ['alice', 'bob', 'carol', null, 'ops']) {
    const shown = (await open(viewer)).book;
    assert.deepEqual(shown.moments, book.moments.slice(0, 1));
    assert.equal('cover' in shown || 'art' in shown, false);
  }
  await toggle(other.id, true);
  await assert.rejects(open(), closed);
  await toggle(other.id, false);
  await hideTree(true);
  // #3135 한 바퀴: 여러 트리로 엮은 책은 가린 트리의 쪽만 빠지고 나머지 트리의 쪽은 열린다.
  assert.deepEqual((await open('bob')).book.moments, book.moments.slice(0, 1));
  await toggle(other.id, true);
  await assert.rejects(open('bob'), closed);
  await toggle(other.id, false);
  assert.equal((await storyService.open({ bookId: BOOK_ID })).book.title, '이야기책');
  await hideTree(false);
  await toggle(tree.id, false);
  await visibilityRepo.set({ productId, subjectId, treeId: tree.id, visibility: 'private' });
  await workspace.write(principal(subjectId), { state: { version: 1, trees: [] }, expectedRevision: 2, clientKey: 'remove' });
  assert.deepEqual((await open()).book, book);
  assert.deepEqual(await storyRepo.find({ productId, bookId }), before);
  assert.deepEqual(before.book.moments.map(m => m.from), moments.map(m => m.treeId + ':' + momentId));
  for (const id of [tree.id, other.id, momentId]) assert.equal(JSON.stringify(book).includes(id), false);
});

test('#3135 내 책 목록에서 원본을 내보내지 않고 트리별 권수를 셀 수 있다', async () => {
  const { tree, call } = await fixture();
  const list = async id => (await call('GET', '/api/v5/story-books', { headers: cookieOf('alice'), query: 'treeId=' + id })).body;
  assert.equal(JSON.stringify(await list(tree.id)).includes(tree.id), false);
  assert.equal((await list(tree.id)).books.length, 1);
  assert.deepEqual((await list('notHere')).books, []);
});

test('#3135 가림을 확인하지 못하면 새 책은 닫고, 원본 번호가 없는 옛 책은 책 자체의 가림을 따른다', async () => {
  const { tree, storyService, storyRepo, communityRepo } = await fixture();
  const { book } = await storyService.send({ subjectId: 'alice', body: { treeId: tree.id } });
  communityRepo.storyHiddenSources = async () => { throw new Error('unavailable'); };
  const closed = { status: 404, code: 'story_not_found' };
  await assert.rejects(storyService.open({ bookId: book.bookId }), closed);
  const noCheck = createV5StoryBookService({ productId: PRODUCT, repo: storyRepo });
  await assert.rejects(noCheck.open({ bookId: book.bookId }), closed);
  const fresh = await fixture();
  const offline = createV5StoryBookService({ productId: PRODUCT, repo: fresh.storyRepo, workspaceRepo: fresh.workspaceRepo });
  await assert.rejects(offline.send({ subjectId: 'alice', body: { treeId: fresh.tree.id } }), closed);
  assert.equal((await storyService.open({ bookId: BOOK_ID })).book.bookId, BOOK_ID);
  await storyRepo.setHidden({ productId: PRODUCT, bookId: BOOK_ID, hidden: true, at: CLOCK });
  await assert.rejects(storyService.open({ bookId: BOOK_ID }), closed);
});

test('#3135 자기 책은 링크로 열어도 신고할 수 없으며 남의 책은 신고할 수 있다', async () => {
  const { storyService, communityRepo } = await fixture();
  const bookId = BOOK_ID;
  const report = subjectId => storyService.report({ subjectId, bookId, reason: 'spam', clientKey: 'same-book' });
  await assert.rejects(report('alice'), { status: 400, code: 'cannot_report_own_story' });
  assert.equal(communityRepo.inspect().reports.length, 0);
  assert.equal((await storyService.open({ bookId, viewerSubjectId: 'alice' })).mine, true);
  for (const viewerSubjectId of ['bob', null]) {
    assert.notEqual((await storyService.open({ bookId, viewerSubjectId })).mine, true);
  }
  assert.equal((await report('bob')).targetKind, 'story');
  assert.equal(communityRepo.inspect().reports.length, 1);
});

function assertUnviewable(out) {
  assert.equal(out.status, 404, JSON.stringify(out.body));
  assert.equal(out.body?.error?.code, 'share_unviewable');
  assert.equal(out.body?.error?.message, '볼 수 없는 트리예요');
  assert.equal(JSON.stringify(out.body).includes('차단'), false, '응답에 차단 방향·차단 사실 문구가 없다');
  assert.equal(out.body?.tree, undefined);
  assert.match(String(out.headers?.['cache-control'] || ''), /no-store/);
}

test('#3135 차단한 사이는 공유를 읽는 모든 길(트리·순간·댓글·담아 가기·설정·이야기책)에서 404 share_unviewable 하나로 막힌다 (양방향)', async () => {
  const f = await fixture();
  const m0 = f.tree.moments[0].id;
  const paths = [
    ['GET', `/api/public/shares/${SHARE}`],
    ['GET', `/api/public/visits/${SHARE}`],
    ['GET', `/api/community/shares/${SHARE}/moments`],
    ['GET', `/api/community/shares/${SHARE}/moments/${m0}`],
    ['GET', `/api/community/shares/${SHARE}/moments/${m0}/comments`],
    ['GET', `/api/community/shares/${SHARE}/comments`],
    ['GET', `/api/community/shares/${SHARE}/stats`],
    ['GET', '/api/public/moments', 'shareId=' + SHARE],
    ['GET', '/api/v5/tree-extras', 'shareId=' + SHARE],
    ['GET', '/api/v5/share-state', 'shareId=' + SHARE],
    ['GET', `/api/v5/story-books/${BOOK_ID}`]
  ];

  // 차단 전에는 로그인한 사람과 손님 모두 열린다.
  for (const [method, path, query] of paths) {
    assert.equal((await f.call(method, path, { headers: cookieOf('bob'), query })).status, 200, path);
    assert.equal((await f.call(method, path, { query })).status, 200, 'guest ' + path);
  }

  const beforeBob = await f.workspaceRepo.load({ productId: PRODUCT, subjectId: 'bob' });
  for (const [blocker, blocked] of [['bob', 'alice'], ['alice', 'bob']]) {
    await f.communityRepo.blockOwner({ productId: PRODUCT, blockerSubjectId: blocker, blockedSubjectId: blocked });
    for (const [method, path, query] of paths) {
      assertUnviewable(await f.call(method, path, { headers: cookieOf('bob'), query }));
    }
    // 담아 가기(트리·순간 복사)도 내용을 읽어 가는 길이므로 같은 답으로 막고 저장하지 않는다.
    const saveBody = { treeId: f.bobTree.id, expectedRevision: 1, expectedSubject: 'bob' };
    for (const url of [`/api/visits/${SHARE}/tree/save`, `/api/visits/${SHARE}/moments/${m0}/save`]) {
      const out = await f.call('POST', url, {
        headers: { ...cookieOf('bob'), 'idempotency-key': 'save-block-0001' }, body: saveBody
      });
      assertUnviewable(out);
    }
    assert.deepEqual(await f.workspaceRepo.load({ productId: PRODUCT, subjectId: 'bob' }), beforeBob, '차단 중 담기가 문서를 바꾸지 않는다');

    // 이야기책 서비스 직접 호출도 같은 코드·문구다.
    await assert.rejects(() => f.storyService.open({ bookId: BOOK_ID, viewerSubjectId: 'bob' }), (e) => {
      assert.equal(e.status, 404);
      assert.equal(e.code, 'share_unviewable');
      assert.equal(e.message, '볼 수 없는 트리예요');
      return true;
    });

    // 차단이 먼저 판정돼 나만 보기(403 share_private) 여부로도 새지 않는다.
    await f.visibilityRepo.set({ productId: PRODUCT, subjectId: 'alice', treeId: f.tree.id, visibility: 'private' });
    assertUnviewable(await f.call('GET', `/api/community/shares/${SHARE}/comments`, { headers: cookieOf('bob') }));
    assertUnviewable(await f.call('GET', '/api/v5/tree-extras', { headers: cookieOf('bob'), query: 'shareId=' + SHARE }));
    await f.visibilityRepo.set({ productId: PRODUCT, subjectId: 'alice', treeId: f.tree.id, visibility: 'public' });

    // 주인과 손님은 지금처럼 열린다.
    assert.equal((await f.call('GET', `/api/public/shares/${SHARE}`, { headers: cookieOf('alice') })).status, 200);
    assert.equal((await f.call('GET', `/api/public/shares/${SHARE}`)).status, 200);
    assert.equal((await f.call('GET', `/api/v5/story-books/${BOOK_ID}`)).status, 200);
    assert.equal((await f.call('GET', `/api/v5/story-books/${BOOK_ID}`, { headers: cookieOf('alice') })).status, 200);

    await f.communityRepo.unblockOwner({ productId: PRODUCT, blockerSubjectId: blocker, blockedSubjectId: blocked });
    assert.equal((await f.call('GET', `/api/public/shares/${SHARE}`, { headers: cookieOf('bob') })).status, 200);
  }
});

test('#3135 차단 여부나 로그인 상태를 읽지 못하면 로그인한 사람에게는 열지 않고(503) 손님·만료 쿠키는 연다', async () => {
  const f = await fixture();
  const originalIsBlocked = f.communityRepo.isBlocked.bind(f.communityRepo);

  // 1) isBlocked 자체가 실패하면 로그인한 사람에게는 503 share_unavailable.
  f.communityRepo.isBlocked = async () => { throw new Error('block table down'); };
  for (const [method, path] of [
    ['GET', `/api/public/shares/${SHARE}`],
    ['GET', `/api/public/visits/${SHARE}`],
    ['GET', `/api/community/shares/${SHARE}/comments`],
    ['GET', `/api/community/shares/${SHARE}/moments`]
  ]) {
    const out = await f.call(method, path, { headers: cookieOf('bob') });
    assert.equal(out.status, 503, path);
    assert.equal(out.body.error.code, 'share_unavailable');
    assert.match(String(out.headers?.['cache-control'] || ''), /no-store/);
    assert.equal(out.body.tree, undefined);
    // 손님은 차단 조회를 부르지 않고 그대로 연다.
    assert.equal((await f.call(method, path)).status, 200, 'guest ' + path);
  }
  await assert.rejects(() => f.storyService.open({ bookId: BOOK_ID, viewerSubjectId: 'bob' }), (e) => e.status === 503 && e.code === 'share_unavailable');
  assert.equal((await f.storyService.open({ bookId: BOOK_ID, viewerSubjectId: null })).book.bookId, BOOK_ID);
  f.communityRepo.isBlocked = originalIsBlocked;

  // 2) isBlocked 함수가 없는 비정상 저장소도 로그인한 사람에게는 열지 않는다.
  await assert.rejects(
    () => assertViewerAllowed({ communityRepo: {}, productId: PRODUCT }, 'alice', 'bob'),
    (e) => e.status === 503 && e.code === 'share_unavailable'
  );

  // 3) 쿠키가 있는데 로그인 확인이 401이 아닌 이유로 실패하면 손님으로 간주하지 않고 503.
  for (const headers of [{ cookie: '__Host-lovetree-access=boom' }, { authorization: 'Bearer boom' }]) {
    const out = await f.call('GET', `/api/public/shares/${SHARE}`, { headers });
    assert.equal(out.status, 503);
    assert.equal(out.body.error.code, 'share_unavailable');
    assert.match(String(out.headers?.['cache-control'] || ''), /no-store/);
  }
  // 4) 만료된 세션(401)은 손님과 같다.
  assert.equal((await f.call('GET', `/api/public/shares/${SHARE}`, { headers: { cookie: '__Host-lovetree-access=stale' } })).status, 200);
});

test('#3135 저장된 응답(ETag·no-store)이 다른 사람에게 가지 않고 공유 취소 뒤에는 410으로 닫힌다', async () => {
  const f = await fixture();
  const guestVisit = await f.call('GET', `/api/public/visits/${SHARE}`);
  assert.equal(guestVisit.status, 200);
  assert.match(String(guestVisit.headers['cache-control']), /no-store/);
  const etag = guestVisit.headers.etag;
  assert.ok(etag);

  // 차단 전에 bob 도 같은 ETag 를 받았더라도, 차단 뒤에는 304 가 아니라 404 다.
  assert.ok([200, 304].includes((await f.call('GET', `/api/public/visits/${SHARE}`, { headers: { ...cookieOf('bob'), 'if-none-match': etag } })).status));
  await f.communityRepo.blockOwner({ productId: PRODUCT, blockerSubjectId: 'bob', blockedSubjectId: 'alice' });
  const revalidated = await f.call('GET', `/api/public/visits/${SHARE}`, { headers: { ...cookieOf('bob'), 'if-none-match': etag } });
  assertUnviewable(revalidated);
  assert.equal(revalidated.headers?.etag, undefined);
  await f.communityRepo.unblockOwner({ productId: PRODUCT, blockerSubjectId: 'bob', blockedSubjectId: 'alice' });

  // 주인이 공유를 취소하면 손님·차단 해제된 사람 모두 ETag 조건 없이도 410 share_revoked, no-store.
  const revoked = await f.call('DELETE', `/api/shares/${SHARE}`, { headers: cookieOf('alice') });
  assert.equal(revoked.status, 200);
  for (const headers of [{}, cookieOf('bob'), { ...cookieOf('bob'), 'if-none-match': etag }]) {
    for (const kind of ['shares', 'visits']) {
      const out = await f.call('GET', `/api/public/${kind}/${SHARE}`, { headers });
      assert.equal(out.status, 410);
      assert.equal(out.body.error.code, 'share_revoked');
      assert.match(String(out.headers['cache-control']), /no-store/);
      assert.equal(out.body.tree, undefined);
    }
  }
});

test('#3135 GET /api/trees/visibility 는 본인 것만 주고 질의로 다른 사람을 읽을 수 없으며 읽기 실패는 오류다', async () => {
  const f = await fixture();
  // alice 트리 중 하나를 더 만들고, 하나는 공개·하나는 비공개 + 링크만 있는 상태로 둔다.
  const second = createTree({ subject: '둘째', title: '둘째 트리', note: '', emotion: '설렘', date: DAY, url: YT2 }, CLOCK);
  const bobOnlyId = f.bobTree.id;
  await f.workspace.write(principal('alice'), {
    state: { version: 1, trees: [f.tree, second] }, expectedRevision: 1, clientKey: 'seed-alice-2'
  });
  // f.tree 는 public, second 는 private(기본)인데 second 에만 활성 링크가 있는 상태를 만든다.
  const secondShare = 't'.repeat(24);
  await f.shareRepo.create({ productId: PRODUCT, shareId: secondShare, subjectId: 'alice', treeId: second.id, entryMomentId: second.moments[0].id, view: 'book', momentCount: 1 });

  const res = await f.call('GET', '/api/trees/visibility', { headers: cookieOf('alice'), query: 'subjectId=carol' });
  assert.equal(res.status, 200);
  assert.match(String(res.headers['cache-control']), /no-store/);
  assert.ok(Array.isArray(res.body.public) && Array.isArray(res.body.linked));
  assert.deepEqual(res.body.public, [f.tree.id]);
  assert.ok(res.body.linked.includes(second.id));
  assert.equal(res.body.linked.includes(f.carolTree.id), false);
  assert.equal(JSON.stringify(res.body).includes(bobOnlyId), false);
  assert.equal(JSON.stringify(res.body).includes(f.carolTree.id), false, '다른 사람의 공개 트리 id 는 오지 않는다');

  assert.equal((await f.call('GET', '/api/trees/visibility')).status, 401);
  assert.equal((await f.call('POST', '/api/trees/visibility', { headers: cookieOf('alice') })).status, 405);

  // 공개 상태 저장소가 읽기에 실패하면 200 으로 '나만 보기'를 주지 않고 오류를 낸다.
  const broken = Object.create(f.visibilityRepo);
  broken.publicTreeIds = async () => { throw new Error('visibility down'); };
  const service = createShareService({
    shareRepo: f.shareRepo, workspaceRepo: f.workspaceRepo, visibilityRepo: broken, communityRepo: f.communityRepo, productId: PRODUCT
  });
  const handler = createShareHandler({ authenticate: async () => principal('alice'), service, workspace: f.workspace, productId: PRODUCT });
  const failed = await handler({ method: 'GET', path: '/api/trees/visibility', headers: {}, query: new URLSearchParams() });
  assert.notEqual(failed.status, 200);
  assert.match(String(failed.headers['cache-control']), /no-store/);
});

test('#3135 프록시는 /api/trees/visibility GET 만 넘기고, 미리보기 봇 카드도 로그인 요청은 저장하지 않는다', async () => {
  const seen = [];
  const fetcher = async (url, init) => {
    seen.push({ url, headers: Object.fromEntries(new Headers(init.headers)) });
    return new Response(JSON.stringify({ public: [], linked: [] }), {
      status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store, max-age=0' }
    });
  };
  const proxy = createProxy({ fetcher });
  const env = { LOVETREE_API_ORIGIN: 'https://api.example', LOVETREE_PROXY_SECRET: 'proof' };
  const ok = await proxy({ request: new Request('https://front.example/api/trees/visibility?subjectId=other', { headers: cookieOf('alice') }), env });
  assert.equal(ok.status, 200);
  assert.equal(new URL(seen[0].url).pathname, '/api/trees/visibility');
  assert.equal(new URL(seen[0].url).searchParams.get('subjectId'), 'other');
  assert.equal(seen[0].headers.cookie, '__Host-lovetree-access=alice');
  assert.match(String(ok.headers.get('cache-control')), /no-store/);
  const post = await proxy({ request: new Request('https://front.example/api/trees/visibility', { method: 'POST', headers: cookieOf('alice') }), env });
  assert.equal(post.status, 405);

  // 봇 카드: 쿠키가 있으면 no-store, 없으면 기존 공개 캐시.
  const cardCalls = [];
  const cardFetcher = async (url, init) => {
    cardCalls.push({ url, init });
    return new Response(JSON.stringify({
      share: { shareId: SHARE, view: 'book' },
      tree: { id: 'tree1', title: '카드 제목', moments: [{ id: 'm1', url: YT, title: '장면' }] }
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const preview = createTreePreview({ fetcher: cardFetcher });
  const botCard = await preview({
    request: new Request(`https://front.example/t/${SHARE}`, { headers: { 'user-agent': 'facebookexternalhit/1.1', ...cookieOf('bob') } }),
    env
  });
  assert.equal(botCard.status, 200);
  assert.equal(botCard.headers.get('cache-control'), 'no-store, max-age=0');
  assert.equal(cardCalls[0].init.headers.cookie, '__Host-lovetree-access=bob');
  const anonCard = await preview({
    request: new Request(`https://front.example/t/${SHARE}`, { headers: { 'user-agent': 'facebookexternalhit/1.1' } }),
    env
  });
  assert.equal(anonCard.status, 200);
  assert.doesNotMatch(String(anonCard.headers.get('cache-control')), /no-store/);
});

test('#3135 PostgreSQL 실제 차단 저장소에서도 양방향 공유 읽기가 막힌다', { skip: DATABASE_URL ? false : SKIP_PG }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 3 });
  const productId = 'pg3135' + Date.now().toString(36);
  const owner = 'owner3135', viewer = 'viewer3135';
  const shareId = 'p'.repeat(24);
  try {
    await applySchema(pool);
    const communityRepo = createCommunityRepo(pool);
    const deps = {
      shareRepo: { load: async () => ({ shareId, productId, subjectId: owner, treeId: 'tree3135', status: 'active' }) },
      communityRepo,
      visibilityRepo: { get: async () => ({ visibility: 'public' }) },
      productId
    };
    assert.equal((await loadPublicShare(deps, shareId, { viewerSubjectId: viewer })).shareId, shareId);
    assert.equal((await loadPublicShare(deps, shareId, { viewerSubjectId: null })).shareId, shareId);

    await communityRepo.blockOwner({ productId, blockerSubjectId: viewer, blockedSubjectId: owner });
    await assert.rejects(() => loadPublicShare(deps, shareId, { viewerSubjectId: viewer }), (e) => e.status === 404 && e.code === 'share_unviewable');
    assert.equal((await loadPublicShare(deps, shareId, { viewerSubjectId: null })).shareId, shareId);

    await communityRepo.unblockOwner({ productId, blockerSubjectId: viewer, blockedSubjectId: owner });
    await communityRepo.blockOwner({ productId, blockerSubjectId: owner, blockedSubjectId: viewer });
    await assert.rejects(() => loadPublicShare(deps, shareId, { viewerSubjectId: viewer }), (e) => e.status === 404 && e.code === 'share_unviewable');
    assert.equal((await loadPublicShare(deps, shareId, { viewerSubjectId: owner })).shareId, shareId);
    await communityRepo.unblockOwner({ productId, blockerSubjectId: owner, blockedSubjectId: viewer });
    assert.equal((await loadPublicShare(deps, shareId, { viewerSubjectId: viewer })).shareId, shareId);
  } finally {
    await pool.query('DELETE FROM lovetree_community_blocks WHERE product_id=$1', [productId]).catch(() => {});
    await pool.end();
  }
});
