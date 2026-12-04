import { listenOnSafePort } from './helpers/safe-port.mjs';
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import net from 'node:net';
import { createWorkspaceApi, refreshUnauthorized } from '../public/v41/api.mjs';
import { setVisitMode } from '../public/v41/visit-mode.mjs';
import { createMemberSession } from '../public/v41/member-session.mjs';
import { addMoment, createTree, linkMoments, validateState, EMPTY_STATE } from '../src/domain.js';
import { ApiError } from '../server/errors.js';
import { createApiHandler, createNodeHandler, WORKSPACE_MAX_BODY_BYTES } from '../server/http.js';
import { createWorkspaceService, readStoredDocument, requestHashOf } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createRateLimiter } from '../server/rate-limit.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';

const unhandled = [];
const captureUnhandled = error => unhandled.push(error);
process.on('unhandledRejection', captureUnhandled);
after(() => process.off('unhandledRejection', captureUnhandled));

const PRODUCT = 'lovetree-test';
const subjectForHandle = new WeakMap();
const CLOCK = '2026-10-27T00:00:00.000Z';
const base = { subject: '윤슬', note: '오래 기억하고 싶은 마음', emotion: '설렘', date: '2026-10-27', url: '' };

function sampleState() {
  const first = createTree({ ...base, title: '첫 목소리' }, CLOCK);
  const rootId = first.moments[0].id;
  const second = addMoment(first, { ...base, title: '함께 부른 노래', relation: '직접 만나고 싶어서' }, rootId, CLOCK);
  const third = addMoment(second, { ...base, title: '돌아오는 길', relation: '노래가 남아서' }, second.moments[1].id, CLOCK);
  return { version: 1, trees: [linkMoments(third, second.moments[1].id, third.moments[2].id, CLOCK)] };
}

function buildHandle({ repo = createMemoryWorkspaceRepo(), principal = { productId: PRODUCT, subjectId: 'usr_a' }, mode = 'ok', maxBodyBytes, workspaceMaxBodyBytes } = {}) {
  const service = createWorkspaceService({ repo, productId: PRODUCT });
  const authenticate = async () => {
    if (mode === 'none') return null;
    if (mode === 'unconfigured') throw new ApiError(503, 'auth_unavailable', '로그인 연결이 아직 준비되지 않았어요.');
    if (mode === 'boom') throw new Error('연결 내부 오류');
    // 테스트 전용 주입. 실제 서버에서는 인증 어댑터가 요청에서 검증된 principal을 만든다.
    return principal;
  };
  const handle = createApiHandler({ authenticate, service, productId: PRODUCT, maxBodyBytes, workspaceMaxBodyBytes });
  subjectForHandle.set(handle, principal.subjectId);
  return { handle, repo, service };
}

const put = (handle, payload, extra = {}) => handle({
  method: 'PUT', path: '/api/workspace', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ ...payload, expectedSubject: subjectForHandle.get(handle) }), ...extra
});
const get = (handle, extra = {}) => handle({ method: 'GET', path: '/api/workspace', headers: {}, ...extra });

test('방문 모드는 저장 요청을 fetch 전에 막고 읽기와 방문 종료 뒤 저장은 유지한다', async (t) => {
  setVisitMode(true);
  t.after(() => setVisitMode(false));
  const calls = [], warnings = [], originalWarn = console.warn;
  console.warn = (...args) => warnings.push(args);
  t.after(() => { console.warn = originalWarn; });
  const api = createWorkspaceApi({fetchImpl:async () => {
    calls.push('fetch');
    return Response.json({revision:0,state:{version:1,trees:[]}});
  }});
  assert.equal((await api.get()).ok, true);
  assert.deepEqual(calls, ['fetch']);
  for (const answer of [await api.put({}), await api.removeMedia('사진', 'subject')]) {
    assert.equal(answer.ok, false);
    assert.equal(answer.status, 403);
    assert.equal(answer.code, 'visit_read_only');
  }
  assert.deepEqual(calls, ['fetch']);
  assert.equal(warnings.length, 2);
  assert.match(String(warnings[0][0]), /저장 요청을 보내지 않았어요/);
  setVisitMode(false);
  globalThis.LT41_VISIT_READ_ONLY = true;
  assert.equal((await api.put({})).code, 'visit_read_only');
  globalThis.LT41_VISIT_READ_ONLY = false;
  assert.equal((await api.put({})).ok, true);
  assert.deepEqual(calls, ['fetch', 'fetch']);
  assert.equal(warnings.length, 3);
});

test('방문 전역 표시는 인증 갱신 POST도 보내지 않는다', async (t) => {
  setVisitMode(false);
  globalThis.LT41_VISIT_READ_ONLY = true;
  t.after(() => { globalThis.LT41_VISIT_READ_ONLY = false; });
  const calls = [];
  const response = new Response(null, {status:401});
  const answer = await refreshUnauthorized({
    fetchImpl:async () => { calls.push('refresh'); return new Response(null, {status:204}); },
    request:async () => new Response(null, {status:200}),
    response
  });
  assert.equal(answer, response);
  assert.deepEqual(calls, []);
});

test('save then read preserves ids, parents, links and order', async () => {
  const { handle } = buildHandle();
  const state = sampleState();
  const saved = await put(handle, { state, expectedRevision: 0, clientKey: 'k-1' });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.revision, 1);
  const read = await get(handle);
  assert.deepEqual(read.body.state, validateState(state));
  const moments = read.body.state.trees[0].moments;
  assert.deepEqual(moments.map(m => m.id), state.trees[0].moments.map(m => m.id));
  assert.deepEqual(moments.map(m => m.parentId), state.trees[0].moments.map(m => m.parentId));
  assert.deepEqual(moments.map(m => m.links), state.trees[0].moments.map(m => m.links));
});

test('4.1 저장 API는 429의 Retry-After를 읽는다', async () => {
  const api = createWorkspaceApi({fetchImpl:async () => new Response(JSON.stringify({error:{code:'rate_limited'}}), {status:429, headers:{'retry-after':'9'}})});
  const result = await api.put({state:EMPTY_STATE(), expectedRevision:0, clientKey:'rate-header'});
  assert.equal(result.status,429);
  assert.equal(result.retryAfterSeconds,9);
});

test('워크스페이스 저장 횟수 제한은 개정을 늘리지 않고 창이 지나면 다시 허용한다', async () => {
  let at = Date.parse('2026-11-28T00:00:00.000Z');
  const repo = createMemoryWorkspaceRepo();
  const service = createWorkspaceService({ repo, productId: PRODUCT, rateLimiter: createRateLimiter({now:()=>at}) });
  const principal = { productId: PRODUCT, subjectId: 'usr_rate' };
  const state = sampleState();
  let revision = 0;
  for (let index = 0; index < 15; index += 1) {
    const saved = await service.write(principal, {state, expectedRevision:revision, clientKey:`rate-${index}`});
    revision = saved.revision;
  }
  await assert.rejects(() => service.write(principal, {state, expectedRevision:revision, clientKey:'rate-blocked'}), error => error.status === 429 && error.code === 'rate_limited');
  assert.equal((await repo.load(principal)).revision, 15);
  at += 10_001;
  const saved = await service.write(principal, {state, expectedRevision:revision, clientKey:'rate-after-window'});
  assert.equal(saved.revision, 16);
});

