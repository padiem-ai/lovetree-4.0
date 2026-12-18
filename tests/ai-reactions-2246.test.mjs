// #2246: AI 회원 반응 받기 설정 — 기본 받음, 끄면 AI 고객의 공감·댓글·담기를 서버가 거절하고 이미 받은 것은 숨긴다.
// #2249: 받는 범위(모두 받기 / 댓글은 빼기) — 종류별 거절·숨김, AI 고객의 트리 담기(담긴 횟수), 설정 캐시 만료·저장 시 비우기.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createTree, editTree, addMoment} from '../src/domain.js';
import {createWorkspaceService} from '../server/workspace-service.js';
import {createMemoryWorkspaceRepo} from '../server/testing/memory-workspace-repo.js';
import {createMemoryShareRepo} from '../server/testing/memory-share-repo.js';
import {createMemoryCommunityRepo} from '../server/testing/memory-community-repo.js';
import {createMemoryTreeDiscoverRepo} from '../server/testing/memory-tree-discover-repo.js';
import {createCommunityService, createCommunityHandler} from '../server/community-service.js';
import {createShareService, createShareHandler} from '../server/share-service.js';
import {createAiReactionSettingsReader, AI_REACTION_CACHE_TTL_MS} from '../server/ai-reaction-settings.js';
import {createMomentCommunityService} from '../server/moment-community-service.js';
import {ApiError} from '../server/errors.js';
import {createRateLimiter, REQUEST_RATE_LIMITS} from '../server/rate-limit.js';

const PRODUCT = 'lovetree-test', principal = s => ({productId: PRODUCT, subjectId: s});
const CLOCK = '2026-11-01T00:00:00.000Z';
const V = id => 'https://www.youtube.com/watch?v=' + id;

