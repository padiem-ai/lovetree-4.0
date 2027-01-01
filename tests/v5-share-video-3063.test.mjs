// #3063 영상만 공유. 메모 링크는 개수 제한이 없다. 영상만은 살아 있는 것 하나고, 이미 있으면 그 링크를 돌려준다.
// 속마음도 함께(memo, 칸이 없으면 이 방식)와 영상만(video). 메모 주소와 동작은 지금과 같다.
//
// 4.1 · 5 · 5.1 이 읽는 길. 영상만 링크로 열면 트리가 memoOpen 이어도 주인 글이 없다.
// 길의 reflection 과 relation 에 직접 적은 글은 뺀다. 이어·같은 무대 만 남긴다.
// 무대 색인은 순간 글을 내보내지 않고 키만 저장한다. 그 호출은 방식 인자를 넘기지 않는다.
//
// | 화면 | 읽는 곳 | 영상만 |
// | --- | --- | --- |
// | 4.1 공유 읽기 share-api.read · community-api.publicShare · 5.1 묻기 | GET /api/public/shares/:id | 순간 note 없음. 길 reflection 없음. 직접 적은 relation 없음. share.mode 는 video |
// | 4.1 방문 share-api.readVisit | GET /api/public/visits/:id | 순간 note 없음 |
// | 4.1 공개 순간 community-api.publicMoments · 5·5.1 둘러보기 | GET /api/public/moments | 그 주소를 지정하면 note 없음. 목록이 메모 링크를 고르면 그 글은 남음 |
// | 4.1 태그 순간 | GET /api/public/tag-moments | 응답에 note 칸이 없음 |
// | 4.1 사람 순간 | GET /api/public/people/:handle/moments | 응답에 note 칸이 없음. 투영은 영상만 링크에서 note 를 비움 |
// | 4.1 발견 카드 · 5·5.1 사람 카드 | 카드 summary · 보드 미리보기 note · 표지 | summary 와 보드 note 없음. 그림은 유튜브 썸네일. 저장 원본 note 는 그대로 |
// | 4.1 공유 카드 | 공개 읽기에서 제목·설명·그림 | 설명에 note 없음. 그림은 유튜브 hqdefault. 올린 사진 주소는 없음 |
// | 4.1·5·5.1 담기 | POST /api/visits/:id/tree/save · .../moments/:momentId/save | 가져온 순간 note 없음 |
// | 4.1 소셜 트리 | 공감·댓글이 읽는 공개 트리 | 순간 note 없음 |
// | 5·5.1 한 트리 | GET /api/public/shares/:id 다음 GET /api/v5/tree-extras?shareId= | note·memo·ticks·at·떼어 둔 속마음·보드 글·실 까닭 없음. memoOpen 은 그대로. 모양·구간은 있음 |
// | 5·5.1 주인 트리 | GET /api/v5/tree-extras?treeId= | 메모를 그대로 줌 |
// | 5·5.1 공유 상태 | GET·PUT /api/v5/share-state | 보드 글·실 까닭 없음. at 은 남음 |
// | 5·5.1 내 공개 주소 | 트리마다 목록에 올리는 주소 | 메모 링크가 있으면 그 주소. 영상만 있으면 그 주소 |
// | 무대 색인 | 키만 저장 | 순간 글을 내보내지 않음 |
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTree, addMoment, createPath, editTreeBlurbs } from '../src/domain.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { readStoredDocument } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryShareRepo } from '../server/testing/memory-share-repo.js';
import { createMemoryTreeVisibilityRepo } from '../server/testing/memory-tree-visibility-repo.js';
import { createMemoryCommunityRepo } from '../server/testing/memory-community-repo.js';
import { createMemoryV5TreeExtrasRepo } from '../server/testing/memory-v5-tree-extras-repo.js';
import { createMemoryV5ShareStateRepo } from '../server/testing/memory-v5-share-state-repo.js';
import { createShareHandler, createShareService, projectSharedTree } from '../server/share-service.js';
import { createV5TreeExtrasService } from '../server/v5-tree-extras-service.js';
import { createV5ShareStateService } from '../server/v5-share-state-service.js';
import { createSocialAccess } from '../server/social-access.js';
import { createCommunityService } from '../server/community-service.js';
import { buildDiscoverSummary, buildDiscoverViews } from '../server/discover-card.js';
import { shareCardFromRead } from '../functions/_lib/tree-preview.mjs';
import { ApiError } from '../server/errors.js';