test('트리별 열 화면은 서버에 저장되고 한 트리를 바꿔도 재로그인 뒤 다른 트리의 값이 유지된다', async (t) => {
  const { handle } = buildHandle();
  const views = ['tree', 'board', 'book', 'network'];
  const trees = views.map(openView => createTree({ ...base, title: '첫 순간', openView }, CLOCK));
  const saved = await put(handle, { state: { version: 1, trees }, expectedRevision: 0, clientKey: 'open-view-1' });
  assert.equal(saved.status, 200);
  const viewList = state => state.trees.map(tree => tree.openView);
  assert.deepEqual(viewList((await get(handle)).body.state), views);

  const api = createWorkspaceApi({ fetchImpl: async (path, request) => {
    if (path === '/auth/logout') return Response.json({ ok: true });
    const result = await handle({ ...request, path, query: new URLSearchParams({ features: 'bound-writes' }) });
    return Response.json(result.body, { status: result.status });
  } });
  const login = () => {
    const session = createMemberSession({ api, draftStorage: null, cacheStorage: null, delay: () => new Promise(() => {}) });
    t.after(() => session.dispose());
    return session;
  };
  const first = login();
  await first.start();
  first.apply('editTree', { ...trees[0], openView: 'book' }, { treeId: trees[0].id });
  await first.act('retry');
  assert.equal(first.snapshot().dirty, false);
  await first.act('logout');
  assert.equal(first.snapshot().owned, false);
  assert.equal(first.state().trees.length, 0);

  const next = login();
  await next.start();
  assert.equal(next.snapshot().writable, true);
  assert.deepEqual(viewList(next.state()), ['book', 'board', 'book', 'network']);
  assert.deepEqual(next.state().trees.slice(1), trees.slice(1));
});

test('열 화면이 없던 저장 요청은 배포 뒤에도 재전송할 수 있고 다른 열 화면이면 충돌한다', async () => {
  const { handle, repo } = buildHandle();
  const doc = validateState(sampleState());
  for (const tree of doc.trees) delete tree.openView;
  const clientKey = 'saved-before-open-view';
  const expectedRevision = 0;
  const requestHash = createHash('sha256').update(JSON.stringify(doc) + '\n' + expectedRevision, 'utf8').digest('hex');
  const previous = await repo.commit({ productId: PRODUCT, subjectId: 'usr_a', doc, clientKey, expectedRevision, requestHash });
  assert.equal(previous.status, 'saved');
  assert.equal((await get(handle)).body.state.trees[0].openView, 'tree');

  const replay = await put(handle, { state: doc, expectedRevision, clientKey });
  assert.equal(replay.status, 200);
  assert.equal(replay.body.revision, previous.revision);
  doc.trees[0].openView = 'board';
  const conflict = await put(handle, { state: doc, expectedRevision, clientKey });
  assert.equal(conflict.status, 409);
  assert.equal(conflict.body.error.code, 'client_key_conflict');
});

test('모르는 설정은 읽기·일반 편집·저장 뒤에도 유지된다', async () => {
  const { handle, repo } = buildHandle();
  const principal = { productId: PRODUCT, subjectId: 'usr_a' };
  const state = validateState(sampleState());
  const stored = { ...state, prefs: { ...state.prefs, futureShelfOpenMode: 'direct' } };
  await repo.commit({ ...principal, doc: stored, expectedRevision: 0, clientKey: 'seed-future-pref', requestHash: '0'.repeat(64) });

  const first = await get(handle);
  assert.equal(first.body.state.prefs.futureShelfOpenMode, 'direct');
  const edited = { ...first.body.state, trees: [{ ...first.body.state.trees[0], title: '일반 편집' }] };
  const saved = await put(handle, { state: edited, expectedRevision: first.body.revision, clientKey: 'save-future-pref' });
  assert.equal(saved.status, 200);
  const reread = await get(handle);
  assert.equal(reread.body.state.prefs.futureShelfOpenMode, 'direct');
  assert.equal((await repo.load(principal)).doc.prefs.futureShelfOpenMode, 'direct');
});

test('#1718 서버는 옛 미지원 설정을 읽기에서 정식 키로 옮기고 저장 뒤에도 중복하지 않는다', async () => {
  const { handle, repo } = buildHandle();
  const principal = { productId: PRODUCT, subjectId: 'usr_a' };
  const unknown = Object.fromEntries(Array.from({length: 37}, (_, index) => [`future-${index}`, index]));
  const legacyPrefs = { ...unknown, homeCards: 'popular', boardTheme: 'paper' };
  await repo.commit({ ...principal, doc: { version: 1, trees: [], prefs: legacyPrefs }, expectedRevision: 0, clientKey: 'legacy-view-prefs', requestHash: '0'.repeat(64) });

  const first = await get(handle);
  assert.equal(first.status, 200);
  assert.equal(first.body.state.prefs.homeCards, 'popular');
  assert.equal(first.body.state.prefs.boardTheme, 'paper');
  assert.equal(Object.keys(first.body.state.prefs).filter(key => key.startsWith('future-')).length, 32);
  assert.deepEqual((await repo.load(principal)).doc.prefs, legacyPrefs, '읽기는 운영 저장 문서를 다시 쓰지 않는다');

  const saved = await put(handle, { state: first.body.state, expectedRevision: first.body.revision, clientKey: 'save-view-prefs' });
  assert.equal(saved.status, 200);
  const reread = await get(handle);
  assert.equal(reread.body.state.prefs.homeCards, 'popular');
  assert.equal(reread.body.state.prefs.boardTheme, 'paper');
  const stored = (await repo.load(principal)).doc.prefs;
  assert.equal(stored.homeCards, 'popular');
  assert.equal(stored.boardTheme, 'paper');
  assert.equal(Object.keys(stored).filter(key => key === 'homeCards').length, 1);
  assert.equal(Object.keys(stored).filter(key => key === 'boardTheme').length, 1);
});

test('#1718 서버 저장·읽기는 첫 화면 카드·보드 판의 허용 값 밖을 기본값으로 바꾼다', async () => {
  const { handle, repo } = buildHandle();
  const principal = { productId: PRODUCT, subjectId: 'usr_a' };
  const invalid = await put(handle, { state: { version: 1, trees: [], prefs: { homeCards: 'invalid', boardTheme: 'invalid' } }, expectedRevision: 0, clientKey: 'invalid-view-prefs' });
  assert.equal(invalid.status, 200);
  const invalidRead = await get(handle);
  assert.equal(invalidRead.body.state.prefs.homeCards, 'mix');
  assert.equal(invalidRead.body.state.prefs.boardTheme, 'auto');
  assert.equal((await repo.load(principal)).doc.prefs.homeCards, 'mix');
  assert.equal((await repo.load(principal)).doc.prefs.boardTheme, 'auto');

  const valid = await put(handle, { state: { ...invalidRead.body.state, prefs: { ...invalidRead.body.state.prefs, homeCards: 'mine', boardTheme: 'night' } }, expectedRevision: invalidRead.body.revision, clientKey: 'valid-view-prefs' });
  assert.equal(valid.status, 200);
  const validRead = await get(handle);
  assert.equal(validRead.body.state.prefs.homeCards, 'mine');
  assert.equal(validRead.body.state.prefs.boardTheme, 'night');
});

test('#1718 기존 미지원 기본값도 옛 PUT 재전송 해시를 유지한다', async () => {
  const { handle, repo } = buildHandle();
  const principal = { productId: PRODUCT, subjectId: 'usr_a' };
  const state = { ...EMPTY_STATE(), prefs: { ...EMPTY_STATE().prefs, homeCards: 'mix', boardTheme: 'auto' } };
  const requestHash = createHash('sha256').update(JSON.stringify(state) + '\n0', 'utf8').digest('hex');
  const previous = await repo.commit({ ...principal, doc: state, expectedRevision: 0, clientKey: 'legacy-default-view-prefs', requestHash });
  assert.equal(previous.status, 'saved');
  const retry = await put(handle, { state, expectedRevision: 0, clientKey: 'legacy-default-view-prefs' });
  assert.equal(retry.status, 200);
  assert.equal(retry.body.revision, previous.revision);
});

