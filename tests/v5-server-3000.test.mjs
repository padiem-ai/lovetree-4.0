// #3000 묶음 F: 축하 공유 상태(lovetree_v5_share_state) HTTP·서비스 시험.
// v5-server-2840.test.mjs 가 1,000줄을 넘어 주제별로 나눈 파일이다(CI npm test 가 tests/*.test.mjs 를 모두 돌린다).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { register } from 'node:module';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startV5Server } from './helpers/v5-server-2840.mjs';
import { createMemoryShareRepo } from '../server/testing/memory-share-repo.js';
import { createMemoryTreeVisibilityRepo } from '../server/testing/memory-tree-visibility-repo.js';
import { createMemoryCommunityRepo } from '../server/testing/memory-community-repo.js';
import { createV5ShareStateService } from '../server/v5-share-state-service.js';
import { createMemoryV5ShareStateRepo } from '../server/testing/memory-v5-share-state-repo.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PUBLIC = pathToFileURL(ROOT + 'public').href;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s,c,n){if(s.startsWith('/v41/'))return {url:${JSON.stringify(PUBLIC)}+s,shortCircuit:true};return n(s,c)}`));
const moment = (key, start = 3, end = 9, extra = {}) => ({ momentKey: key, id: 'dQw4w9WgXcQ', start, hit: start + 1.5, end, whole: false, out: false, note: '한마디', memo: '', shape: '하트', vertical: false, videoTitle: '영상 제목', ...extra });

// 브라우저의 전역(fetch·localStorage·location)을 흉내 내고 v5 의 고전 스크립트 둘을 그 위에 올린다.
async function boot(origin) {
  const jar = new Map();
  const store = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
  const assigned = [];
  const context = vm.createContext({
    console, crypto: globalThis.crypto, btoa, atob, URL, URLSearchParams, Error, TypeError, RangeError, JSON, Promise, Date, Math, Array, Object, Set, Map, Number, String,
    localStorage: store(), sessionStorage: store(),
    location: { pathname: '/v5/space', search: '', assign: (u) => assigned.push(u) },
    fetch: async (url, init = {}) => {
      const method = String(init.method || 'GET').toUpperCase();
      const headers = { ...(init.headers || {}) };
      if (!['GET', 'HEAD'].includes(method) && !headers.origin && !headers.Origin) headers.origin = origin;
      const res = await fetch(new URL(url, origin), { ...init, redirect: 'manual', headers: { ...headers, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } });
      for (const line of res.headers.getSetCookie()) { const [pair] = line.split(';'); const [k, v] = pair.split('='); if (v) jar.set(k, v); else jar.delete(k); }
      return res;
    }
  });
  for (const file of ['sample-api.js', 'server-api.js']) {
    vm.runInContext(await readFile(ROOT + 'public/v5/' + file, 'utf8'), context, { filename: file, importModuleDynamically: vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER });
  }
  const api = vm.runInContext('ServerApi', context);
  const login = async (as = '') => { const res = await context.fetch('/auth/login?next=%2Fv5%2F' + (as ? '&as=' + encodeURIComponent(as) : '')); assert.equal(res.status, 302); };
  return { api, context, jar, assigned, login, call: async (m, d) => { const v = await api.call(m, d); return v === undefined ? v : JSON.parse(JSON.stringify(v)); } };
}