const PRODUCT = 'lovetree-test';
const CLOCK = '2026-11-01T00:00:00.000Z';
const SECRET = '비밀마음영상만';
const REFLECTION = '길감상은남는다';
const YT = 'https://youtu.be/dQw4w9WgXcQ';
const THUMB = 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg';
const PRIVATE_THUMB = 'https://front.test/api/media/123e4567-e89b-42d3-a456-426614174000.jpg';

const principal = subjectId => ({ productId: PRODUCT, subjectId });
const isCode = (status, code) => error => error instanceof ApiError && error.status === status && error.code === code;

function videoTree() {
  let tree = createTree({
    subject: '무대', title: '영상 트리', note: SECRET, emotion: '설렘', date: '2026-11-01', url: YT,
    mediaMetadata: { thumbnail: PRIVATE_THUMB, title: '영상 제목', vertical: false }
  }, CLOCK);
  tree = addMoment(tree, {
    title: '둘째 장면', note: SECRET, emotion: '설렘', date: '2026-11-02', url: YT, relation: '내가 적은 까닭'
  }, tree.moments[0].id, CLOCK);
  tree = addMoment(tree, {
    title: '이어진 장면', note: SECRET, emotion: '설렘', date: '2026-11-03', url: YT, relation: '이어'
  }, tree.moments[0].id, CLOCK);
  tree = addMoment(tree, {
    title: '같은 무대 장면', note: SECRET, emotion: '설렘', date: '2026-11-04', url: YT, relation: '같은 무대'
  }, tree.moments[0].id, CLOCK);
  tree = {
    ...tree,
    moments: tree.moments.map((moment, index) => index === 1 ? { ...moment, keywords: ['가수:시험가수'] } : moment)
  };
  tree = createPath(tree, {
    title: '공유 길', reflection: REFLECTION, momentIds: [tree.moments[0].id], public: true
  }, CLOCK, () => 'pathpublic0001');
  return editTreeBlurbs(tree, { intro: '소개글비밀', bookOpening: '책머리비밀', shareLine: '한줄비밀' }, CLOCK);
}

