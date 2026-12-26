// 이야기책의 메모리·PostgreSQL 시험이 함께 쓰는 자료와 사본 검사.
import assert from 'node:assert/strict';
import { createMemoryWorkspaceRepo } from '../../server/testing/memory-workspace-repo.js';
import { createMemoryV5TreeExtrasRepo } from '../../server/testing/memory-v5-tree-extras-repo.js';
import { createMemoryV5StoryBooksRepo } from '../../server/testing/memory-v5-story-books-repo.js';
import { createMemoryCommunityRepo } from '../../server/testing/memory-community-repo.js';
import { createV5StoryBookService } from '../../server/v5-story-book-service.js';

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

async function assertSources({ repo, productId }, book, treeId, ids) {
  const stored = await repo.find({ productId, bookId: book.bookId });
  assert.deepEqual(stored.book.moments.map(m => m.from), ids.map(id => treeId + ':' + id));
  assert.deepEqual(book.moments.map(m => m.id), ids.map((_, i) => 'm' + (i + 1)));
  assert.equal(dumped(book).includes(treeId), false);
}

function assertSnapshot(book) {
  assert.equal(book.title, '처음 제목');
  assert.equal('treeId' in book, false);
  assert.deepEqual(book.moments.map((item) => item.id), ['m1', 'm2', 'm3']);
  assert.doesNotMatch(dumped(book), /mRoot|mPage|mData/);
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

export {
  CLOCK, TREE, VIDEO, YT, PAGE, BOOK_ID, FUTURE,
  OWNER, VIEWER, PRODUCT, SECRET_SUBJECT, SECRET_MAIL, CHOSEN, isCode,
  moment, document, extrasBody, world, plant, dumped, assertNoLeak,
  assertSources, assertSnapshot, plantWith, many
};