test('#3000 축하 공유 상태: 주인만 쓰고 공개 읽기는 4.x 공개 규칙으로 막힌다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' }); t.after(() => server.close());
  const a = await boot(server.origin); await a.login(); await a.call('current');
  const b = await boot(server.origin); await b.login('subject-b'); await b.call('current');
  const guest = await boot(server.origin);
  const { key } = await a.call('save', { tree: { name: '축하 트리', moments: [moment('aaaaaaaaaaa')] } });
  const { shareId } = await server.publish({ subjectId: 'subject-a', treeId: key });
  const { shareId: share2 } = await server.publish({ subjectId: 'subject-a', treeId: key, shareId: 'share' + 'B'.repeat(20) });
  const put = (who, share, state) => who.context.fetch('/api/v5/share-state', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ shareId: share, state }) });
  const get = (who, share) => who.context.fetch('/api/v5/share-state?shareId=' + encodeURIComponent(share));
  const rawPut = (who) => fetch(new URL('/api/v5/share-state', server.origin), { method: 'PUT', headers: { 'content-type': 'application/json', cookie: [...who.jar].map(([k, v]) => `${k}=${v}`).join('; ') }, body: JSON.stringify({ shareId, state: { form: '' } }) });
  const full = { form: 'heart', n: 30, days: 12, template: 'book', skin: 'love', play: false, bare: true, playData: { id: 'laugh', name: '웃으면 짐' }, at: 'staykey00001', room: '', looks: { gauge: 'heart', fold: { a: true }, pins: ['p'], whys: ['w'], board: { words: ['비밀'], ties: [{ id: 't1', why: '까닭' }] }, keep: 1 } };
  assert.equal((await get(guest, shareId)).status, 404, '아직 저장 전');
  assert.equal((await put(guest, shareId, full)).status, 401, '비로그인');
  assert.equal((await rawPut(a)).status, 403, 'Origin 없음');
  assert.equal((await put(b, shareId, full)).status, 403, '남의 공유');
  assert.equal((await put(a, 'bad', full)).status, 400);
  assert.equal((await put(a, 'z'.repeat(24), full)).status, 404);
  let res = await put(a, shareId, full); assert.equal(res.status, 200);
  let state = (await res.json()).shareState;
  assert.deepEqual([state.form, state.n, state.days, state.template, state.skin, state.bare], ['heart', 30, 12, 'book', 'love', true]);
  assert.deepEqual(state.playData, { id: 'laugh', name: '웃으면 짐' });
  assert.deepEqual(Object.keys(state.looks).sort(), ['board', 'gauge', 'keep']);
  assert.deepEqual(state.looks.board, { words: [], ties: [{ id: 't1', why: '' }] });
  assert.equal(JSON.stringify(state).includes('비밀'), false, 'bare 는 메모성 값을 지운다');
  res = await get(guest, shareId); assert.equal(res.status, 200);
  const pub = await res.json();
  assert.deepEqual([pub.owner, pub.shareState.shareId, pub.shareState.form], [false, shareId, 'heart']);
  assert.equal(JSON.stringify(pub).includes('subject-a'), false);
  assert.equal((await (await get(a, shareId)).json()).owner, true);
  const updated = JSON.parse(JSON.stringify(await a.api.saveShareState(shareId, { form: 'star', n: 100, days: 30, bare: false, looks: { gauge: 'star', board: { words: ['남김'], ties: [] } } })));
  assert.deepEqual([updated.form, updated.n, updated.days, updated.bare, updated.looks.board.words], ['star', 100, 30, false, []], '#3192 메모를 공개하지 않은 트리의 보드 글은 bare 를 꺼도 싣지 않는다');
  assert.equal(server.shareStateRepo.all().filter((r) => r.shareId === shareId).length, 1, '한 공유에 한 줄');
  const viaApi = JSON.parse(JSON.stringify(await guest.api.shareState(shareId)));
  assert.deepEqual([viaApi.form, viaApi.looks.board.words], ['star', []]);
  assert.equal((await put(a, share2, full)).status, 200);
  // 크기·값 검사
  for (const [bad, code] of [[{ form: 'heart', n: 0, days: 1 }, 400], [{ form: 'heart', n: 1, days: 0 }, 400], [{ form: 'moon' }, 400], [{ n: 5 }, 400], [{ form: 'heart', n: 1, days: 1, template: 'BAD!' }, 400], [{ playData: [] }, 400], [{ looks: [] }, 400], [{ extra: 1 }, 400], [{ playData: { text: '가'.repeat(20001) } }, 413], [{ looks: { text: '가'.repeat(120001) } }, 413]]) {
    assert.equal((await put(a, shareId, bad)).status, code, JSON.stringify(bad).slice(0, 40)); server.rateLimiter.hits.clear();
  }
  assert.equal((await a.context.fetch('/api/v5/share-state?shareId=' + shareId, { method: 'DELETE' })).status, 405);
  // 막힘(차단·비공개·숨김·취소·제재·지운 트리)
  await server.communityRepo.blockOwner({ productId: 'lovetree', blockerSubjectId: 'subject-b', blockedSubjectId: 'subject-a' });
  res = await get(b, shareId); assert.equal(res.status, 404); assert.equal((await res.json()).error.code, 'share_unviewable');
  await server.communityRepo.unblockOwner({ productId: 'lovetree', blockerSubjectId: 'subject-b', blockedSubjectId: 'subject-a' });
  assert.equal((await get(guest, shareId)).status, 200);
  await server.visibilityRepo.set({ productId: 'lovetree', subjectId: 'subject-a', treeId: key, visibility: 'private' });
  res = await get(guest, shareId); assert.equal(res.status, 403); assert.equal((await res.json()).error.code, 'share_private');
  await server.visibilityRepo.set({ productId: 'lovetree', subjectId: 'subject-a', treeId: key, visibility: 'public' });
  await server.communityRepo.setShareHidden({ productId: 'lovetree', shareId, hidden: true, actorSubjectId: 'subject-admin' });
  res = await get(guest, shareId); assert.equal(res.status, 404); assert.equal((await res.json()).error.code, 'share_not_found');
  await server.communityRepo.setShareHidden({ productId: 'lovetree', shareId, hidden: false, actorSubjectId: 'subject-admin' });
  assert.equal((await get(guest, shareId)).status, 200);
  await server.shareRepo.revoke({ productId: 'lovetree', subjectId: 'subject-a', shareId });
  res = await get(guest, shareId); assert.equal(res.status, 410); assert.equal((await res.json()).error.code, 'share_revoked');
  assert.equal((await put(a, shareId, full)).status, 409, '취소된 공유는 못 바꾼다');
  await server.communityRepo.applySanction({ productId: 'lovetree', subjectId: 'subject-a', kind: 'suspend', reason: 'test', endsAt: new Date(Date.now() + 86400000).toISOString(), actorSubjectId: 'subject-admin' });
  assert.equal((await get(guest, share2)).status, 404, '제재 중 주인 공유는 404');
  const goneShare = 'g'.repeat(24), shareRepo = createMemoryShareRepo();
  await shareRepo.create({ productId: 'lovetree', shareId: goneShare, subjectId: 'subject-gone', treeId: 'tree-gone', entryMomentId: 'aaaaaaaaaaa', view: 'book', momentCount: 1 });
  const visibilityRepo = createMemoryTreeVisibilityRepo();
  await visibilityRepo.set({ productId: 'lovetree', subjectId: 'subject-gone', treeId: 'tree-gone', visibility: 'public' });
  const noWorkspace = createV5ShareStateService({ repo: createMemoryV5ShareStateRepo(), workspaceRepo: { load: async () => null }, shareRepo, visibilityRepo, communityRepo: createMemoryCommunityRepo(), productId: 'lovetree' });
  await assert.rejects(noWorkspace.readPublic({ shareId: goneShare }), (e) => e.status === 404 && e.code === 'tree_not_found');
  await assert.rejects(noWorkspace.write({ subjectId: 'subject-gone', body: { shareId: goneShare, state: full } }), (e) => e.status === 404 && e.code === 'tree_not_found');
});