async function boot() {
  const tree = videoTree();
  const mine = createTree({ subject: '내 기록', title: '담을 곳', note: '내 속마음', emotion: '평온', date: '2026-11-01', url: 'https://example.com/mine-a' }, CLOCK);
  const mine2 = createTree({ subject: '내 기록', title: '담을 곳 둘', note: '내 속마음', emotion: '평온', date: '2026-11-01', url: 'https://example.com/mine-b' }, CLOCK);
  const workspaceRepo = createMemoryWorkspaceRepo();
  const workspace = createWorkspaceService({ repo: workspaceRepo, productId: PRODUCT });
  await workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-alice' });
  await workspace.write(principal('bob'), { state: { version: 1, trees: [mine, mine2] }, expectedRevision: 0, clientKey: 'seed-bob' });
  const shareRepo = createMemoryShareRepo();
  const visibilityRepo = createMemoryTreeVisibilityRepo();
  const communityRepo = createMemoryCommunityRepo();
  await visibilityRepo.set({ productId: PRODUCT, subjectId: 'alice', treeId: tree.id, visibility: 'public' });
  let n = 0;
  const service = createShareService({
    shareRepo, workspaceRepo, visibilityRepo, communityRepo, productId: PRODUCT,
    makeId: () => String(++n).padStart(24, 's')
  });
  const authenticate = async request => principal(request.headers?.account || 'alice');
  const handle = createShareHandler({ authenticate, service, productId: PRODUCT });
  const extrasRepo = createMemoryV5TreeExtrasRepo();
  const extras = createV5TreeExtrasService({
    repo: extrasRepo, workspaceRepo, shareRepo, visibilityRepo, communityRepo, productId: PRODUCT
  });
  const shareState = createV5ShareStateService({
    repo: createMemoryV5ShareStateRepo(), workspaceRepo, shareRepo, visibilityRepo, communityRepo, extrasRepo, productId: PRODUCT
  });
  const social = createSocialAccess({ shareRepo, communityRepo, visibilityRepo, workspaceRepo, productId: PRODUCT });
  const community = createCommunityService({
    communityRepo, shareRepo, workspaceRepo, visibilityRepo, productId: PRODUCT
  });
  const momentId = tree.moments[0].id;
  await extrasRepo.save({
    productId: PRODUCT, subjectId: 'alice', treeId: tree.id,
    extras: {
      memoOpen: true, stayMomentKey: momentId,
      extra: {
        loose: [{ memoKey: 'loose0000001', text: '떼어 둔 비밀' }],
        looks: { board: { words: ['보드 비밀'], ties: [{ id: 't1', why: '실 까닭' }] }, fold: { a: true } },
        moments: { [momentId]: { memo: '순간 메모 비밀', ticks: [1], at: 12, shape: '하트', start: 1, hit: 2, end: 3 } }
      }
    }
  });
  return { tree, mine, mine2, momentId, workspace, workspaceRepo, shareRepo, visibilityRepo, communityRepo, service, handle, extras, shareState, social, community };
}

const request = (handle, method, path, body, account) => handle({
  method, path,
  headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(account ? { account } : {}) },
  body: body ? JSON.stringify(body) : ''
});

async function openShare(ctx, mode) {
  const input = { treeId: ctx.tree.id, entryMomentId: ctx.tree.moments[0].id, view: 'book', ...(mode ? { mode } : {}) };
  const preview = await request(ctx.handle, 'POST', '/api/shares/preview', input, 'alice');
  return { input, preview };
}