function setup({rateLimiter = null} = {}) {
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
  // 운영과 같이 설정 읽기 한 벌을 모든 서비스가 나눠 쓴다. 시계는 시험이 돌린다(캐시 만료 확인).
  let clock = Date.parse(CLOCK);
  const aiReactionSettings = createAiReactionSettingsReader({communityRepo, productId: PRODUCT, now: () => clock});
  const service = createCommunityService({communityRepo, shareRepo, workspaceRepo, productId: PRODUCT, admin, aiReactionSettings});
  const momentService = createMomentCommunityService({communityRepo, shareRepo, workspaceRepo, productId: PRODUCT, admin, aiReactionSettings});
  const shareService = createShareService({shareRepo, workspaceRepo, communityRepo, productId: PRODUCT, admin, aiReactionSettings});
  const shareHandle = createShareHandler({authenticate: async request => principal(request.headers?.account), service: shareService, workspace, productId: PRODUCT});
  const authenticate = async request => {
    const subjectId = request.headers?.account;
    if (!subjectId) throw new ApiError(401, 'unauthenticated', 'login');
    return principal(subjectId);
  };
  const handle = createCommunityHandler({authenticate, service, productId: PRODUCT, rateLimiter});
  return {service, momentService, handle, shareHandle, workspaceRepo, rows, save, discoverRepo, communityRepo, aiReactionSettings, advance: ms => { clock += ms; }, seed: () => communityRepo.seedShares(rows)};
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

// ===== #2249 아이디어 2: 받는 범위(모두 받기 / 댓글은 빼기) =====
const putPref = (d, body, account = 'alice') => call(d.handle, 'PUT', '/api/community/me/ai-reactions', {account, body});
const scopeError = e => e.status === 403 && e.code === 'ai_reactions_scope';
async function openedShare(d, title = '기준 트리') {
  const base = await d.save('alice', title, [{title: '기준 무대', url: V('base1111111'), keywords: []}]);
  for (const row of d.rows) await d.discoverRepo.set({productId: PRODUCT, subjectId: row.subjectId, treeId: row.treeId, discover: true});
  d.seed();
  return base;
}

test('#2249 댓글은 빼기: 서버가 AI 댓글·답글·순간 댓글만 거절하고 공감·담기·순간 공감과 사람 댓글은 그대로다', async () => {
  const d = setup();
  const base = await openedShare(d);
  const momentId = base.tree.moments[0].id;
  const parent = await d.service.comment('bob', base.shareId, '사람 댓글', 'key-bob-p');
  const put = await putPref(d, {scope: 'no_comments'});
  assert.equal(put.status, 200);
  assert.deepEqual({receiveAi: put.body.receiveAi, scope: put.body.scope}, {receiveAi: true, scope: 'no_comments'});
  // AI 고객의 댓글·답글·순간 댓글은 거절된다(사람이 아니라 AI일 때만).
  await assert.rejects(() => d.service.comment('ai1', base.shareId, 'AI 댓글', 'key-ai-s1'), scopeError);
  await assert.rejects(() => d.service.comment('ai1', base.shareId, 'AI 답글', 'key-ai-s2', parent.id), scopeError);
  await assert.rejects(() => d.momentService.comment('ai1', base.shareId, momentId, 'AI 순간 댓글', 'key-ai-s3'), scopeError);
  // 공감·담기·순간 공감은 그대로 받는다.
  await d.service.react('ai1', base.shareId, true, 'heart');
  await d.service.favorite('ai1', base.shareId, true);
  await d.momentService.react('ai1', base.shareId, momentId, true);
  const stats = await d.service.socialStats(base.shareId, 'alice');
  assert.equal(stats.hearts, 1);
  assert.equal(stats.favorites, 1);
  // 사람 댓글은 설정과 상관없다.
  const human = await d.service.comment('bob', base.shareId, '사람 둘째', 'key-bob-s');
  assert.ok(human.id);
  // 안 받음은 범위와 상관없이 전부 막고, 범위 값은 그대로 남는다.
  await putPref(d, {receiveAi: false});
  await assert.rejects(() => d.service.react('ai1', base.shareId, true, 'like'), e => e.status === 403 && e.code === 'ai_reactions_off');
  assert.equal((await call(d.handle, 'GET', '/api/community/me/ai-reactions', {account: 'alice'})).body.scope, 'no_comments');
});

test('#2249 숨김은 종류별: 댓글은 빼기면 AI 댓글만 숨고 공감·담기 숫자는 남으며, 모두 받기로 돌리면 다시 보인다', async () => {
  const d = setup();
  const base = await openedShare(d);
  const momentId = base.tree.moments[0].id;
  await d.service.react('ai1', base.shareId, true, 'heart');
  await d.service.react('bob', base.shareId, true, 'heart');
  await d.service.favorite('ai1', base.shareId, true);
  await d.service.comment('ai1', base.shareId, 'AI 댓글', 'key-ai-h1');
  await d.service.comment('bob', base.shareId, '사람 댓글', 'key-bob-h1');
  await d.momentService.react('ai1', base.shareId, momentId, true);
  await d.momentService.comment('ai1', base.shareId, momentId, 'AI 순간 댓글', 'key-ai-h2');
  await d.momentService.comment('bob', base.shareId, momentId, '사람 순간 댓글', 'key-bob-h2');
  await putPref(d, {scope: 'no_comments'});
  const stats = await d.service.socialStats(base.shareId, 'alice');
  assert.equal(stats.comments, 1, 'AI 댓글만 빠진다');
  assert.equal(stats.hearts, 2, 'AI 공감은 그대로 센다');
  assert.equal(stats.favorites, 1, 'AI 담기는 그대로 센다');
  const page = await d.service.commentsPage(base.shareId, 'alice');
  assert.deepEqual(page.comments.map(c => c.body), ['사람 댓글']);
  const moment = (await d.momentService.statsForShare({shareId: base.shareId}))[0];
  assert.equal(moment.comments, 1, '순간 댓글도 AI 몫만 빠진다');
  assert.equal(moment.aiHearts, 1, '순간 AI 공감은 그대로다');
  const momentComments = await d.momentService.comments(base.shareId, momentId, 'alice');
  assert.deepEqual(momentComments.map(c => c.body), ['사람 순간 댓글']);
  // 지우지 않았으니 모두 받기로 돌리면 다시 보인다.
  await putPref(d, {scope: 'all'});
  assert.equal((await d.service.socialStats(base.shareId, 'alice')).comments, 2);
  assert.equal((await d.service.commentsPage(base.shareId, 'alice')).comments.length, 2);
  assert.equal((await d.momentService.comments(base.shareId, momentId, 'alice')).length, 2);
  // 안 받음은 세 종류 모두 숨긴다(범위와 상관없이).
  await putPref(d, {receiveAi: false});
  const off = await d.service.socialStats(base.shareId, 'alice');
  assert.deepEqual([off.hearts, off.favorites, off.comments], [1, 0, 1]);
});

test('#2249 AI 고객의 트리 담기: 안 받음이면 담기는 되지만 주인의 담긴 횟수는 올리지 않고, 받음·댓글은 빼기·사람은 센다', async () => {
  const d = setup();
  const trees = {};
  for (const owner of ['alice', 'carol', 'dave']) {
    trees[owner] = await d.save(owner, owner + ' 트리', [{title: owner + ' 무대', url: V(owner.padEnd(11, 'x').slice(0, 11)), keywords: []}]);
  }
  d.seed();
  await putPref(d, {scope: 'no_comments'}, 'carol');
  await putPref(d, {receiveAi: false}, 'dave');
  const countOf = async owner => d.workspaceRepo.getTreeSaveCount({productId: PRODUCT, subjectId: owner, treeId: trees[owner].tree.id});
  const saveTree = async (who, owner, expectedRevision) => d.shareHandle({
    method: 'POST', path: '/api/visits/' + trees[owner].shareId + '/tree/save',
    headers: {account: who, 'content-type': 'application/json', 'idempotency-key': 'save-' + who + '-' + owner},
    body: JSON.stringify({expectedSubject: who, expectedRevision, order: 'original'})
  });
  let revision = 0;
  for (const [owner, expected] of [['alice', 1], ['carol', 1], ['dave', 0]]) {
    const saved = await saveTree('ai1', owner, revision);
    assert.equal(saved.status, 200, owner + ' 트리 담기는 AI 고객도 된다');
    revision = saved.body.revision;
    assert.equal(await countOf(owner), expected, owner + ': AI 고객의 담기 뒤 담긴 횟수');
  }
  // 사람은 주인이 AI 반응을 안 받아도 센다.
  const human = await saveTree('bob', 'dave', 0);
  assert.equal(human.status, 200);
  assert.equal(await countOf('dave'), 1, '사람 담기는 센다');
});

test('#2249 설정 길: 바뀐 칸만 보내도 되고, 범위만·받기만·둘 다가 되며, 잘못된 값은 400이다', async () => {
  const d = setup();
  const first = await call(d.handle, 'GET', '/api/community/me/ai-reactions', {account: 'alice'});
  assert.deepEqual({receiveAi: first.body.receiveAi, scope: first.body.scope}, {receiveAi: true, scope: 'all'});
  const scopeOnly = await putPref(d, {scope: 'no_comments'});
  assert.deepEqual({receiveAi: scopeOnly.body.receiveAi, scope: scopeOnly.body.scope}, {receiveAi: true, scope: 'no_comments'});
  const receiveOnly = await putPref(d, {receiveAi: false});
  assert.deepEqual({receiveAi: receiveOnly.body.receiveAi, scope: receiveOnly.body.scope}, {receiveAi: false, scope: 'no_comments'}, '받기만 바꿔도 범위는 남는다');
  const both = await putPref(d, {receiveAi: true, scope: 'all'});
  assert.deepEqual({receiveAi: both.body.receiveAi, scope: both.body.scope}, {receiveAi: true, scope: 'all'});
  for (const body of [{}, {scope: 'comments_only'}, {scope: 3}, {scope: null}, {receiveAi: 'yes'}, {receiveAi: true, scope: ''}]) {
    assert.equal((await putPref(d, body)).status, 400, JSON.stringify(body) + '은 거절한다');
  }
  assert.equal((await call(d.handle, 'GET', '/api/community/me/ai-reactions', {account: 'alice'})).body.scope, 'all', '거절된 요청은 값을 바꾸지 않는다');
  // 본인 것만 읽고 쓴다 — 다른 회원은 영향이 없다.
  assert.equal((await call(d.handle, 'GET', '/api/community/me/ai-reactions', {account: 'bob'})).body.scope, 'all');
  assert.equal((await call(d.handle, 'GET', '/api/community/me/ai-reactions')).status, 401);
  assert.deepEqual(await d.communityRepo.aiReactionPrefCounts({productId: PRODUCT}), {on: 1, off: 0, noComments: 0});
  await putPref(d, {scope: 'no_comments'}, 'carol');
  await putPref(d, {receiveAi: false}, 'dave');
  assert.deepEqual(await d.communityRepo.aiReactionPrefCounts({productId: PRODUCT}), {on: 2, off: 1, noComments: 1}, '운영센터 집계: 받는 쪽 안의 댓글은 빼기 수');
});

test('#2249 설정 캐시: 저장하면 바로 새 값, 다른 서버가 바꾼 값은 만료(5분) 뒤에 새 값', async () => {
  const d = setup();
  const base = await openedShare(d);
  await d.service.react('ai1', base.shareId, true, 'heart'); // 받음으로 읽어 캐시에 둔다
  // 다른 서버가 저장소를 바꾼 경우처럼 서비스를 거치지 않고 바꾼다.
  await d.communityRepo.setAiReactionSettings({productId: PRODUCT, subjectId: 'alice', receiveAi: false});
  await d.service.react('ai1', base.shareId, true, 'like'); // 만료 전에는 옛 값(받음)
  d.advance(AI_REACTION_CACHE_TTL_MS - 1000);
  await d.service.react('ai1', base.shareId, true, 'love');
  d.advance(2000);
  await assert.rejects(() => d.service.react('ai1', base.shareId, true, 'wow'), e => e.code === 'ai_reactions_off');
  // 이 서버에서 저장하면 만료를 기다리지 않는다 — 트리 서비스와 순간 서비스가 같은 값을 본다.
  await putPref(d, {receiveAi: true});
  await d.service.react('ai1', base.shareId, true, 'wow');
  await d.momentService.react('ai1', base.shareId, base.tree.moments[0].id, true);
  await putPref(d, {receiveAi: false});
  await assert.rejects(() => d.momentService.react('ai1', base.shareId, base.tree.moments[0].id, true), e => e.code === 'ai_reactions_off', '순간 서비스도 저장 직후 새 값을 본다');
  assert.equal(AI_REACTION_CACHE_TTL_MS, 5 * 60 * 1000);
});

// 보안 점검 2026-12-18: AI 반응 받기 설정 쓰기(PUT·POST)에 계정별 한도를 건다.
test('보안 점검 2026-12-18: AI 반응 받기 설정 쓰기에 계정별 한도를 걸고 다른 계정과 섞지 않는다', async () => {
  let at = Date.parse(CLOCK);
  const limiter = createRateLimiter({now: () => at});
  const d = setup({rateLimiter: limiter});
  const limit = REQUEST_RATE_LIMITS.selfWrite.account[0].limit;
  for (const method of ['PUT', 'POST']) {
    at += 61_000;
    const body = {receiveAi: method === 'PUT'};
    for (let i = 0; i < limit; i += 1) {
      assert.equal((await call(d.handle, method, '/api/community/me/ai-reactions', {account: 'alice', body})).status, 200, `${method} ${i}`);
    }
    const blocked = await call(d.handle, method, '/api/community/me/ai-reactions', {account: 'alice', body});
    assert.equal(blocked.status, 429);
    assert.equal(blocked.body.error.code, 'rate_limited');
    assert.ok(Number(blocked.headers['retry-after']) >= 1);
    assert.equal((await call(d.handle, method, '/api/community/me/ai-reactions', {account: 'bob', body})).status, 200, '다른 계정은 섞이지 않는다');
  }
});