// #3034 3): 공유 주소(GET /api/public/shares/<id>)에 붙은 놀이 결과 — 놀이 공개 범위가 public·link 일 때만 싣고 private 이면 뺀다.
// 다른 사람이 연 공유 트리에서 도전하면 source_kind=dare · source_share_id · versus 가 저장된다.
test('#3034 공유 주소의 놀이 결과: public·link 일 때만 싣고 private 이면 빼며, 도전 기록에 source_kind·source_share_id·versus 가 남는다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public', handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' } }); t.after(() => server.close());
  const a = await boot(server.origin); await a.login(); await a.call('current');
  const b = await boot(server.origin); await b.login('subject-b'); await b.call('current');
  const guest = await boot(server.origin);
  const { key } = await a.call('save', { tree: { name: '추억 역주행', moments: [moment('aaaaaaaaaaa')] } });
  const { shareId } = await server.publish({ subjectId: 'subject-a', treeId: key });
  const postPlay = (who, body) => who.context.fetch('/api/v5/plays', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const setPlay = (who, playId, visibility) => who.context.fetch('/api/v5/plays', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ playId, visibility }) });
  const readShare = async () => { const r = await guest.context.fetch('/api/public/shares/' + shareId); assert.equal(r.status, 200); return r.json(); };
  // 1) 심은 판(private 기본)은 공유 응답에 없다.
  let res = await postPlay(a, { clientKey: 'v5play-share-1', treeId: key, game: 'past', version: 1, mode: 'solo', result: '30년을 거슬러 여기서 빠졌다' });
  assert.equal(res.status, 201);
  const play = (await res.json()).play;
  assert.equal(play.visibility, 'private');
  let pub = await readShare();
  assert.equal('play' in pub, false, 'private 놀이는 공개 투영에 없다');
  assert.equal('play' in (await server.shareService.read(shareId, {})), false, '서비스 공개 읽기에도 없다');
  // 2) link 로 바꾸면 결과·종류가 실린다.
  assert.equal((await setPlay(a, play.playId, 'link')).status, 200);
  pub = await readShare();
  assert.deepEqual(pub.play, { game: 'past', version: 1, mode: 'solo', result: '30년을 거슬러 여기서 빠졌다' });
  assert.deepEqual((await server.shareService.read(shareId, {})).play, { game: 'past', version: 1, mode: 'solo', result: '30년을 거슬러 여기서 빠졌다' }, '운영 공유 읽기(shareService.read)에도 실린다');
  assert.equal(JSON.stringify(pub).includes('subject-a'), false, '공개 투영에 계정 번호는 없다');
  // 3) public 도 실린다.
  assert.equal((await setPlay(a, play.playId, 'public')).status, 200);
  pub = await readShare(); assert.equal(pub.play.game, 'past');
  // 4) 도전 저장: source_kind=dare · source_share_id · versus
  res = await postPlay(b, { clientKey: 'v5play-share-2', game: 'past', version: 1, mode: 'solo', result: '10년이면 충분해', versus: pub.play.result, sourceKind: 'dare', sourceShareId: shareId });
  assert.equal(res.status, 201);
  const dared = (await res.json()).play;
  assert.deepEqual([dared.sourceKind, dared.sourceShareId, dared.versus], ['dare', shareId, '30년을 거슬러 여기서 빠졌다']);
  // 5) #2729: 공개 여부만 바꾸면 주소를 가진 손님은 공개한 놀이를 그대로 본다.
  const path = '/api/trees/' + key + '/visibility';
  await sendJson(a, path, 'PUT', { visibility: 'private' });
  assert.deepEqual((await readShare()).play, pub.play);
  await sendJson(a, path, 'PUT', { visibility: 'public' });
  // 6) private 로 되돌리면 다시 빠진다.
  assert.equal((await setPlay(a, play.playId, 'private')).status, 200);
  pub = await readShare(); assert.equal('play' in pub, false);
  // 7) 직접 고른 나만 보기는 트리와 놀이 모두 막는다. 다시 공개해도 예전 주소는 열리지 않는다.
  assert.equal((await setPlay(a, play.playId, 'public')).status, 200);
  assert.equal((await readShare()).play.game, 'past');
  assert.equal((await sendJson(a, path, 'PUT', { visibility: 'private', closeLinks: true })).closedLinks, 1);
  const closed = async () => {
    const response = await guest.context.fetch('/api/public/shares/' + shareId);
    const body = await response.json();
    assert.deepEqual([response.status, body.error.code, 'tree' in body, 'play' in body], [410, 'share_revoked', false, false]);
  };
  await closed();
  await sendJson(a, path, 'PUT', { visibility: 'public' });
  await closed();
});

// ---- #3135: 5.1 은 트리마다의 물음을 모아 한 번에 묻는다 ----
const idOf = (i) => 'tree' + String(i).padStart(20, '0');
// 사람 카드 count 장과 그 트리의 순간 · 마음 수를 답하는 서버. old: 한 번에 묻는 길을 모르는 서버.
async function feedOf(pathname, { count = 12, old = false, busy = false, gone = [] } = {}) {
  const b = await boot('http://127.0.0.1:9'), asked = [];
  const item = (id) => ({ shareId: id, id: 'm-' + id, videoId: 'dQw4w9WgXcQ', treeTitle: id, title: '영상', note: '', owner: { handle: 'fan' } });
  const stat = (id) => [{ momentId: 'm-' + id, hearts: Number(id.slice(4)) + 1, comments: 2, hearted: false }];
  const all = Array.from({ length: count }, (_, i) => idOf(i));
  b.context.location.pathname = pathname;
  b.context.setTimeout = (done) => { queueMicrotask(done); };
  b.context.fetch = async (path) => {
    const url = new URL(path, 'http://lovetree.test'), many = url.searchParams.get('shareIds')?.split(','), one = url.searchParams.get('shareId');
    asked.push(url.pathname + (many ? '?' + many.length : one ? '?one' : ''));
    const send = (status, body) => ({ ok: status === 200, status, headers: { get: (name) => name === 'retry-after' ? '2' : 'application/json' }, json: async () => body, clone() { return this; } });
    const single = /shares\/([^/]+)\/moments$/.exec(url.pathname)?.[1];
    if (url.pathname === '/api/community/people') return send(200, { items: all.map((id) => ({ owner: { handle: 'fan' }, card: { shareId: id, title: id } })) });
    if (busy && (many || single || one)) return send(503, { error: { code: 'server_busy' } });
    if (url.pathname === '/api/public/moments') {
      if (many && !old) return send(200, { items: many.filter((id) => !gone.includes(id)).map(item), each: Number(url.searchParams.get('each')) });
      return send(200, { items: one ? (gone.includes(one) ? [] : [item(one)]) : [] });
    }
    if (url.pathname === '/api/community/moment-stats') return old ? send(404, { error: { code: 'not_found' } }) : send(200, { shares: Object.fromEntries(many.filter((id) => !gone.includes(id)).map((id) => [id, stat(id)])) });
    if (single) return gone.includes(single) ? send(404, { error: { code: 'share_unviewable' } }) : send(200, { stats: stat(single) });
    return send(404, {});
  };
  const got = await b.call('browse');
  return { b, asked, got, times: (name) => asked.filter((x) => x === name).length };
}