test('새 설정의 기본값은 요청 해시에서 생략하고 다른 값은 포함한다', () => {
  const state = validateState(sampleState());
  const legacyTrees = state.trees.map(tree => {
    if (tree.openView !== 'tree') return tree;
    const { openView, ...previousFields } = tree;
    return previousFields;
  });
  const legacyHash = createHash('sha256').update(JSON.stringify({ ...state, trees: legacyTrees }) + '\n0', 'utf8').digest('hex');
  assert.equal(requestHashOf(state, 0), legacyHash, '기존 문서의 해시는 바뀌지 않는다');
  const defaults = { ...state.prefs, futureOpenMode: 'preview' };
  const withDefault = { ...state, prefs: { ...state.prefs, futureOpenMode: 'preview' } };
  const withoutDefault = { ...state, prefs: { ...state.prefs } };
  const changed = { ...state, prefs: { ...state.prefs, futureOpenMode: 'direct' } };
  assert.equal(requestHashOf(withDefault, 0, defaults), requestHashOf(withoutDefault, 0, defaults));
  assert.notEqual(requestHashOf(changed, 0, defaults), requestHashOf(withoutDefault, 0, defaults));
});

test('cached media metadata survives a save and is returned on the next read', async () => {
  const { handle } = buildHandle();
  const tree = sampleState().trees[0];
  const withMedia = addMoment(tree, {
    ...base, title: '다시 본 무대 영상', url: 'https://youtu.be/dQw4w9WgXcQ?t=83',
    mediaMetadata: { title: '무대 영상', channel: '윤슬 채널', source: 'youtu.be' }
  }, tree.moments[0].id, CLOCK);
  assert.equal((await put(handle, { state: { version: 1, trees: [withMedia] }, expectedRevision: 0, clientKey: 'k-1' })).status, 200);
  const read = await get(handle);
  const moment = read.body.state.trees[0].moments.find(m => m.url.startsWith('https://youtu.be/'));
  assert.deepEqual(moment.mediaMetadata, { title: '무대 영상', channel: '윤슬 채널', source: 'youtu.be' });
});

test('media metadata source is always re-derived from the moment link', async () => {
  const { handle } = buildHandle();
  const tree = sampleState().trees[0];
  const withMedia = addMoment(tree, {
    ...base, title: '영상 링크 순간', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    mediaMetadata: { title: '무대 영상', channel: '윤슬 채널', source: 'evil.example' }
  }, tree.moments[0].id, CLOCK);
  await put(handle, { state: { version: 1, trees: [withMedia] }, expectedRevision: 0, clientKey: 'k-1' });
  const read = await get(handle);
  const moment = read.body.state.trees[0].moments.find(m => m.title === '영상 링크 순간');
  assert.deepEqual(moment.mediaMetadata, { title: '무대 영상', channel: '윤슬 채널', source: 'www.youtube.com' });
});

test('a malformed media metadata value is refused as an invalid document', async () => {
  const { handle } = buildHandle();
  const state = sampleState();
  const forged = { ...state, trees: [{ ...state.trees[0], moments: state.trees[0].moments.map((m, i) => i === 1 ? { ...m, url: 'https://youtu.be/dQw4w9WgXcQ', mediaMetadata: '무대 영상' } : m) }] };
  const saved = await put(handle, { state: forged, expectedRevision: 0, clientKey: 'k-1' });
  assert.equal(saved.status, 400);
  assert.equal(saved.body.error.code, 'invalid_document');
  assert.equal((await get(handle)).body.revision, 0);
});

test('records without media metadata keep the previous moment shape', async () => {
  const { handle } = buildHandle();
  await put(handle, { state: sampleState(), expectedRevision: 0, clientKey: 'k-1' });
  const read = await get(handle);
  for (const moment of read.body.state.trees[0].moments)
    assert.equal(Object.prototype.hasOwnProperty.call(moment, 'mediaMetadata'), false);
});

test('first save starts at revision 0 and each accepted save advances one', async () => {
  const { handle } = buildHandle();
  const state = sampleState();
  assert.equal((await put(handle, { state, expectedRevision: 0, clientKey: 'k-1' })).body.revision, 1);
  const next = { version: 1, trees: [addMoment(state.trees[0], { ...base, title: '다음이 생각남' }, state.trees[0].moments[0].id, CLOCK)] };
  assert.equal((await put(handle, { state: next, expectedRevision: 1, clientKey: 'k-2' })).body.revision, 2);
  assert.equal((await get(handle)).body.revision, 2);
});

test('users cannot reach each other workspace', async () => {
  const repo = createMemoryWorkspaceRepo();
  const alice = buildHandle({ repo, principal: { productId: PRODUCT, subjectId: 'usr_a' } }).handle;
  const bob = buildHandle({ repo, principal: { productId: PRODUCT, subjectId: 'usr_b' } }).handle;
  await put(alice, { state: sampleState(), expectedRevision: 0, clientKey: 'k-1' });
  const read = await get(bob);
  assert.equal(read.status, 200);
  assert.deepEqual(read.body, { revision: 0, savedAt: null, state: { version: 1, trees: [], prefs: { theme: 'night', titleDisplay: 'both', displayName: '', accentColor: '', dateStyle: 'dot', startPlace: 'resume', shareView: 'book', shareDiscover: false, treeChipOrder: [], bookDisplay: 'book', shelfView: 'carousel', shelfOpenMode: 'preview', homeMoment: { mode: 'last', treeId: '', momentId: '' } } }, subject: 'usr_b', themeMissing: true });

});

test('productId and uid inside the body are never identity', async () => {
  const repo = createMemoryWorkspaceRepo();
  const alice = buildHandle({ repo, principal: { productId: PRODUCT, subjectId: 'usr_a' } }).handle;
  const forged = { ...sampleState(), trees: sampleState().trees };
  const result = await put(alice, { state: forged, expectedRevision: 0, clientKey: 'k-1', uid: 'usr_b', productId: 'other' });
  assert.equal(result.status, 200);
  const asBob = buildHandle({ repo, principal: { productId: PRODUCT, subjectId: 'usr_b' } }).handle;
  assert.equal((await get(asBob)).body.revision, 0);
});

test('a session from another product is refused', async () => {
  const { handle } = buildHandle({ principal: { productId: 'b62', subjectId: 'usr_a' } });
  const result = await get(handle);
  assert.equal(result.status, 403);
  assert.equal(result.body.error.code, 'product_mismatch');
});

test('missing login and unconfigured login are both refused without a bypass', async () => {
  assert.equal((await get(buildHandle({ mode: 'none' }).handle)).body.error.code, 'unauthenticated');
  const unconfigured = await get(buildHandle({ mode: 'unconfigured' }).handle);
  assert.equal(unconfigured.status, 503);
  assert.equal(unconfigured.body.error.code, 'auth_unavailable');
});

test('an adapter crash surfaces no internal detail', async () => {
  const result = await get(buildHandle({ mode: 'boom' }).handle);
  assert.equal(result.status, 503);
  assert.deepEqual(result.body, { error: { code: 'auth_unavailable', message: '로그인 연결에 문제를 만났어요.' } });
});

test('same key and same request replays the first result', async () => {
  const { handle } = buildHandle();
  const payload = { state: sampleState(), expectedRevision: 0, clientKey: 'k-1' };
  const first = await put(handle, payload);
  const replay = await put(handle, payload);
  assert.deepEqual(replay.body, first.body);
  assert.equal((await get(handle)).body.revision, 1);
});

test('same key with a different request is refused', async () => {
  const { handle } = buildHandle();
  await put(handle, { state: sampleState(), expectedRevision: 0, clientKey: 'k-1' });
  const other = { version: 1, trees: [createTree({ ...base, title: '다른 첫 순간' }, CLOCK)] };
  const result = await put(handle, { state: other, expectedRevision: 0, clientKey: 'k-1' });
  assert.equal(result.status, 409);
  assert.equal(result.body.error.code, 'client_key_conflict');
});

test('the loser of a revision race is told the current revision', async () => {
  const { handle } = buildHandle();
  const state = sampleState();
  await put(handle, { state, expectedRevision: 0, clientKey: 'k-1' });
  const grown = { version: 1, trees: [addMoment(state.trees[0], { ...base, title: '뒤늦게 생각남' }, state.trees[0].moments[0].id, CLOCK)] };
  const clash = await Promise.all([
    put(handle, { state: grown, expectedRevision: 1, clientKey: 'k-2' }),
    put(handle, { state: grown, expectedRevision: 1, clientKey: 'k-3' })
  ]);
  const codes = clash.map(r => r.body.error?.code).filter(Boolean);
  assert.deepEqual(clash.filter(r => r.status === 200).length, 1);
  assert.deepEqual(codes, ['revision_conflict']);
  assert.deepEqual(clash.find(r => r.status === 409).body.error, {
    code: 'revision_conflict',
    message: '다른 곳에서 먼저 저장했어요. 최신 기록을 불러온 뒤 다시 시도해 주세요.',
    currentRevision: 2
  });
});

