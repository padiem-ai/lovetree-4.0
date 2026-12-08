// #2246: AI 회원 반응 받기 설정 — 기본 받음, 끄면 AI 고객의 공감·댓글·담기를 서버가 거절하고 이미 받은 것은 숨긴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createTree, editTree, addMoment} from '../src/domain.js';
import {createWorkspaceService} from '../server/workspace-service.js';
import {createMemoryWorkspaceRepo} from '../server/testing/memory-workspace-repo.js';
import {createMemoryShareRepo} from '../server/testing/memory-share-repo.js';
import {createMemoryCommunityRepo} from '../server/testing/memory-community-repo.js';
import {createMemoryTreeDiscoverRepo} from '../server/testing/memory-tree-discover-repo.js';
import {createCommunityService, createCommunityHandler} from '../server/community-service.js';
import {createMomentCommunityService} from '../server/moment-community-service.js';
import {ApiError} from '../server/errors.js';

const PRODUCT = 'lovetree-test', principal = s => ({productId: PRODUCT, subjectId: s});
const CLOCK = '2026-11-01T00:00:00.000Z';
const V = id => 'https://www.youtube.com/watch?v=' + id;

function setup() {
  const workspaceRepo = createMemoryWorkspaceRepo(), workspace = createWorkspaceService({repo: workspaceRepo, productId: PRODUCT});
  const shareRepo = createMemoryShareRepo(), rows = []; let n = 0;
  const save = async (subjectId, title, moments) => { const subject = subjectId;
    let tree = createTree({subject: '좋아하는 대상', title, note: '기록', emotion: '설렁', date: '2026-11-01', url: moments[0].url}, CLOCK);
    tree = editTree(tree, {title, subject: tree.subject, coverMomentId: ''});
    tree.moments[0].title = moments[0].title; tree.moments[0].keywords = moments[0].keywords || [];
    for (const m of moments.slice(1)) {
      tree = addMoment(tree, {title: m.title, note: '기록', emotion: '설렁', date: '2026-11-01', url: m.url}, tree.moments[0].id, CLOCK);
      tree.moments.at(-1).keywords = m.keywords || [];
    }
    while (tree.moments.length < 3) tree = addMoment(tree, {title: '담은 순간', note: '기록', emotion: '설렁', date: '2026-11-01', url: ''}, tree.moments[0].id, CLOCK);
    await workspace.write(principal(subject), {state: {version: 1, trees: [tree]}, expectedRevision: 0, clientKey: 'seed-' + subject + '-' + (++n)});
    const shareId = 'ashare' + String(n).padStart(20, '0');
    rows.push(await shareRepo.create({productId: PRODUCT, shareId, subjectId, treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', momentCount: tree.moments.length}));
    return {tree, shareId};
  };
  const discoverRepo = createMemoryTreeDiscoverRepo();
  const admin = {roleFor: async ({subjectId}) => subjectId === 'ai1' ? 'ai_customer' : null};
  const communityRepo = createMemoryCommunityRepo({
    isPrivateTree: () => false,
    isDiscoverOn: (p, s, t) => discoverRepo.isOn(p, s, t),
    roleFor: async ({subjectId}) => subjectId === 'ai1' ? 'ai_customer' : null
  });
  const service = createCommunityService({communityRepo, shareRepo, workspaceRepo, productId: PRODUCT, admin});
  const momentService = createMomentCommunityService({communityRepo, shareRepo, workspaceRepo, productId: PRODUCT, admin});
  const authenticate = async request => {
    const subjectId = request.headers?.account;
    if (!subjectId) throw new ApiError(401, 'unauthenticated', 'login');
    return principal(subjectId);
  };
  const handle = createCommunityHandler({authenticate, service, productId: PRODUCT});
  return {service, momentService, handle, rows, save, discoverRepo, communityRepo, seed: () => communityRepo.seedShares(rows)};
}
const call = (handle, method, path, {body, account, key} = {}) => handle({method, path, query: new URLSearchParams(), headers: {...(account ? {account} : {}), ...(key ? {'idempotency-key': key} : {}), ...(body ? {'content-type': 'application/json'} : {})}, body: body ? JSON.stringify(body) : ''});

test('#2246 기본값 받음: 끌 끄기 전에는 AI 고객 반응이 그대로 된다', async () => {
  const d = setup();
  const base = await d.save('alice', '기준 트리', [{title: '기준 무대', url: V('base1111111'), keywords: []}]);
  for (const row of d.rows) await d.discoverRepo.set({productId: PRODUCT, subjectId: row.subjectId, treeId: row.treeId, discover: true});
  d.seed();
  await d.service.react('ai1', base.shareId, true, 'heart');
  const c = await d.service.comment('ai1', base.shareId, '좋아요', 'key-ai-1');
  assert.ok(c.id);
  await d.service.favorite('ai1', base.shareId, true);
  const stats = await d.service.socialStats(base.shareId, 'alice');
  assert.equal(stats.hearts, 1);
  assert.equal(stats.comments, 1);
  assert.equal(stats.favorites, 1);
});

test('#2246 끄기: AI 고객 거절·사람은 그대로·숨김·다시 켜면 돌아옴', async () => {
  const d = setup();
  const base = await d.save('alice', '기준 트리', [{title: '기준 무대', url: V('base1111111'), keywords: []}]);
  for (const row of d.rows) await d.discoverRepo.set({productId: PRODUCT, subjectId: row.subjectId, treeId: row.treeId, discover: true});
  d.seed();
  // 끄기 전에 AI와 사람이 반응을 남긴다.
  await d.service.react('ai1', base.shareId, true, 'heart');
  await d.service.react('bob', base.shareId, true, 'heart');
  await d.service.comment('ai1', base.shareId, 'AI 댓글', 'key-ai-2');
  await d.service.comment('bob', base.shareId, '사람 댓글', 'key-bob-1');
  await d.service.favorite('ai1', base.shareId, true);
  // 끄기
  const off = await call(d.handle, 'PUT', '/api/community/me/ai-reactions', {account: 'alice', body: {receiveAi: false}});
  assert.equal(off.status, 200);
  assert.equal(off.body.receiveAi, false);
  // AI 고객 거절
  await assert.rejects(() => d.service.react('ai1', base.shareId, true, 'heart'), /AI 반응을 받지 않아요/);
  await assert.rejects(() => d.service.comment('ai1', base.shareId, '또', 'key-ai-3'), /AI 반응을 받지 않아요/);
  await assert.rejects(() => d.service.favorite('ai1', base.shareId, true), /AI 반응을 받지 않아요/);
  await assert.rejects(() => d.momentService.react('ai1', base.shareId, base.tree.moments[0].id, true), /AI 반응을 받지 않아요/);
  await assert.rejects(() => d.momentService.comment('ai1', base.shareId, base.tree.moments[0].id, '또', 'key-ai-m1'), /AI 반응을 받지 않아요/);
  // 사람 회원 반응은 그대로
  await d.service.react('bob', base.shareId, true, 'heart');
  const c2 = await d.service.comment('bob', base.shareId, '사람 둘째', 'key-bob-2');
  assert.ok(c2.id);
  // 숨김: 개수에서 AI 몫이 빠지고 댓글 목록에서 AI 댓글이 빠진다.
  const stats = await d.service.socialStats(base.shareId, 'alice');
  assert.equal(stats.hearts, 1, 'AI 공감은 빠지고 사람 공감만 남는다');
  assert.equal(stats.comments, 2, 'AI 댓글은 빠지고 사람 댓글만 남는다');
  assert.equal(stats.favorites, 0, 'AI 담기는 빠진다');
  const page = await d.service.commentsPage(base.shareId, 'alice');
  assert.ok(page.comments.every(c => c.body !== 'AI 댓글'), 'AI 댓글이 목록에 없다');
  assert.ok(page.comments.some(c => c.body === '사람 둘째'));
  const mstats = await d.momentService.statsForShare({shareId: base.shareId});
  assert.equal(mstats[0].aiHearts, 0);
  // 다시 켜면 돌아온다
  const on = await call(d.handle, 'PUT', '/api/community/me/ai-reactions', {account: 'alice', body: {receiveAi: true}});
  assert.equal(on.body.receiveAi, true);
  const stats2 = await d.service.socialStats(base.shareId, 'alice');
  assert.equal(stats2.hearts, 2);
  assert.equal(stats2.comments, 3);
  assert.equal(stats2.favorites, 1);
  const page2 = await d.service.commentsPage(base.shareId, 'alice');
  assert.ok(page2.comments.some(c => c.body === 'AI 댓글'));
});

test('#2246 설정 길: 본인 것만 읽고 쓰고, 기본값은 받음', async () => {
  const d = setup();
  const got = await call(d.handle, 'GET', '/api/community/me/ai-reactions', {account: 'alice'});
  assert.equal(got.status, 200);
  assert.equal(got.body.receiveAi, true);
  const put = await call(d.handle, 'PUT', '/api/community/me/ai-reactions', {account: 'alice', body: {receiveAi: false}});
  assert.equal(put.body.receiveAi, false);
  const got2 = await call(d.handle, 'GET', '/api/community/me/ai-reactions', {account: 'alice'});
  assert.equal(got2.body.receiveAi, false);
  const bad = await call(d.handle, 'PUT', '/api/community/me/ai-reactions', {account: 'alice', body: {receiveAi: 'yes'}});
  assert.equal(bad.status, 400);
});