// #3213: 5.1 은 가로 순간도 받으므로 세로인지를 가르고(쇼츠 주소나 세로 그림일 때만 세로) 담은 때를 더한다. 그 두 칸 말고는 같다.
const as51 = (got) => ({ ...got, trees: got.trees.map((t) => ({ ...t, moments: t.moments.map((m) => ({ ...m, at: 0, vertical: false })) })) });
test('#3135 5.1 의 둘러보기는 공개 순간과 마음 수를 한 번씩만 묻고, /v5/ 는 전처럼 하나씩 묻는다. 받는 자료는 두 칸 말고 같다', async () => {
  const five = await feedOf('/v5/trees', { gone: [idOf(3)] }), next = await feedOf('/v51/trees', { gone: [idOf(3)] });
  assert.equal(five.times('/api/public/moments?one'), 12);
  assert.equal(five.asked.filter((x) => /shares\/.*\/moments$/.test(x)).length, 11);
  assert.deepEqual(next.asked, ['/api/community/people', '/api/public/moments', '/api/public/moments?12', '/api/community/moment-stats?11']);
  assert.deepEqual(next.got, as51(five.got));
  assert.equal(next.got.trees.length, 11, '볼 수 없는 트리는 빠진다');
  assert.equal(next.got.trees[4].moments[0].likes, 6);
});

test('#3135 한 번에 묻는 길이 없는 서버면 하나씩 묻고, 그 뒤로는 다시 시도하지 않는다', async () => {
  const want = as51((await feedOf('/v5/trees')).got), { b, asked, got, times } = await feedOf('/v51/trees', { old: true });
  assert.deepEqual(got, want);
  assert.equal(times('/api/public/moments?one'), 12);
  asked.length = 0;
  assert.deepEqual(await b.call('browse'), want);
  assert.equal(asked.some((x) => /\?\d+$/.test(x)), false);
  // 트리가 많으면 스물넷씩 나눈다
  assert.deepEqual((await feedOf('/v51/trees', { count: 30 })).asked.filter((x) => /\?\d+$/.test(x)).sort(), ['/api/community/moment-stats?24', '/api/community/moment-stats?6', '/api/public/moments?24', '/api/public/moments?6']);
});

test('#3135 서버가 바쁘다고 하면 하나씩 풀어서 더 묻지 않는다', async () => {
  const { asked, got, times } = await feedOf('/v51/trees', { busy: true });
  assert.deepEqual(got.trees, []);
  assert.equal(times('/api/public/moments?12'), 2, '한 번만 다시 묻는다');
  assert.equal(asked.some((x) => /one$|\/shares\//.test(x)), false);
});

// ---- #3135: '지금 붐빈다'(503 server_busy)를 받은 읽기 ----
test('#3135 5.1 의 읽기는 알려 준 만큼 기다렸다가 한 번만 다시 묻고, 쓰기 · 다른 503 · 떠난 화면 · /v5/ 는 다시 묻지 않는다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' }); t.after(() => server.close());
  const b = await boot(server.origin), waits = []; await b.login(); await b.call('current');
  let answers = [], asked = [], leave = false, writing = false;
  b.context.setTimeout = (done, ms) => { waits.push(ms); if (leave) b.context.location.pathname = '/v51/moments'; queueMicrotask(done); };
  b.context.fetch = async (path, init) => {
    if (writing && init.method === 'GET') return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => ({ state: { trees: [] } }) };
    asked.push(init.method);
    const [status, code] = answers.shift() || [200, ''], body = code ? { error: { code } } : { shareState: { form: 'heart' } };
    return { ok: status === 200, status, headers: { get: (name) => name === 'retry-after' ? '4' : 'application/json' }, json: async () => body, clone() { return this; } };
  };
  const BUSY = [503, 'server_busy'];
  const run = async (path, list, work) => { b.context.location.pathname = path; answers = list; asked = []; waits.length = 0; let error = 0; try { await work(); } catch (e) { error = e.status; } return [asked.length, waits.length, error]; };
  const read = () => b.api.shareState('s'.repeat(24)), write = () => b.api.saveShareState('s'.repeat(24), { form: 'heart' });
  for (let i = 0; i < 20; i += 1) {
    assert.deepEqual(await run('/v51/tree', [BUSY], read), [2, 1, 0], '기다렸다가 받는다');
    assert.ok(waits[0] >= 4000 && waits[0] <= 6000, '알려 준 4초보다 먼저 묻지 않는다: ' + waits[0]);
  }
  assert.deepEqual(await run('/v51/tree', [BUSY, BUSY, BUSY], read), [2, 1, 503], '한 번만 다시 묻는다');
  assert.deepEqual(await run('/v51/tree', [[503, 'share_unavailable']], read), [1, 0, 503], '까닭이 다른 503');
  writing = true;
  assert.deepEqual([await run('/v51/tree', [BUSY], write), asked], [[1, 0, 503], ['PUT']], '쓰기는 다시 보내지 않는다');
  writing = false;
  assert.deepEqual(await run('/v5/tree', [BUSY], read), [1, 0, 503], '/v5/ 는 전과 같다');
  leave = true;
  assert.deepEqual(await run('/v51/tree', [BUSY], read), [1, 1, 503], '화면을 떠나면 그만둔다');
});