test('a rejected document leaves the stored document untouched', async () => {
  const { handle } = buildHandle();
  const state = sampleState();
  await put(handle, { state, expectedRevision: 0, clientKey: 'k-1' });
  const before = await get(handle);

  const broken = structuredClone(state);
  broken.trees[0].moments[1].links = ['없는-순간-id'];
  const orphan = await put(handle, { state: broken, expectedRevision: 1, clientKey: 'k-2' });
  assert.equal(orphan.status, 400);
  assert.equal(orphan.body.error.code, 'invalid_document');

  const twoRoots = structuredClone(state);
  twoRoots.trees[0].moments[1].parentId = null;
  assert.equal((await put(handle, { state: twoRoots, expectedRevision: 1, clientKey: 'k-3' })).body.error.code, 'invalid_document');

  const cycle = structuredClone(state);
  cycle.trees[0].moments[0].parentId = cycle.trees[0].moments[2].id;
  assert.equal((await put(handle, { state: cycle, expectedRevision: 1, clientKey: 'k-4' })).body.error.code, 'invalid_document');

  assert.equal((await put(handle, { state: { version: 2, trees: [] }, expectedRevision: 1, clientKey: 'k-5' })).body.error.code, 'invalid_document');
  assert.equal((await put(handle, { state, expectedRevision: 1, clientKey: 'no key!' })).body.error.code, 'invalid_client_key');
  assert.equal((await put(handle, { state, expectedRevision: -1, clientKey: 'k-6' })).body.error.code, 'invalid_revision');
  assert.deepEqual(await get(handle), before);
});

test('oversized and malformed requests are refused', async () => {
  // #1870: 작업공간 경로는 기본으로 더 큰 한도를 쓴다. 이 시험은 '낮춘 한도가 모든 경로에 걸린다'를
  // 보는 것이므로 작업공간 한도도 같은 값으로 함께 낮춘다.
  const { handle } = buildHandle({ maxBodyBytes: 256, workspaceMaxBodyBytes: 256 });
  const big = await put(handle, { state: sampleState(), expectedRevision: 0, clientKey: 'k-1' });
  assert.equal(big.status, 413);
  assert.equal(big.body.error.code, 'payload_too_large');

  const plain = buildHandle();
  assert.equal((await plain.handle({ method: 'PUT', path: '/api/workspace', headers: { 'content-type': 'text/plain' }, body: 'x' })).status, 415);
  assert.equal((await plain.handle({ method: 'PUT', path: '/api/workspace', headers: { 'content-type': 'application/json' }, body: '{oops' })).body.error.code, 'invalid_json');
  assert.equal((await get(plain.handle, { path: '/api/unknown' })).body.error.code, 'not_found');
  assert.equal((await plain.handle({ method: 'DELETE', path: '/api/workspace', headers: {} })).body.error.code, 'method_not_allowed');
});