test('#3063 메모 링크는 여러 개, 영상만은 있는 링크를 돌려주고 주인 글을 뺀다', async () => {
  const ctx = await boot();
  const { tree, momentId, handle, service, shareRepo, extras } = ctx;
  const input = { treeId: tree.id, entryMomentId: momentId, view: 'book' };

  const bad = await request(handle, 'POST', '/api/shares/preview', { ...input, mode: 'clip' }, 'alice');
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error.code, 'invalid_share_mode');

  const memoPreview = await request(handle, 'POST', '/api/shares/preview', input, 'alice');
  assert.equal(memoPreview.status, 200);
  assert.equal(Object.hasOwn(memoPreview.body.preview, 'mode'), false);
  assert.equal(memoPreview.body.preview.tree.moments[0].note, SECRET);
  const memoMade = await request(handle, 'POST', '/api/shares', { ...input, previewToken: memoPreview.body.preview.previewToken }, 'alice');
  assert.equal(memoMade.status, 201);
  assert.equal(Object.hasOwn(memoMade.body.share, 'mode'), false);
  const memoId = memoMade.body.share.id;
  const replay = await request(handle, 'POST', '/api/shares', { ...input, previewToken: memoPreview.body.preview.previewToken }, 'alice');
  assert.equal(replay.status, 201);
  assert.equal(replay.body.share.id, memoId);

  const memoAgain = await openShare(ctx);
  const memoSecond = await request(handle, 'POST', '/api/shares', { ...memoAgain.input, previewToken: memoAgain.preview.body.preview.previewToken }, 'alice');
  assert.equal(memoSecond.status, 201);
  assert.notEqual(memoSecond.body.share.id, memoId);
  assert.equal(Object.hasOwn(memoSecond.body.share, 'mode'), false);
  assert.equal((await request(handle, 'GET', '/api/public/shares/' + memoId)).status, 200);

  const videoPreview = await request(handle, 'POST', '/api/shares/preview', { ...input, mode: 'video' }, 'alice');
  assert.equal(videoPreview.status, 200);
  assert.equal(videoPreview.body.preview.mode, 'video');
  assert.ok(videoPreview.body.preview.tree.moments.every(moment => moment.note === ''));
  assert.equal(videoPreview.body.preview.tree.paths[0].reflection, '');
  assert.equal(videoPreview.body.preview.tree.moments[1].relation, '');
  assert.equal(videoPreview.body.preview.tree.moments[2].relation, '이어');
  assert.equal(videoPreview.body.preview.tree.moments[3].relation, '같은 무대');
  assert.equal(videoPreview.body.preview.tree.title, tree.title);
  assert.equal(videoPreview.body.preview.tree.moments[0].title, tree.moments[0].title);
  const stale = await request(handle, 'POST', '/api/shares', { ...input, previewToken: videoPreview.body.preview.previewToken }, 'alice');
  assert.equal(stale.status, 409);
  assert.equal(stale.body.error.code, 'share_preview_stale');
  const videoMade = await request(handle, 'POST', '/api/shares', { ...input, mode: 'video', previewToken: videoPreview.body.preview.previewToken }, 'alice');
  assert.equal(videoMade.status, 201);
  assert.equal(videoMade.body.share.mode, 'video');
  assert.notEqual(videoMade.body.share.id, memoId);
  const videoId = videoMade.body.share.id;

  const videoAgain = await openShare(ctx, 'video');
  const videoSame = await request(handle, 'POST', '/api/shares', { ...videoAgain.input, previewToken: videoAgain.preview.body.preview.previewToken }, 'alice');
  assert.equal(videoSame.status, 201);
  assert.equal(videoSame.body.share.id, videoId);
  assert.equal(videoSame.body.share.mode, 'video');

  const histId = 'hist'.padEnd(24, 'm');
  const hist = await shareRepo.create({
    productId: PRODUCT, subjectId: 'alice', shareId: histId, treeId: tree.id,
    entryMomentId: momentId, view: 'book', momentCount: tree.moments.length
  });
  assert.equal(hist.shareId, histId);
  assert.equal(Object.hasOwn(hist, 'mode'), false);
  const histRead = await request(handle, 'GET', '/api/public/shares/' + histId);
  assert.equal(histRead.status, 200);
  assert.equal(histRead.body.tree.moments[0].note, SECRET, '칸이 없는 옛 링크는 메모 방식');
  assert.equal(Object.hasOwn(histRead.body.share, 'mode'), false);

  const memoRead = await request(handle, 'GET', '/api/public/shares/' + memoId);
  const videoRead = await request(handle, 'GET', '/api/public/shares/' + videoId);
  assert.equal(memoRead.body.tree.moments[0].note, SECRET);
  assert.ok(videoRead.body.tree.moments.every(moment => moment.note === ''));
  assert.equal(videoRead.body.tree.paths[0].reflection, '');
  assert.equal(videoRead.body.tree.paths[0].title, '공유 길');
  assert.equal(videoRead.body.tree.moments[1].relation, '');
  assert.equal(videoRead.body.tree.moments[2].relation, '이어');
  assert.equal(videoRead.body.tree.moments[3].relation, '같은 무대');
  assert.equal(videoRead.body.tree.title, tree.title);
  assert.equal(videoRead.body.tree.moments[0].title, '영상 트리');
  assert.equal(videoRead.body.tree.moments[0].emotion, '설렘');
  assert.equal(videoRead.body.tree.moments[0].mediaMetadata.title, '영상 제목');
  assert.equal(videoRead.body.tree.moments[0].url.includes('youtu.be'), true);
  const videoJson = JSON.stringify(videoRead.body);
  assert.equal(videoJson.includes(SECRET), false);
  assert.equal(videoJson.includes(REFLECTION), false);
  assert.equal(videoJson.includes('내가 적은 까닭'), false);
  assert.equal(videoJson.includes('소개글비밀'), false);
  assert.equal(videoJson.includes('책머리비밀'), false);
  assert.equal(videoJson.includes('한줄비밀'), false);
  assert.equal(JSON.stringify(videoRead.body).includes('/api/media/'), false);
  assert.equal(videoRead.body.share.mode, 'video');

  const videoVisit = await request(handle, 'GET', '/api/public/visits/' + videoId);
  assert.equal(videoVisit.status, 200);
  assert.ok(videoVisit.body.tree.moments.every(moment => moment.note === ''));
  assert.equal(videoVisit.body.tree.paths[0].reflection, '');
  assert.equal(videoVisit.body.tree.moments[1].relation, '');
  assert.equal(videoVisit.body.tree.moments[2].relation, '이어');
  assert.equal(JSON.stringify(videoVisit.body).includes(SECRET), false);

  const indexed = projectSharedTree(
    (await ctx.workspaceRepo.load({ productId: PRODUCT, subjectId: 'alice' })).doc, tree.id, ''
  ).tree;
  assert.equal(indexed.moments[0].note, SECRET, '무대 색인이 부르는 투영은 방식 없이 글을 유지하고, 저장 줄은 키만 담는다');

  const videoExtras = await extras.readPublic({ shareId: videoId, viewerSubjectId: 'bob' });
  const memoExtras = await extras.readPublic({ shareId: memoId, viewerSubjectId: 'bob' });
  const ownerExtras = await extras.readPublic({ shareId: videoId, viewerSubjectId: 'alice' });
  const own = await extras.readOwn({ subjectId: 'alice', treeId: tree.id });
  assert.equal(videoExtras.extras.memoOpen, true);
  assert.equal(videoExtras.extras.moments[momentId].memo, undefined);
  assert.equal(videoExtras.extras.moments[momentId].ticks, undefined);
  assert.equal(videoExtras.extras.moments[momentId].at, undefined);
  assert.equal(videoExtras.extras.moments[momentId].shape, '하트');
  assert.equal(videoExtras.extras.moments[momentId].start, 1);
  assert.equal(videoExtras.extras.loose, undefined);
  assert.equal(videoExtras.extras.stayMomentKey, undefined);
  assert.deepEqual(videoExtras.extras.looks.board.words, []);
  assert.deepEqual(videoExtras.extras.looks.board.ties.map(tie => tie.why), ['']);
  assert.equal(ownerExtras.extras.moments[momentId].memo, undefined, '주인 이어도 영상만 주소로 열면 메모가 없다');
  assert.equal(memoExtras.extras.moments[momentId].memo, '순간 메모 비밀');
  assert.equal(memoExtras.extras.moments[momentId].at, 12);
  assert.deepEqual(memoExtras.extras.looks.board.words, ['보드 비밀']);
  assert.equal(own.moments[momentId].memo, '순간 메모 비밀');
  assert.equal(own.loose[0].text, '떼어 둔 비밀');
  assert.equal(own.stayMomentKey, momentId);

  const oneTree = (read, extra) => ({
    note: read.tree.moments.find(moment => moment.id === momentId).note,
    memo: extra.extras.moments[momentId].memo ?? '',
    ticks: extra.extras.moments[momentId].ticks ?? [],
    at: extra.extras.moments[momentId].at ?? null,
    loose: extra.extras.loose ?? [],
    words: extra.extras.looks.board.words,
    why: extra.extras.looks.board.ties.map(tie => tie.why),
    memoOpen: extra.extras.memoOpen,
    shape: extra.extras.moments[momentId].shape
  });
  assert.deepEqual(oneTree(videoRead.body, videoExtras), {
    note: '', memo: '', ticks: [], at: null, loose: [], words: [], why: [''], memoOpen: true, shape: '하트'
  });
  assert.equal(oneTree(memoRead.body, memoExtras).note, SECRET);
  assert.equal(oneTree(memoRead.body, memoExtras).memo, '순간 메모 비밀');

  const videoState = await ctx.shareState.write({
    subjectId: 'alice',
    body: { shareId: videoId, state: { at: 'staykey1', bare: false, looks: { fold: { a: true }, board: { words: ['보드 비밀'], ties: [{ id: 't1', why: '실 까닭' }] } } } }
  });
  assert.equal(videoState.shareState.at, 'staykey1');
  assert.equal(videoState.shareState.bare, true);
  assert.deepEqual(videoState.shareState.looks.board.words, []);
  assert.equal(videoState.shareState.looks.board.ties[0].why, '');
  assert.equal(videoState.shareState.looks.fold, undefined);
  const videoStateRead = await ctx.shareState.readPublic({ shareId: videoId, viewerSubjectId: 'bob' });
  assert.deepEqual(videoStateRead.shareState.looks.board.words, []);
  assert.equal(videoStateRead.shareState.at, 'staykey1');
  const memoState = await ctx.shareState.write({
    subjectId: 'alice',
    body: { shareId: memoId, state: { at: 'staykey2', looks: { board: { words: ['메모 보드'], ties: [{ id: 't2', why: '메모 까닭' }] } } } }
  });
  assert.deepEqual(memoState.shareState.looks.board.words, ['메모 보드']);

  const stored = await ctx.workspaceRepo.load({ productId: PRODUCT, subjectId: 'alice' });
  const scan = readStoredDocument(stored.doc);
  const videoRow = await shareRepo.load({ productId: PRODUCT, shareId: videoId });
  const views = buildDiscoverViews(scan, videoRow, 'board');
  assert.equal(views.card.summary, '');
  assert.ok(views.previews.board.moments.every(moment => moment.note === ''));
  assert.equal(views.card.cover.thumbnailUrl.includes('i.ytimg.com/vi/dQw4w9WgXcQ/'), true);
  assert.equal(views.card.cover.thumbnailUrl.includes('/api/media/'), false);
  assert.equal(scan.state.trees[0].moments[0].note, SECRET);
  assert.equal(scan.state.trees[0].paths[0].reflection, REFLECTION);
  assert.equal(scan.state.trees[0].intro, '소개글비밀');
  assert.equal(scan.state.trees[0].moments[1].relation, '내가 적은 까닭');
  const videoSummary = buildDiscoverSummary(scan, videoRow);
  assert.equal(videoSummary.tree.paths[0].reflection, '');
  assert.equal(videoSummary.tree.intro, undefined);
  assert.equal(videoSummary.tree.bookOpening, undefined);
  assert.equal(videoSummary.tree.shareLine, undefined);
  assert.equal(videoSummary.tree.moments[1].relation, '');
  assert.equal(videoSummary.tree.moments[2].relation, '이어');
  assert.equal(videoSummary.tree.moments[3].relation, '같은 무대');
  assert.equal(videoSummary.tree.title, tree.title);
  const memoSummary = buildDiscoverSummary(scan, await shareRepo.load({ productId: PRODUCT, shareId: memoId }));
  assert.equal(memoSummary.card.summary, SECRET);
  const card = shareCardFromRead(videoRead.body, 'ko');
  assert.equal(card.description.includes(SECRET), false);
  assert.equal(card.image, THUMB);

  await ctx.communityRepo.seedShares(await shareRepo.list({ productId: PRODUCT, subjectId: 'alice' }));
  const listed = await ctx.community.myPublicTrees('alice');
  assert.equal(listed.trees.length, 1);
  assert.equal(listed.trees[0].shareId, histId);
  assert.notEqual(listed.trees[0].mode, 'video');
  const feed = await ctx.community.moments({ orientation: 'all', limit: 30 });
  assert.ok(feed.items.some(item => item.note === SECRET));
  const scoped = await ctx.community.moments({ orientation: 'all', shareId: videoId, limit: 30 });
  assert.ok(scoped.items.length >= 1);
  assert.ok(scoped.items.every(item => item.note === '' && item.shareId === videoId));
  assert.equal(JSON.stringify(scoped).includes(SECRET), false);
  const memoScoped = await ctx.community.moments({ orientation: 'all', shareId: memoId, limit: 30 });
  assert.ok(memoScoped.items.some(item => item.note === SECRET));
  const tags = await ctx.community.tagMoments({ tag: '가수:시험가수' });
  assert.ok(tags.items.length >= 1);
  assert.ok(tags.items.every(item => !Object.hasOwn(item, 'note')));
  assert.equal(JSON.stringify(tags).includes(SECRET), false);

  const socialVideo = await ctx.social.publicTree(videoId, null);
  assert.ok(socialVideo.tree.moments.every(moment => moment.note === ''));
  const socialMoment = await ctx.social.publicMoment(videoId, momentId, null);
  assert.equal(socialMoment.moment.note, '');
  const socialMemo = await ctx.social.publicTree(memoId, null);
  assert.equal(socialMemo.tree.moments[0].note, SECRET);

  const videoTreeSave = await service.saveVisitTree('bob', videoId, { expectedSubject: 'bob', expectedRevision: 1 }, 'video-tree', ctx.workspace);
  assert.equal(videoTreeSave.revision, 2);
  const memoTreeSave = await service.saveVisitTree('bob', memoId, { expectedSubject: 'bob', expectedRevision: 2 }, 'memo-tree', ctx.workspace);
  assert.equal(memoTreeSave.revision, 3);
  let bob = await ctx.workspace.read(principal('bob'));
  const copiedVideo = bob.state.trees.find(item => item.visitSource?.shareId === videoId);
  const copiedMemo = bob.state.trees.find(item => item.visitSource?.shareId === memoId);
  assert.ok(copiedVideo.moments.every(moment => moment.note === ''));
  assert.equal(copiedMemo.moments[0].note, SECRET);
  await service.saveVisitMoment('bob', videoId, momentId, { treeId: ctx.mine.id, expectedSubject: 'bob', expectedRevision: 3 }, 'video-moment', ctx.workspace);
  await service.saveVisitMoment('bob', memoId, momentId, { treeId: ctx.mine2.id, expectedSubject: 'bob', expectedRevision: 4 }, 'memo-moment', ctx.workspace);
  bob = await ctx.workspace.read(principal('bob'));
  assert.equal(bob.state.trees.find(item => item.id === ctx.mine.id).moments.at(-1).note, '');
  assert.equal(bob.state.trees.find(item => item.id === ctx.mine2.id).moments.at(-1).note, SECRET);

  await ctx.visibilityRepo.set({ productId: PRODUCT, subjectId: 'alice', treeId: tree.id, visibility: 'private' });
  for (const id of [memoId, videoId, histId]) {
    assert.equal((await request(handle, 'GET', '/api/public/shares/' + id)).status, 200, id);
    await assert.rejects(() => extras.readPublic({ shareId: id, viewerSubjectId: 'bob' }), isCode(403, 'share_private'));
    await assert.rejects(() => ctx.shareState.readPublic({ shareId: id, viewerSubjectId: 'bob' }), isCode(403, 'share_private'));
    await assert.rejects(() => ctx.social.publicTree(id, 'bob'), isCode(403, 'share_private'));
  }
  await ctx.visibilityRepo.set({ productId: PRODUCT, subjectId: 'alice', treeId: tree.id, visibility: 'public' });

  // 차단한 사이에는 트리·설정·공유 상태 모두 공유 링크와 같은 404 share_unviewable(양방향), 손님은 그대로 200.
  for (const [blocker, blocked] of [['bob', 'alice'], ['alice', 'bob']]) {
    await ctx.communityRepo.blockOwner({ productId: PRODUCT, blockerSubjectId: blocker, blockedSubjectId: blocked });
    for (const id of [memoId, videoId]) {
      await assert.rejects(() => service.read(id, { subjectId: 'bob' }), isCode(404, 'share_unviewable'));
      await assert.rejects(() => extras.readPublic({ shareId: id, viewerSubjectId: 'bob' }), isCode(404, 'share_unviewable'));
      await assert.rejects(() => ctx.shareState.readPublic({ shareId: id, viewerSubjectId: 'bob' }), isCode(404, 'share_unviewable'));
      await assert.rejects(() => ctx.social.publicTree(id, 'bob'), isCode(404, 'share_unviewable'));
      assert.equal((await service.read(id, {})).tree.moments.length > 0, true);
      assert.equal((await request(handle, 'GET', '/api/public/shares/' + id)).status, 200);
    }
    await ctx.communityRepo.unblockOwner({ productId: PRODUCT, blockerSubjectId: blocker, blockedSubjectId: blocked });
  }

  await ctx.communityRepo.applySanction({ productId: PRODUCT, subjectId: 'alice', kind: 'suspend', reason: '시험', endsAt: null, actorSubjectId: 'admin' });
  for (const id of [memoId, videoId, histId]) {
    const hidden = await request(handle, 'GET', '/api/public/shares/' + id);
    assert.equal(hidden.status, 404, id);
  }
  await ctx.communityRepo.applySanction({ productId: PRODUCT, subjectId: 'alice', kind: 'lift', reason: '시험', actorSubjectId: 'admin' });
  assert.equal((await request(handle, 'GET', '/api/public/shares/' + videoId)).status, 200);

  await ctx.communityRepo.seedShares(await shareRepo.list({ productId: PRODUCT, subjectId: 'alice' }));
  await ctx.communityRepo.setShareHidden({ productId: PRODUCT, shareId: videoId, hidden: true, actorSubjectId: 'admin' });
  for (const id of [memoId, videoId, histId]) {
    assert.equal((await request(handle, 'GET', '/api/public/shares/' + id)).status, 404, id);
  }
  await ctx.communityRepo.setShareHidden({ productId: PRODUCT, shareId: videoId, hidden: false, actorSubjectId: 'admin' });
  assert.equal((await request(handle, 'GET', '/api/public/shares/' + memoId)).status, 200);
  assert.equal((await request(handle, 'GET', '/api/public/shares/' + videoId)).status, 200);

  ctx.communityRepo.setPendingDeletion({ productId: PRODUCT, subjectId: 'alice', pending: true });
  for (const id of [memoId, videoId]) {
    assert.equal((await request(handle, 'GET', '/api/public/shares/' + id)).status, 404, '#3135 탈퇴 대기 ' + id);
  }
  ctx.communityRepo.setPendingDeletion({ productId: PRODUCT, subjectId: 'alice', pending: false });
  for (const id of [memoId, videoId]) assert.equal((await request(handle, 'GET', '/api/public/shares/' + id)).status, 200, '취소 뒤 ' + id);

  await service.revoke('alice', videoId);
  assert.equal((await request(handle, 'GET', '/api/public/shares/' + videoId)).status, 410);
  assert.equal((await request(handle, 'GET', '/api/public/shares/' + memoId)).body.tree.moments[0].note, SECRET);
  assert.equal((await request(handle, 'GET', '/api/public/shares/' + histId)).status, 200);
  const videoFreshPreview = await openShare(ctx, 'video');
  const videoFresh = await request(handle, 'POST', '/api/shares', { ...videoFreshPreview.input, previewToken: videoFreshPreview.preview.body.preview.previewToken }, 'alice');
  assert.equal(videoFresh.status, 201);
  assert.equal(videoFresh.body.share.mode, 'video');
  assert.notEqual(videoFresh.body.share.id, videoId);
  const videoFreshId = videoFresh.body.share.id;

  await ctx.workspace.write(principal('alice'), { state: { version: 1, trees: [] }, expectedRevision: 1, clientKey: 'tree-gone' });
  for (const id of [memoId, histId, videoFreshId]) {
    const gone = await request(handle, 'GET', '/api/public/shares/' + id);
    assert.equal(gone.status, 410, id);
    assert.equal(gone.body.error.code, 'share_removed');
  }
});