test('#3135 5.1 은 내 공개 주소를 읽지 못했을 때 댓글이 없다고 하지 않는다', async (t) => {
  let broken = false;
  const server = await startV5Server({ root: ROOT + 'public', fail: (path) => broken && path === '/api/community/me/public-trees' ? 500 : 0 }); t.after(() => server.close());
  const b = await boot(server.origin); b.context.location.pathname = '/v51/tree'; await b.login(); await b.call('current');
  const { key } = await b.call('save', { tree: { name: '댓글 트리', moments: [moment('aaaaaaaaaaa')] } });
  const read = () => b.call('comments', { treeKey: key, momentKey: 'aaaaaaaaaaa' });
  assert.deepEqual(await read(), [], '공개하지 않은 내 트리에는 댓글이 없다');
  broken = true;
  const later = await boot(server.origin, b); later.context.location.pathname = '/v51/tree'; await later.login(); await later.call('current');
  await assert.rejects(() => later.call('comments', { treeKey: key, momentKey: 'aaaaaaaaaaa' }), (error) => error.status === 503);
  later.context.location.pathname = '/v5/tree';
  assert.deepEqual(await later.call('comments', { treeKey: key, momentKey: 'aaaaaaaaaaa' }), [], '/v5/ 는 전과 같다');
});

test('#3209 5.1 은 내 공개 주소를 읽지 못했을 때 마음을 이 기기에만 남기지 않는다', async (t) => {
  let broken = false;
  const server = await startV5Server({ root: ROOT + 'public', fail: (path) => broken && path === '/api/community/me/public-trees' ? 500 : 0 }); t.after(() => server.close());
  const b = await boot(server.origin); b.context.location.pathname = '/v51/tree'; await b.login(); await b.call('current');
  const { key } = await b.call('save', { tree: { name: '마음 트리', moments: [moment('aaaaaaaaaaa')] } });
  const like = (who) => who.call('like', { treeKey: key, momentKey: 'aaaaaaaaaaa', on: true });
  broken = true;
  const later = await boot(server.origin, b); later.context.location.pathname = '/v51/tree'; await later.login(); await later.call('current');
  await assert.rejects(() => like(later), (error) => error.status === 503);
  assert.equal((await later.call('list'))[0].moments[0].liked, false, '실패한 마음은 기기에도 남지 않는다');
  broken = false;
  assert.deepEqual({ ...await like(b) }, { likes: 1 }, '나만 보기 트리의 내 마음은 전과 같다');
});

test('#3209 5.1 은 영상 제목을 자르지 않고 저장하고, 심어 옮겨도 그대로다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' }); t.after(() => server.close());
  const b = await boot(server.origin); b.context.location.pathname = '/v51/tree'; await b.login(); await b.call('current');
  const forty = '제목'.repeat(20), most = '긴'.repeat(98) + '끝말', raw = async (key) => (await server.workspace('subject-a')).doc.trees.find((x) => x.id === key).moments;
  const { key } = await b.call('save', { tree: { name: '제목 트리', moments: [moment('aaaaaaaaaaa', 3, 9, { videoTitle: forty }), moment('bbbbbbbbbbb', 3, 9, { videoTitle: most }), moment('ccccccccccc', 3, 9, { videoTitle: '가'.repeat(300) })] } });
  let kept = await raw(key);
  assert.deepEqual(kept.map((m) => m.title), [forty, '긴'.repeat(79) + '…', '가'.repeat(79) + '…'], '순간 제목은 서버가 받는 80자까지');
  assert.deepEqual(kept.map((m) => m.mediaMetadata.title), [forty, most, '가'.repeat(240)], '영상 제목은 240자까지');
  const seen = (await b.call('list'))[0].moments;
  assert.deepEqual(seen.slice(0, 2).map((m) => m.videoTitle), [forty, most]);
  const { key: copy } = await b.call('save', { tree: { name: '심은 트리', moments: seen.slice(0, 2).map((m, i) => ({ ...m, momentKey: 'copy-000000' + i })) } });
  kept = await raw(copy);
  assert.deepEqual(kept.map((m) => m.mediaMetadata.title), [forty, most], '심어도 온전하다');
  b.context.location.pathname = '/v5/tree';
  assert.equal((await b.call('list')).find((x) => x.key === key).moments[1].videoTitle.length, 64, '/v5/ 는 전과 같다');
});

test('#3209 느낌을 고르지 않은 순간은 4.1 에서 열고 저장해도 설렘이 되지 않는다', async (t) => {
  const { editMoment } = await import('../public/v41/domain.mjs');
  const server = await startV5Server({ root: ROOT + 'public' }); t.after(() => server.close());
  const b = await boot(server.origin); b.context.location.pathname = '/v51/tree'; await b.login(); await b.call('current');
  const { key } = await b.call('save', { tree: { name: '느낌 트리', moments: [moment('aaaaaaaaaaa', 3, 9, { shape: '' }), moment('bbbbbbbbbbb', 3, 9, { shape: '하트' })] } });
  const feels = async () => (await server.workspace('subject-a')).doc.trees.find((x) => x.id === key).moments.map((m) => m.emotion);
  assert.deepEqual(await feels(), ['', '설렘']);
  const ws = await (await b.context.fetch('/api/workspace?features=bound-writes')).json(), tree = ws.state.trees.find((x) => x.id === key), m = tree.moments[0];
  const next = editMoment(tree, m.id, { title: '고친 제목', note: m.note, emotion: m.emotion, date: m.date, url: m.url });
  const put = await b.context.fetch('/api/workspace', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ expectedRevision: ws.revision, expectedSubject: ws.subject, clientKey: 'v41-unpicked-key', trees: { upsert: [next], remove: [] } }) });
  assert.equal(put.status, 200);
  assert.deepEqual(await feels(), ['', '설렘'], '4.1 에서 고쳐 저장해도 비어 있다');
  const later = await boot(server.origin, b); later.context.location.pathname = '/v51/tree'; await later.login(); await later.call('current');
  await later.call('change', { treeKey: key, momentKey: 'bbbbbbbbbbb', change: { shape: '' } });
  assert.deepEqual(await feels(), ['', ''], '5.1 에서 느낌을 풀면 옮겨 적은 감정도 풀린다');
});