test('GET and PUT work over a real socket', async () => {
  const { handle } = buildHandle();
  const server = createServer(createNodeHandler(handle));
  await listenOnSafePort(server, '127.0.0.1');
  try {
    // 다음 시험이 같은 포트를 다시 열 때 이전 HTTP 연결을 재사용하지 않도록 한다.
    const origin = `http://127.0.0.1:${server.address().port}`;
    const empty = await fetch(`${origin}/api/workspace`, { headers: { connection: 'close' } });
    assert.equal(empty.status, 200);
    assert.equal((await empty.json()).revision, 0);
    const saved = await fetch(`${origin}/api/workspace`, {
      method: 'PUT', headers: { 'content-type': 'application/json', connection: 'close' }, body: JSON.stringify({ state: sampleState(), expectedRevision: 0, clientKey: 'k-1', expectedSubject: 'usr_a' })
    });
    assert.equal(saved.status, 200);
    assert.equal((await saved.json()).revision, 1);
    assert.equal((await (await fetch(`${origin}/api/workspace`, { headers: { connection: 'close' } })).json()).revision, 1);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('형식이 잘못된 문서의 내부 오류 문장은 응답에 싣지 않는다', async () => {
  const { handle } = buildHandle();
  const brokenUrl = structuredClone(sampleState());
  brokenUrl.trees[0].moments[0].url = {};
  const result = await put(handle, { state: brokenUrl, expectedRevision: 0, clientKey: 'k-1' });
  assert.equal(result.status, 400);
  assert.equal(result.body.error.code, 'invalid_document');
  assert.equal(result.body.error.message, '기록 형식을 확인해 주세요.');
  assert.doesNotMatch(JSON.stringify(result.body), /is not a function|undefined is not|Cannot read/);

  const deep = { version: 1, trees: [{ id: 't', subject: '윤슬', title: '긴 제목'.repeat(1), createdAt: CLOCK, updatedAt: CLOCK, moments: [{ id: 'a', title: 'a'.repeat(10_000), note: 'n', emotion: '설렘', date: '2026-10-27', url: '', parentId: null, links: [], createdAt: CLOCK }] }] };
  assert.equal((await put(handle, { state: deep, expectedRevision: 0, clientKey: 'k-2' })).body.error.message, '순간 제목을(를) 1~80자로 적어 주세요.');
});

test('격리 테스트 DB 가드는 loopback과 테스트 DB 이름을 모두 요구한다', () => {
  assert.equal(assertIsolatedTestDatabase('postgres://postgres:ci@127.0.0.1:5432/lovetree_test_ci').hostname, '127.0.0.1');
  assert.throws(() => assertIsolatedTestDatabase('postgres://postgres:ci@127.0.0.1:5432/prod_chat'), /lovetree_test_ 접두사/);
  assert.throws(() => assertIsolatedTestDatabase('postgres://pooler.neon.example:5432/lovetree_test_ci'), /loopback/);
  assert.throws(() => assertIsolatedTestDatabase('mysql://127.0.0.1:3306/lovetree_test_ci'), /postgres/);
  assert.throws(() => assertIsolatedTestDatabase(''), /다른 연결 문자열로 대체하지/);
  assert.throws(() => assertIsolatedTestDatabase(undefined), /다른 연결 문자열로 대체하지/);
});

test('큰 본문은 413으로 응답하고 끊긴 요청은 서버를 쓰러뜨리지 않는다', async () => {
  const { handle } = buildHandle({ maxBodyBytes: 64, workspaceMaxBodyBytes: 64 });
  const server = createServer(createNodeHandler(handle, { maxBodyBytes: 64, workspaceMaxBodyBytes: 64 }));
  await listenOnSafePort(server, '127.0.0.1');
  const port = server.address().port;
  try {
    const padded = { ...sampleState(), note: '길게'.repeat(200) };
    const big = await fetch(`http://127.0.0.1:${port}/api/workspace`, {
      method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(padded)
    });
    assert.equal(big.status, 413);
    assert.equal((await big.json()).error.code, 'payload_too_large');

    await new Promise((resolve, reject) => {
      const socket = net.connect(port, '127.0.0.1');
      socket.on('error', reject);
      socket.write(`PUT /api/workspace HTTP/1.1\r\nhost: 127.0.0.1\r\ncontent-type: application/json\r\ncontent-length: 4000\r\n\r\n{"state":`);
      setTimeout(() => { socket.destroy(); resolve(); }, 60);
    });

    const after = await fetch(`http://127.0.0.1:${port}/api/workspace`);
    assert.equal(after.status, 200);
    assert.equal((await after.json()).revision, 0);
    assert.deepEqual(unhandled, []);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

// #1870: 허용 범위 최대 계정 — 트리 50 × 순간 300, 순간마다 연결 20, 모든 글자 칸을 상한까지.
function worstCaseState1870() {
  const ko = n => '가'.repeat(n);
  const id = n => `m${String(n).padStart(8, '0')}-aaaa-bbbb-cccc-dddddddddddd`;
  const day = i => new Date(Date.UTC(2026, 0, 1) + (i % 364) * 864e5).toISOString().slice(0, 10);
  const trees = [];
  let counter = 0;
  for (let t = 0; t < 50; t += 1) {
    const ids = Array.from({ length: 300 }, () => id(counter++));
    const moments = ids.map((momentId, i) => ({
      id: momentId, parentId: i === 0 ? null : ids[i - 1], relation: i === 0 ? '' : ko(100), title: ko(80), note: ko(500), emotion: ko(12),
      date: day(i), url: '', createdAt: `${day(i)}T00:00:00.000Z`,
      keywords: Array.from({ length: 20 }, (_, k) => ko(22) + String(k).padStart(2, '0')),
      links: Array.from({ length: 20 }, (_, k) => ids[(i + 1 + k) % 300])
    }));
    trees.push({ id: `tree-${t}`, subject: ko(60), title: ko(80), createdAt: CLOCK, updatedAt: CLOCK, moments,
      paths: Array.from({ length: 5 }, (_, p) => ({ id: `p${p}`, title: ko(100), reflection: ko(500), momentIds: ids.slice(), createdAt: CLOCK, updatedAt: CLOCK })) });
  }
  return validateState({ version: 1, trees });
}

test('#1870 허용 범위 최대 계정(50×300)의 PUT·PATCH·GET은 실제 소켓에서 200이다', async () => {
  const state = worstCaseState1870();
  const json = JSON.stringify(state);
  const bytes = Buffer.byteLength(json);
  assert.equal(state.trees.length, 50);
  assert.ok(state.trees.every(tree => tree.moments.length === 300 && tree.moments.every(m => m.links.length === 20 && m.keywords.length === 20)));
  assert.ok(bytes > 4 * 1024 * 1024, `옛 4MiB 한도를 넘는 계정이다: ${bytes}`);
  assert.ok(bytes * 2 <= WORKSPACE_MAX_BODY_BYTES, `작업공간 한도는 최대 계정의 2배 이상이다: ${bytes}`);
  const { handle } = buildHandle({ principal: { productId: PRODUCT, subjectId: 'usr_max' } });
  const server = createServer(createNodeHandler(handle));
  await listenOnSafePort(server, '127.0.0.1');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const send = (method, body) => fetch(`${origin}/api/workspace`, { method, headers: { 'content-type': 'application/json', connection: 'close' }, body });
  try {
    const saved = await send('PUT', `{"expectedSubject":"usr_max","expectedRevision":0,"clientKey":"max-put","state":${json}}`);
    assert.equal(saved.status, 200, await saved.clone().text().then(text => text.slice(0, 200)));
    assert.equal((await saved.json()).revision, 1);
    const changed = { ...state.trees[0], title: '바꾼 제목' };
    const patched = await send('PATCH', JSON.stringify({ expectedSubject: 'usr_max', expectedRevision: 1, clientKey: 'max-patch', trees: { upsert: [changed], remove: [] } }));
    assert.equal(patched.status, 200);
    assert.equal((await patched.json()).revision, 2);
    const read = await fetch(`${origin}/api/workspace`, { headers: { connection: 'close' } });
    assert.equal(read.status, 200);
    const body = await read.json();
    assert.equal(body.revision, 2);
    assert.equal(body.state.trees.length, 50);
    assert.equal(body.state.trees[0].title, '바꾼 제목');
    assert.equal(body.state.trees.reduce((sum, tree) => sum + tree.moments.length, 0), 15_000);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('#1870 작업공간 한도를 넘으면 413과 무엇이 실패했고 무엇을 해야 하는지 알린다', async () => {
  const { handle } = buildHandle({ workspaceMaxBodyBytes: 1024 });
  const server = createServer(createNodeHandler(handle, { workspaceMaxBodyBytes: 1024 }));
  await listenOnSafePort(server, '127.0.0.1');
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    const over = await fetch(`${origin}/api/workspace`, { method: 'PUT', headers: { 'content-type': 'application/json', connection: 'close' },
      body: JSON.stringify({ state: sampleState(), expectedRevision: 0, clientKey: 'k-over', expectedSubject: 'usr_a', pad: 'x'.repeat(2048) }) });
    assert.equal(over.status, 413);
    const { error } = await over.json();
    assert.equal(error.code, 'payload_too_large');
    assert.match(error.message, /너무 커요/);
    assert.match(error.message, /저장하지 못했어요/);
    assert.match(error.message, /백업/);
    const direct = await put(handle, { state: sampleState(), expectedRevision: 0, clientKey: 'k-over-2', pad: 'x'.repeat(2048) });
    assert.equal(direct.status, 413);
    assert.equal(direct.body.error.message, error.message, '두 경로의 안내가 같다');
    assert.equal((await fetch(`${origin}/api/workspace`, { headers: { connection: 'close' } })).status, 200, '거절 뒤에도 읽기는 그대로');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

// #986: 규칙이 바뀐 예전 문서처럼 저장소에 어긋난 트리가 남아 있어도 읽기·저장이 막히지 않는다.
// 어긋난 트리는 시작 순간이 둘(parentId === null 2개)이라 화면에서도 고칠 수 없다.

test('일반 API 본문 크기 제한과 다음 요청 처리', async () => {
  const {handle:workspace}=buildHandle({maxBodyBytes:16*1024,workspaceMaxBodyBytes:16*1024});
  const touched=[];
  const dispatcher=async request=>{
    if(request.path==='/api/workspace')return workspace(request);
    touched.push(request.path);
    JSON.parse(request.body);
    return {status:request.path==='/api/shares/preview'?200:201,body:{ok:true}};
  };
  const server=createServer(createNodeHandler(dispatcher,{maxBodyBytes:16*1024,workspaceMaxBodyBytes:16*1024}));
  await listenOnSafePort(server,'127.0.0.1');
  const baseUrl='http://127.0.0.1:'+server.address().port;
  const routes=[
    ['POST','/api/feedback',JSON.stringify({note:'ok'}),201],
    ['POST','/api/community/shares/'+'s'.repeat(24)+'/comments',JSON.stringify({body:'ok'}),201],
    ['POST','/api/shares/preview',JSON.stringify({treeId:'t'}),200],
    ['PUT','/api/workspace',JSON.stringify({state:sampleState(),expectedRevision:0,clientKey:'s3-size-valid-1',expectedSubject:'usr_a'}),200]
  ];
  try{
    for(const [method,path,valid,success] of routes){
      const before=touched.length;
      const tooLarge=await fetch(baseUrl+path,{
        method,headers:{'content-type':'application/json'},body:valid+' '.repeat(32*1024)
      });
      assert.equal(tooLarge.status,413,method+' '+path);
      assert.equal((await tooLarge.json()).error.code,'payload_too_large');
      assert.equal(touched.length,before,path+' 라우팅 전 차단');
      const normal=await fetch(baseUrl+path,{
        method,headers:{'content-type':'application/json'},body:valid
      });
      assert.equal(normal.status,success,method+' '+path+' 다음 요청');
    }
    assert.equal((await (await fetch(baseUrl+'/api/workspace')).json()).revision,1);
    assert.deepEqual(unhandled,[]);
  }finally{
    await new Promise(resolve=>server.close(resolve));
  }
});

test('본문 수신 제한시간 이후 종료 응답과 다음 요청 처리', async () => {
  const {handle}=buildHandle();
  const server=createServer(createNodeHandler(handle,{bodyReadTimeoutMs:80}));
  await listenOnSafePort(server,'127.0.0.1');
  const port=server.address().port;
  try{
    const response=await new Promise((resolve,reject)=>{
      const socket=net.connect(port,'127.0.0.1'),parts=[];
      socket.on('error',reject);
      socket.on('data',data=>parts.push(data));
      socket.on('close',()=>resolve(Buffer.concat(parts).toString('utf8')));
      socket.on('connect',()=>{
        socket.write('PUT /api/workspace HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: 100\r\nConnection: close\r\n\r\n{');
      });
    });
    assert.match(response,/HTTP\/1\.1 408/);
    assert.match(response,/request_timeout/);
    const valid=await fetch('http://127.0.0.1:'+port+'/api/workspace');
    assert.equal(valid.status,200);
    assert.deepEqual(unhandled,[]);
  }finally{
    await new Promise(resolve=>server.close(resolve));
  }
});

function deviantTree() {
  const tree = createTree({ ...base, title: '어긋난 옛 트리' }, CLOCK);
  const grown = addMoment(tree, { ...base, title: '둘째 줄기', relation: '직접 만나고 싶어서' }, tree.moments[0].id, CLOCK);
  return { ...grown, moments: grown.moments.map(m => m.id === grown.moments[1].id ? { ...m, parentId: null } : m) };
}

const seedDoc = (repo, subjectId, doc) => repo.commit({ productId: PRODUCT, subjectId, doc, expectedRevision: 0, clientKey: `seed-${subjectId}`, requestHash: 'seed' });

test('a stored deviant tree is quarantined on read and kept in storage through a save', async () => {
  const { handle, repo } = buildHandle();
  const state = sampleState();
  const deviant = deviantTree();
  await seedDoc(repo, 'usr_a', { version: 1, trees: [...state.trees, deviant] });

  const first = await get(handle);
  assert.equal(first.status, 200);
  assert.deepEqual(first.body.state.trees.map(tree => tree.title), ['윤슬'], '정본(#1924 2번, 화면 규칙)은 접미사를 붙이지 않는다');
  assert.equal(first.body.quarantined, 1, '빠진 트리는 개수만 알린다');
  assert.equal(JSON.stringify(first.body).includes('둘째 줄기'), false, '격리 원본 내용은 응답에 없다');

  // #986 방식(원본을 본문에 다시 붙이기)과 달리, 깨끗한 본문만 보내도 저장은 400이 아니라 200이다.
  const grown = addMoment(state.trees[0], { ...base, title: '다시 저장한 순간', relation: '직접 만나고 싶어서' }, state.trees[0].moments[0].id, CLOCK);
  assert.equal((await put(handle, { state: { version: 1, trees: [grown] }, expectedRevision: 1, clientKey: 'k-986' })).status, 200);

  // 저장소 문서에는 어긋난 트리 원본이 손대지 않은 채 남아 있다.
  const stored = (await repo.load({ productId: PRODUCT, subjectId: 'usr_a' })).doc;
  assert.deepEqual(stored.trees.find(tree => tree.id === deviant.id), deviant);

  const again = await get(handle);
  assert.equal(again.status, 200);
  assert.equal(again.body.quarantined, 1);
  assert.deepEqual(again.body.state.trees.map(tree => tree.title), ['윤슬']);
  assert.equal(again.body.state.trees[0].moments.some(m => m.title === '다시 저장한 순간'), true);
});

test('a new tree with the id of a quarantined tree replaces the kept original', async () => {
  const { handle, repo } = buildHandle({ principal: { productId: PRODUCT, subjectId: 'usr_b' } });
  const deviant = deviantTree();
  await seedDoc(repo, 'usr_b', { version: 1, trees: [deviant] });
  const replacement = { ...createTree({ ...base, title: '새로 만든 트리' }, CLOCK), id: deviant.id };
  const saved = await put(handle, { state: { version: 1, trees: [replacement] }, expectedRevision: 1, clientKey: 'k-986b' });
  assert.equal(saved.status, 200);
  const stored = (await repo.load({ productId: PRODUCT, subjectId: 'usr_b' })).doc;
  assert.deepEqual(stored.trees, [validateState({ version: 1, trees: [replacement] }).trees[0]], '새 트리가 이기고 원본은 비운다');
  assert.equal((await get(handle)).body.quarantined, undefined);
});

// #1073 B-22: % 묶음이 깨진 트리 경로는 서버 오류(500)가 아니라 404로 답한다.
test('a malformed percent-encoded tree path answers 404, not 500', async () => {
  const { handle } = buildHandle();
  const bad = await handle({ method: 'DELETE', path: '/api/workspace/trees/%E0%A4%A', headers: {} });
  assert.equal(bad.status, 404);
  assert.equal(bad.body.error.code, 'not_found');
});

test('a stored tree with broken timestamps and names is repaired on read, not quarantined', async () => {
  const { handle, repo } = buildHandle({ principal: { productId: PRODUCT, subjectId: 'usr_d' } });
  const tree = createTree({ ...base, title: '고쳐 읽는 트리' }, CLOCK);
  await seedDoc(repo, 'usr_d', { version: 1, trees: [{ ...tree, updatedAt: '지난주', subject: '' }] });
  const got = await get(handle);
  assert.equal(got.status, 200);
  assert.equal(got.body.quarantined, undefined, '고쳐 읽은 트리는 빠진 트리가 아니다');
  assert.equal(got.body.state.trees[0].updatedAt, tree.createdAt);
  assert.equal(got.body.state.trees[0].subject, '윤슬', '빈 대상 이름은 제목으로 채운다');
});

test('#1434 stored empty trees and broken parent references are repaired on read without rewriting storage', () => {
  const root = createTree({ ...base, title: '정상 트리' }, CLOCK);
  const grown = addMoment(root, { ...base, title: '끊어진 순간', relation: '남은 이유' }, root.moments[0].id, CLOCK);
  const broken = structuredClone(grown);
  broken.id = 't-broken';
  broken.moments[1].parentId = 'missing-parent';
  broken.moments.push({ ...broken.moments[1], id: 'valid-child', parentId: broken.moments[0].id, relation: '남길 이유' });
  const empty = { ...structuredClone(root), id: 't-empty', title: '빈 트리', moments: [] };
  const malformed = { ...structuredClone(root), id: 't-malformed', moments: [structuredClone(root.moments[0]), { ...structuredClone(root.moments[0]), id: 'bad-parent', parentId: 42 }] };
  const doc = { version: 1, prefs: {}, trees: [empty, broken, malformed, root] };
  const original = structuredClone(doc);
  const read = readStoredDocument(doc, CLOCK);
  assert.deepEqual(read.quarantined.map(tree => tree.id), ['t-malformed'], '형식이 잘못된 parentId만 격리한다');
  assert.deepEqual(read.state.trees.map(tree => tree.id), ['t-empty', 't-broken', root.id]);
  assert.deepEqual(read.state.trees[0].moments, []);
  assert.equal(read.state.trees[1].moments[1].parentId, root.moments[0].id);
  assert.equal(read.state.trees[1].moments[1].relation, '');
  assert.equal(read.state.trees[1].moments.find(moment => moment.id === 'valid-child').parentId, root.moments[0].id, '정상 부모 참조는 그대로 읽는다');
  assert.equal(read.state.trees[1].moments.find(moment => moment.id === 'valid-child').relation, '남길 이유');
  assert.equal(read.state.trees[2].moments[0].parentId, null, '정상 부모는 추측해 바꾸지 않는다');
  assert.deepEqual(doc, original, '저장 문서 원본은 읽기 보정으로 바뀌지 않는다');
});

test('onCommit receives the validated state only — quarantined originals stay out', async () => {
  const seen = [];
  const repo = createMemoryWorkspaceRepo();
  const service = createWorkspaceService({ repo, productId: PRODUCT, onCommit: ({ doc }) => seen.push(doc) });
  const deviant = deviantTree();
  await seedDoc(repo, 'usr_e', { version: 1, trees: [deviant] });

  const tree = createTree({ ...base, title: '새 트리' }, CLOCK);
  await service.write({ productId: PRODUCT, subjectId: 'usr_e' }, { state: { version: 1, trees: [tree] }, expectedRevision: 1, clientKey: 'k-986c' });
  assert.deepEqual(seen, [validateState({ version: 1, trees: [tree] })], '저장 뒤 onCommit에는 격리 원본이 없다');

  const stored = (await repo.load({ productId: PRODUCT, subjectId: 'usr_e' })).doc;
  assert.ok(stored.trees.some(t => t.id === deviant.id), '저장소에는 격리 원본이 그대로 남는다');
});

// #1038: readStoredDocument(트리별 검증·격리)를 거쳐도 저장된 세로 판정값은 그대로 읽힌다.
test('stored vertical media values survive the readStoredDocument isolation path', async () => {
  const { handle, repo } = buildHandle();
  const tree = createTree({ ...base, title: '세로 트리' }, CLOCK);
  const grown = addMoment(tree, {
    ...base, title: '쇼츠',
    url: 'https://www.youtube.com/watch?v=abc123DEF45',
    mediaMetadata: { title: '쇼츠', vertical: true, width: 1080, height: 1920 }
  }, tree.moments[0].id, CLOCK);
  await seedDoc(repo, 'usr_a', { version: 1, trees: [grown] });
  const got = await get(handle);
  assert.equal(got.status, 200);
  assert.equal(got.body.quarantined, undefined, '새 선택 필드 때문에 트리가 격리되지 않는다');
  const meta = got.body.state.trees[0].moments.find(m => m.url.includes('youtube')).mediaMetadata;
  assert.deepEqual(meta, { title: '쇼츠', channel: '', source: 'www.youtube.com', vertical: true, width: 1080, height: 1920 });
  // 다시 저장해도 값이 남는다(왕복 유지).
  const again = await put(handle, { state: got.body.state, expectedRevision: 1, clientKey: 'k-1038' });
  assert.equal(again.status, 200);
  const reread = await get(handle);
  assert.equal(reread.body.state.trees[0].moments.find(m => m.url.includes('youtube')).mediaMetadata.vertical, true);
});

test('#1062: 저장소 오류의 500 기록에는 원인만 남고 요청 값은 섞이지 않는다', async () => {
  const requestBody = '815d2018a65b9e6bdf6fa41e38e51b5c9c0b13a4';
  const email = 'member@example.com';
  const cookie = 'session=abcdef1234567890';
  const dbUrl = 'postgres://app:pw@db.internal:5432/lovetree';
  const boom = new Error(`보관 연결 실패 ${email} ${dbUrl} ${cookie}`);
  boom.name = 'StoreFailure';
  boom.code = 'STORE_DOWN';
  const repo = { ...createMemoryWorkspaceRepo(), async load() { throw boom; } };
  const { handle } = buildHandle({ repo });
  const lines = [], original = console.error;
  console.error = (...args) => lines.push(args.map(String).join(' '));
  let response;
  try { response = await get(handle, { headers: { cookie }, body: requestBody }); }
  finally { console.error = original; }
  assert.equal(response.status, 500);
  assert.equal(lines.length, 1, '기록은 한 줄');
  assert.match(lines[0], /StoreFailure/, '오류 이름');
  assert.match(lines[0], /STORE_DOWN/, '오류 코드');
  assert.match(lines[0], /보관 연결 실패/, '메시지는 남는다');
  for (const secret of [requestBody, email, cookie, dbUrl]) {
    assert.equal(lines[0].includes(secret), false, '기록에 요청 본문·식별자·비밀값이 없다');
  }
});

test('#1434 다른 트리를 저장해도 읽기용 부모 보정은 원본에 반영되지 않는다', async () => {
  const repo = createMemoryWorkspaceRepo();
  const service = createWorkspaceService({ repo, productId: PRODUCT });
  const principal = { productId: PRODUCT, subjectId: 'usr_repair' };
  const root = createTree({ ...base, title: '원본' }, CLOCK);
  const broken = addMoment(root, { ...base, title: '연결', relation: '기존 연결 이유' }, root.moments[0].id, CLOCK);
  broken.moments[1].parentId = 'missing-parent';
  const other = createTree({ ...base, title: '다른 트리' }, CLOCK);
  const original = structuredClone(broken);
  await seedDoc(repo, principal.subjectId, { version: 1, trees: [broken, other] });
  const read = await service.read(principal);
  assert.equal(read.state.trees[0].moments[1].parentId, root.moments[0].id);
  read.state.trees[1].title = '수정한 트리';
  await service.write(principal, { state: read.state, expectedRevision: 1, clientKey: 'preserve-original' });
  const stored = await repo.load(principal);
  assert.deepEqual(stored.doc.trees[0], original);
  assert.equal(stored.doc.trees[1].title, '수정한 트리');
});


test('#1649 보강 1: 위험한 설정 키는 HTTP PUT 저장·GET에서 제외하고 객체 원형을 오염시키지 않는다', async () => {
  const {handle,repo}=buildHandle();
  const evil=JSON.parse('{"__proto__":{"polluted":"owned"},"constructor":{"prototype":{"polluted":"owned"}},"prototype":{"polluted":"owned"},"safeFuture":{"inner":{"__proto__":{"polluted":"owned"},"good":1}}}');
  const state={version:1,trees:[],prefs:evil};
  const response=await put(handle,{state,expectedRevision:0,clientKey:'unsafe-prefs'});
  assert.equal(response.status,200);
  const returned=(await get(handle)).body.state.prefs;
  const stored=(await repo.load({productId:PRODUCT,subjectId:'usr_a'})).doc.prefs;
  for(const key of ['__proto__','constructor','prototype']){
    assert.equal(Object.hasOwn(returned,key),false,key+': 응답에 남지 않음');
    assert.equal(Object.hasOwn(stored,key),false,key+': 저장소에 남지 않음');
  }
  assert.equal(returned.safeFuture.inner.good,1,'정상 설정은 유지');
  assert.equal(Object.hasOwn(returned.safeFuture.inner,'__proto__'),false,'중첩 객체도 위험 키 없음');
  assert.equal(({}).polluted,undefined,'Object.prototype 무오염');
});

test('#1649 보강 2: 모르는 설정 묶음의 실제 JSON UTF-8 크기는 서버 PUT에서도 16KiB 이하이다', async () => {
  const {handle,repo}=buildHandle();
  const payload=Object.fromEntries(Array.from({length:32},(_,i)=>['k'+String(i).padStart(2,'0'),'a'.repeat(505)]));
  assert.equal(new TextEncoder().encode(JSON.stringify(payload)).byteLength,16449,'실패 재현의 실제 바이트 수');
  const response=await put(handle,{state:{version:1,trees:[],prefs:payload},expectedRevision:0,clientKey:'overflow-prefs'});
  assert.equal(response.status,200);
  const saved=(await repo.load({productId:PRODUCT,subjectId:'usr_a'})).doc.prefs;
  const unknown=Object.fromEntries(Object.entries(saved).filter(([key])=>/^k\d\d$/.test(key)));
  const bytes=new TextEncoder().encode(JSON.stringify(unknown)).byteLength;
  assert.ok(bytes<=16384,'서버가 보존한 설정 묶음의 실제 직렬화 크기 '+bytes+'바이트');
  assert.ok(Object.keys(unknown).length<32,'마지막 초과 항목을 결정적 순서로 제외');
  assert.ok(Object.hasOwn(unknown,'k00'),'앞 설정은 유지');
  assert.equal(Object.hasOwn(unknown,'k31'),false,'마지막 초과 설정은 제외');
});

test('#1649 보강 4: 배포 전 서버가 지운 설정을 포함한 옛 PUT는 같은 요청 키로 재전송한다', async () => {
  const {handle,repo}=buildHandle();
  const validated=validateState({version:1,trees:[],prefs:{}});
  const payload={state:{...validated,prefs:{...validated.prefs,futureUnknownOptionX:'keep-after-upgrade'}},
    expectedRevision:0,clientKey:'old-known-hash'};
  const oldHash=requestHashOf(validated,0);
  const previous=await repo.commit({productId:PRODUCT,subjectId:'usr_a',doc:validated,
    expectedRevision:0,clientKey:payload.clientKey,requestHash:oldHash});
  assert.equal(previous.status,'saved');
  const retry=await put(handle,payload);
  assert.equal(retry.status,200,'오래된 원본 PUT는 동일한 요청으로 인정');
  assert.equal(retry.body.revision,previous.revision,'재전송으로 개정 증가 없음');
  const changedKnown={...payload,state:{...payload.state,prefs:{...payload.state.prefs,theme:'garden'}}};
  const conflict=await put(handle,changedKnown);
  assert.equal(conflict.status,409,'진짜 다른 기존 설정은 같은 키로 덮어쓰지 못함');
  assert.equal(conflict.body.error.code,'client_key_conflict');
  const modern={state:{...validated,prefs:{...validated.prefs,futureUnknownOptionX:'new-one'}},
    expectedRevision:1,clientKey:'modern-unknown-key'};
  const modernSaved=await put(handle,modern);
  assert.equal(modernSaved.status,200);
  const tampered=await put(handle,{...modern,state:{...modern.state,prefs:{...modern.state.prefs,futureUnknownOptionX:'different'}}});
  assert.equal(tampered.status,409,'새 기록의 모르는 설정 값 변경은 기존 키를 재사용하지 못함');
});


test('#1649 보강 4b: shelfOpenMode 추가 전 요청도 동일 키로 재전송되며 변경 요청은 충돌한다', async () => {
  const {handle,repo}=buildHandle();
  const state=validateState({version:1,trees:[],prefs:{}});
  const olderPrefs={...state.prefs};
  delete olderPrefs.shelfOpenMode;
  const oldState={...state,prefs:olderPrefs};
  const clientKey='legacy-before-shelf';
  const previous=await repo.commit({productId:PRODUCT,subjectId:'usr_a',doc:oldState,
    expectedRevision:0,clientKey,requestHash:requestHashOf(oldState,0)});
  assert.equal(previous.status,'saved');
  const retry=await put(handle,{state:oldState,expectedRevision:0,clientKey});
  assert.equal(retry.status,200,'추가 설정을 몰랐던 옛 서버의 요청도 재전송 성공');
  assert.equal(retry.body.revision,previous.revision);
  const changed=await put(handle,{state:{...oldState,prefs:{...oldState.prefs,shelfOpenMode:'direct'}},
    expectedRevision:0,clientKey});
  assert.equal(changed.status,409,'실제로 달라진 새 설정 값은 같은 키로 재전송 거부');
  assert.equal(changed.body.error.code,'client_key_conflict');
});


// #2001: 화면이 기기 저장본을 그리기 전에 "지금 세션이 어느 계정인지"만 묻는 가벼운 읽기.
test('#2001 GET /api/subject 는 계정 식별자 하나만 답하고, 작업공간·DB 를 읽지 않는다', async () => {
  const repo = createMemoryWorkspaceRepo();
  const calls = [];
  for (const name of Object.keys(repo)) if (typeof repo[name] === 'function') { const original = repo[name].bind(repo); repo[name] = (...args) => { calls.push(name); return original(...args); }; }
  const { handle } = buildHandle({ repo, principal: { productId: PRODUCT, subjectId: 'usr_a', email: 'a@example.test' } });
  const answer = await handle({ method: 'GET', path: '/api/subject', headers: {} });
  assert.equal(answer.status, 200);
  assert.deepEqual(answer.body, { subject: 'usr_a' }, '식별자 하나뿐이고 이름·이메일·기록이 없다');
  assert.equal(answer.headers['cache-control'], 'private, no-store');
  assert.deepEqual(calls, [], '보관소를 읽지 않는다');
  const other = buildHandle({ principal: { productId: PRODUCT, subjectId: 'usr_b' } });
  assert.deepEqual((await other.handle({ method: 'GET', path: '/api/subject', headers: {} })).body, { subject: 'usr_b' });
});

test('#2001 /api/subject: 로그인이 없으면 401, 인증 연결 문제는 503, GET 말고는 405', async () => {
  const none = await buildHandle({ mode: 'none' }).handle({ method: 'GET', path: '/api/subject', headers: {} });
  assert.equal(none.status, 401);
  assert.equal(none.body.error.code, 'unauthenticated');
  assert.equal(JSON.stringify(none.body).includes('subject'), false, '로그인이 없으면 식별자를 싣지 않는다');
  assert.equal((await buildHandle({ mode: 'unconfigured' }).handle({ method: 'GET', path: '/api/subject', headers: {} })).status, 503);
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    const answer = await buildHandle().handle({ method, path: '/api/subject', headers: {}, body: '{}' });
    assert.equal(answer.status, 405, method);
  }
});

test('#2001 api.subject(): 계정 식별자를 읽고, 끊김·시간 초과는 확인 못 한 것으로 돌려준다', async () => {
  const seen = [];
  const ok = createWorkspaceApi({ fetchImpl: async (url, init) => { seen.push([url, init?.method]); return Response.json({ subject: 'usr_a' }); } });
  const answer = await ok.subject();
  assert.deepEqual(seen, [['/api/subject', 'GET']]);
  assert.equal(answer.ok, true);
  assert.equal(answer.subject, 'usr_a');
  const down = await createWorkspaceApi({ fetchImpl: async () => { throw new TypeError('offline'); } }).subject();
  assert.deepEqual([down.ok, down.status, down.code], [false, 0, 'network']);
  const slow = await createWorkspaceApi({ fetchImpl: (_url, init) => new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))) }).subject(20);
  assert.deepEqual([slow.ok, slow.status, slow.code], [false, 0, 'timeout']);
  const gone = await createWorkspaceApi({ fetchImpl: async () => Response.json({ error: { code: 'unauthenticated' } }, { status: 401 }) }).subject();
  assert.deepEqual([gone.ok, gone.status, gone.subject], [false, 401, null]);
});


// #2001: 화면 모듈이 뜨기 전에 index.html 의 작은 스크립트가 미리 보낸 계정 확인 요청의 답을 쓴다 — 첫 그림이 확인 요청의 왕복만큼 늦어지지 않게 한다.
test('#2001 api.subject(): 미리 보낸 요청의 답을 쓰고(한 번만, 15초 안에), 401 이면 보통 요청으로 다시 묻는다', async () => {
  const calls = [];
  const api = createWorkspaceApi({ fetchImpl: async url => { calls.push(url); return Response.json({ subject: 'usr_fetch' }); } });
  try {
    globalThis.__lt41EarlySubject = { at: Date.now(), done: Promise.resolve({ ok: true, status: 200, subject: 'usr_early', code: null }) };
    assert.equal((await api.subject()).subject, 'usr_early', '미리 보낸 답을 쓴다');
    assert.deepEqual(calls, [], '다시 묻지 않는다');
    assert.equal(globalThis.__lt41EarlySubject, undefined, '한 번만 쓴다');
    assert.equal((await api.subject()).subject, 'usr_fetch', '두 번째는 보통 요청');
    assert.deepEqual(calls, ['/api/subject']);
    calls.length = 0;
    globalThis.__lt41EarlySubject = { at: Date.now(), done: Promise.resolve({ ok: false, status: 401, subject: null }) };
    assert.equal((await api.subject()).subject, 'usr_fetch', '401 은 로그인 갱신을 거치는 보통 요청으로 다시 묻는다');
    assert.deepEqual(calls, ['/api/subject']);
    calls.length = 0;
    globalThis.__lt41EarlySubject = { at: Date.now(), done: Promise.resolve({ ok: false, status: 0, code: 'network', subject: null }) };
    const down = await api.subject();
    assert.deepEqual([down.ok, down.status, down.code], [false, 0, 'network'], '끊김은 확인 못 한 것으로 그대로 돌려준다');
    assert.deepEqual(calls, [], '끊김이면 다시 묻지 않는다');
    globalThis.__lt41EarlySubject = { at: Date.now() - 16_000, done: Promise.resolve({ ok: true, status: 200, subject: 'usr_old' }) };
    assert.equal((await api.subject()).subject, 'usr_fetch', '15초가 지난 답은 쓰지 않는다');
  } finally { delete globalThis.__lt41EarlySubject; }
});