test('#3135 5.1 은 화면을 열며 묻는 내 놀이 기록을 한 번만 받아 나눠 쓰고, 무엇이든 쓰면 새로 묻는다', async (t) => {
  let asked = 0;
  const server = await startV5Server({ root: ROOT + 'public', fail: (path) => { if (path === '/api/v5/plays') asked += 1; return 0; } }); t.after(() => server.close());
  const b = await boot(server.origin); b.context.location.pathname = '/v51/space'; await b.login(); await b.call('current');
  const count = async (work) => { asked = 0; await work(); return asked; };
  const rows = () => b.call('plays', { limit: 50 });
  assert.equal(await count(async () => { await Promise.all([rows(), rows()]); await rows(); }), 1);
  await b.call('savePlay', { clientKey: 'play-key-0001', game: 'laugh', result: '끝까지' });
  assert.equal(await count(async () => assert.equal((await rows()).length, 1, '방금 끝낸 판이 바로 보인다')), 1);
  assert.equal(await count(() => b.call('plays', { limit: 20 })), 1, '다른 물음은 나눠 쓰지 않는다');
  b.context.location.pathname = '/v5/space';
  assert.equal(await count(async () => { await rows(); await rows(); }), 2, '/v5/ 는 전과 같다');
});

async function reconnect(origin, subject) {
  const client = await boot(origin);
  await client.login(subject);
  return client;
}

async function sendJson(client, path, method, data, status = 200) {
  const response = await client.context.fetch(path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(data)
  });
  assert.equal(response.status, status);
  return response.json();
}

test('#3135 다시 접속: 러비톡의 두 사람이 각자 자리에서 답장을 이어 간다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const host = await reconnect(server.origin, 'subject-a');
  const friend = await reconnect(server.origin, 'subject-b');
  const room = async (client, data) => (await sendJson(client, '/api/v5/rooms', 'POST', data)).room;
  const { key } = await room(host, { game: 'talk' });
  const joined = await room(friend, { key });
  assert.deepEqual([joined.game, joined.role, joined.paired], ['talk', 1, true]);
  const first = { item: moment('firstmoment'), label: '먼저 고른 장면' };
  const reply = { item: moment('replymoment', 12, 18), label: '답장으로 고른 장면' };
  const sent = await room(host, { key, rev: 0, turn: first });
  assert.equal(sent.rev, 1);

  const back = await reconnect(server.origin, 'subject-b');
  const seen = await room(back, { key });
  assert.deepEqual([seen.role, seen.rev, seen.turns[0].label], [1, 1, first.label]);
  const answered = await room(back, { key, rev: seen.rev, turn: reply });
  const resumed = await room(await reconnect(server.origin, 'subject-a'), { key });
  assert.deepEqual([resumed.role, resumed.paired, resumed.rev], [0, true, 2]);
  assert.deepEqual(resumed.turns, answered.turns);
  assert.deepEqual(resumed.turns.map(({ item, label }) => [item.start, label]), [[3, first.label], [12, reply.label]]);

  const guest = await boot(server.origin);
  const preview = await guest.context.fetch('/api/v5/rooms?key=' + encodeURIComponent(key));
  assert.equal(preview.status, 200);
  assert.deepEqual(await preview.json(), { room: { state: 'full' } });
});

test('#3135 다시 접속: 주인이 내 놀이 두 판을 다시 읽으면 판마다 고른 공개 범위가 남는다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const owner = await reconnect(server.origin, 'subject-a');
  const path = '/api/v5/plays';
  const save = async (clientKey, result) => {
    const { play } = await sendJson(owner, path, 'POST', { game: 'laugh', clientKey, result, version: 1, mode: 'solo' }, 201);
    assert.equal(play.visibility, 'private');
    return play.playId;
  };
  const one = await save('first-round-01', '첫 판');
  const two = await save('second-round-02', '두 번째 판');
  assert.notEqual(one, two);
  const { play } = await sendJson(owner, path, 'PATCH', { playId: one, visibility: 'link' });
  assert.deepEqual([play.playId, play.visibility], [one, 'link']);

  const again = await reconnect(server.origin, 'subject-a');
  const response = await again.context.fetch(path);
  assert.equal(response.status, 200);
  const { plays } = await response.json();
  assert.equal(plays.length, 2);
  const byId = new Map(plays.map(p => [p.playId, [p.result, p.visibility]]));
  assert.deepEqual(byId, new Map([[one, ['첫 판', 'link']], [two, ['두 번째 판', 'private']]]));
});

test('#3135 다시 접속: 같은 트리의 두 공유 주소에서 주인과 받은 사람이 주소별 모양을 본다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const owner = await reconnect(server.origin, 'subject-a');
  await owner.call('current');
  const { key } = await owner.call('save', { tree: { name: '함께 본 장면', moments: [moment('sharedscene')] } });
  const path = '/api/v5/share-state';
  const first = await server.publish({ treeId: key });
  const second = await server.publish({ treeId: key });
  assert.notEqual(first.shareId, second.shareId);
  const cards = [[first.shareId, 'heart', 30, 12], [second.shareId, 'star', 100, 20]];
  for (const [shareId, form, n, days] of cards) {
    const { shareState } = await sendJson(owner, path, 'PUT', { shareId, state: { form, n, days } });
    assert.deepEqual([shareState.form, shareState.n, shareState.days], [form, n, days]);
  }

  const again = await reconnect(server.origin, 'subject-a');
  const member = await reconnect(server.origin, 'subject-b');
  const guest = await boot(server.origin);
  for (const [client, isOwner] of [[again, true], [member, false], [guest, false]]) {
    for (const card of cards) {
      const response = await client.context.fetch(path + '?shareId=' + encodeURIComponent(card[0]));
      assert.equal(response.status, 200);
      const { owner: mine, shareState } = await response.json();
      assert.equal(mine, isOwner);
      assert.deepEqual([shareState.shareId, shareState.form, shareState.n, shareState.days], card);
    }
  }
});

test('#3135 다시 접속: 보낸 두 책을 내 목록에서 찾고 받은 사람은 각 책에 고른 장면을 본다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const owner = await reconnect(server.origin, 'subject-a');
  await owner.call('current');
  const moments = [moment('firstscene1'), moment('nextscene22', 12, 18)];
  const { key } = await owner.call('save', { tree: { name: '장면 두 개', moments } });
  const path = '/api/v5/story-books';
  const sent = new Map();
  for (const scene of moments) {
    const body = { treeId: key, momentIds: [scene.momentKey], memoIds: [] };
    const { book } = await sendJson(owner, path, 'POST', body, 201);
    sent.set(book.bookId, scene.start);
  }
  assert.equal(sent.size, 2);

  const back = await reconnect(server.origin, 'subject-a');
  const shelf = await back.context.fetch(path);
  assert.equal(shelf.status, 200);
  const { books } = await shelf.json();
  assert.equal(books.length, 2);
  assert.deepEqual(new Set(books.map(book => book.bookId)), new Set(sent.keys()));
  const member = await reconnect(server.origin, 'subject-b');
  const guest = await boot(server.origin);
  for (const [bookId, start] of sent) {
    for (const reader of [guest, member]) {
      const response = await reader.context.fetch(path + '/' + encodeURIComponent(bookId));
      assert.equal(response.status, 200);
      const { book } = await response.json();
      assert.equal(book.bookId, bookId);
      assert.deepEqual(book.moments.map(scene => scene.start), [start]);
    }
  }
});

test('#3213 트리 주소를 거두어도 이미 보낸 이야기책은 보낸 때의 독립 사본으로 남는다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const owner = await reconnect(server.origin, 'subject-a');
  await owner.call('current');
  const memo = '책에담긴처음글', scene = moment('bookscene01', 3, 9, { memo });
  const { key: treeId } = await owner.call('save', { tree: { name: '보낸 날의 트리', moments: [scene] } });
  const { shareId } = await server.publish({ treeId });
  const path = '/api/v5/story-books', visit = '/api/public/visits/' + shareId;
  const { book } = await sendJson(owner, path, 'POST', { treeId, memoIds: [scene.momentKey] }, 201);
  // #3135 책 안 번호는 책 안에서만 매기고 원본 순간 번호는 싣지 않는다.
  assert.deepEqual(book.moments.map(m => [m.id, m.memo]), [['m1', memo]]);
  const readers = [await boot(server.origin), await reconnect(server.origin, 'subject-b')];
  const readBook = async () => {
    for (const reader of readers) {
      const response = await reader.context.fetch(path + '/' + book.bookId);
      assert.equal(response.status, 200);
      assert.deepEqual((await response.json()).book, book);
    }
  };
  await readBook();
  const open = await readers[0].context.fetch(visit);
  assert.equal(open.status, 200);
  assert.equal((await open.json()).tree.moments[0].id, scene.momentKey);
  // 보낸 뒤 원본을 고친다. 주소를 거둔 뒤에도 사본에 새 글이 섞이지 않아야 한다.
  const changed = '보낸뒤고친글';
  await sendJson(owner, '/api/v5/tree-extras', 'PUT', { treeId, extras: { moments: { [scene.momentKey]: { memo: changed } } } });
  const closed = await sendJson(owner, `/api/trees/${treeId}/visibility`, 'PUT', { visibility: 'private', closeLinks: true });
  await readBook();
  const own = await owner.context.fetch('/api/v5/tree-extras?treeId=' + treeId);
  assert.equal(own.status, 200);
  assert.equal((await own.json()).extras.moments[scene.momentKey].memo, changed);
  const shelf = await owner.context.fetch(path);
  assert.equal(shelf.status, 200);
  assert.deepEqual((await shelf.json()).books.map(item => item.bookId), [book.bookId]);
  const gone = await readers[0].context.fetch(visit);
  assert.deepEqual([gone.status, (await gone.json()).error?.code], [410, 'share_revoked']);
  assert.deepEqual(closed, { treeId, visibility: 'private', discover: false, closedLinks: 1 });
});

test('#3135 다시 접속: 나라 공개와 닮은 러비 참여를 따로 고른 대로 읽는다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const country = '/api/v5/country-consent';
  const match = '/api/v5/match-prefs';
  const check = async (on, matchOn) => {
    const client = await reconnect(server.origin, 'subject-a');
    const consent = await client.context.fetch(country);
    assert.equal(consent.status, 200);
    assert.deepEqual(await consent.json(), { on });
    const prefs = await client.context.fetch(match);
    assert.equal(prefs.status, 200);
    assert.deepEqual(await prefs.json(), { matchOn, treeIds: [] });
    return client;
  };

  const owner = await check(false, false);
  await sendJson(owner, country, 'PUT', { on: true });
  const again = await check(true, false);
  await sendJson(again, match, 'PUT', { matchOn: true });
  const both = await check(true, true);
  await sendJson(both, country, 'PUT', { on: false });
  await check(false, true);
});

async function readJson(client, path) {
  const response = await client.context.fetch(path);
  assert.equal(response.status, 200);
  return response.json();
}

test('#3135 다시 접속: 발견에 남긴 마음과 글쓴이가 읽은 소식은 각각 이어진다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const author = await reconnect(server.origin, 'subject-a');
  const feed = '/api/v5/discoveries';
  const news = '/api/community/my-news';
  const { discovery } = await sendJson(author, feed, 'POST', {
    source: 'link', videoId: moment('scene').id, title: '처음 본 무대'
  }, 201);
  assert.equal(discovery.visibility, 'private');
  const path = feed + '/' + discovery.discoveryId;
  const draft = await reconnect(server.origin, 'subject-a');
  const mine = await readJson(draft, feed + '?scope=mine');
  assert.deepEqual(mine.discoveries.map(d => d.discoveryId), [discovery.discoveryId]);
  const published = await sendJson(draft, path, 'PUT', { visibility: 'public' });
  assert.equal(published.discovery.visibility, 'public');
  const reader = await reconnect(server.origin, 'subject-b');
  const { discoveries } = await readJson(reader, feed);
  assert.deepEqual(discoveries.map(d => [d.discoveryId, d.owner]), [[discovery.discoveryId, { handle: 'tester_a' }]]);
  const reacted = await sendJson(reader, path + '/reactions', 'POST', { kind: 'fell', on: true });
  assert.deepEqual(reacted.counts, { fell: 1, saved: 0 });

  const back = await reconnect(server.origin, 'subject-a');
  assert.equal((await readJson(back, news + '/unread-count')).unreadCount, 1);
  const { lines } = await readJson(back, news);
  assert.deepEqual(lines.map(line => [line.kind, line.actorHandles]), [['discovery', ['tester_b']]]);
  const after = await reconnect(server.origin, 'subject-a');
  assert.equal((await readJson(after, news + '/unread-count')).unreadCount, 0);
  const again = await reconnect(server.origin, 'subject-b');
  const detail = await readJson(again, path);
  assert.deepEqual(detail.discovery.reacted, { fell: true, saved: false });
});

test('#3135 다시 접속: 두 월드컵 가운데 하나를 다시 해도 각 대진의 참여 수가 유지된다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const owner = await reconnect(server.origin, 'subject-a');
  const player = await reconnect(server.origin, 'subject-b');
  const cups = '/api/v5/cups';
  const candidates = [1, 2, 3, 4].map(n => ({ kind: 'link', videoId: 'roundscene' + n, label: '후보 ' + n, start: n, end: n + 5 }));
  const ids = [];
  for (const title of ['첫 무대', '마지막 무대']) {
    const { cup } = await sendJson(owner, cups, 'POST', { title, candidates, field: 'all' }, 201);
    assert.equal(cup.visibility, 'private');
    ids.push(cup.cupId);
    const path = cups + '/' + cup.cupId;
    const shared = await sendJson(owner, path, 'PUT', { visibility: 'link' });
    assert.equal(shared.cup.visibility, 'link');
    const { cup: received } = await readJson(player, path);
    assert.equal(received.title, title);
    const played = await sendJson(player, path + '/plays', 'POST', { winner: 'c1', path: ['c1'] });
    assert.equal(played.counts.plays, 1);
  }
  assert.notEqual(ids[0], ids[1]);

  const again = await reconnect(server.origin, 'subject-b');
  const result = await sendJson(again, cups + '/' + ids[0] + '/plays', 'POST', { winner: 'c3', path: ['c3'] });
  assert.deepEqual(result, { cupId: ids[0], winner: 'c3', path: ['c3'], counts: { plays: 1 } });
  const back = await reconnect(server.origin, 'subject-a');
  const mine = await readJson(back, cups + '?scope=mine');
  assert.deepEqual(new Map(mine.cups.map(c => [c.cupId, c.counts.plays])), new Map(ids.map(id => [id, 1])));
});

test('#3135 다시 접속: 함께 참여한 두 사람은 각자 고른 캐릭터와 상대의 표시를 구분한다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const character = '/api/v5/character';
  const people = [['subject-a', 'tester_a', 'heart'], ['subject-b', 'tester_b', 'wave']];
  for (const [subjectId, , characterId] of people) {
    const client = await reconnect(server.origin, subjectId);
    await client.call('current');
    // 둘러보기에 오를 두 순간 중 하나만 서로 같은 구간으로 맞춘다.
    const start = subjectId === 'subject-a' ? 20 : 40;
    const moments = [moment('sameinstant'), moment('owninterval', start, start + 6)];
    const { key } = await client.call('save', { tree: { name: '같이 본 장면', moments } });
    await server.publish({ subjectId, treeId: key });
    const prefs = { matchOn: true, treeIds: [key] };
    assert.deepEqual(await sendJson(client, '/api/v5/match-prefs', 'PUT', prefs), prefs);
    assert.deepEqual(await sendJson(client, character, 'PUT', { characterId }), { characterId });
  }

  for (const [me, other] of [[people[0], people[1]], [people[1], people[0]]]) {
    const back = await reconnect(server.origin, me[0]);
    assert.deepEqual(await readJson(back, character), { characterId: me[2] });
    const kin = await readJson(back, '/api/v5/kin');
    assert.deepEqual([kin.on, kin.trees], [true, 1]);
    assert.deepEqual(kin.people.map(p => [p.handle, p.characterId, p.count]), [[other[1], other[2], 1]]);
  }
});

test('#3135 다시 접속: 받은 순간에 이어 두 번째 순간을 같은 트리에 담으면 두 출처가 남는다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const owner = await reconnect(server.origin, 'subject-a');
  await owner.call('current');
  const scenes = [moment('firstsource', 3, 9), moment('latersecond', 12, 18)];
  const { key } = await owner.call('save', { tree: { name: '두 장면', moments: scenes } });
  const { shareId } = await server.publish({ treeId: key });
  const reader = await reconnect(server.origin, 'subject-b');
  await reader.call('current');
  const first = await reader.call('take', { treeKey: shareId, momentKey: scenes[0].momentKey });
  assert.equal(first.copied, 1);

  const back = await reconnect(server.origin, 'subject-b');
  await back.call('current');
  const next = await back.call('take', { treeKey: shareId, momentKey: scenes[1].momentKey, into: first.key });
  assert.deepEqual(next, { key: first.key, copied: 1, skipped: [] });
  const saved = (await server.workspace('subject-b')).doc.trees;
  assert.deepEqual(saved.map(tree => tree.id), [first.key]);
  assert.deepEqual(saved[0].moments.map(m => [m.visitSource.shareId, m.visitSource.momentId]),
    scenes.map(scene => [shareId, scene.momentKey]));
});
