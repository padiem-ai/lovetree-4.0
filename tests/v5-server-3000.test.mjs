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
    console, crypto: globalThis.crypto, btoa, atob, URL, Error, TypeError, RangeError, JSON, Promise, Date, Math, Array, Object, Set, Map, Number, String,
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
  // 5) 공개 규칙은 그대로: 비공개 트리가 되면 공유 읽기가 막힌다.
  await server.visibilityRepo.set({ productId: 'lovetree', subjectId: 'subject-a', treeId: key, visibility: 'private' });
  assert.equal((await guest.context.fetch('/api/public/shares/' + shareId)).status, 403);
  await server.visibilityRepo.set({ productId: 'lovetree', subjectId: 'subject-a', treeId: key, visibility: 'public' });
  // 6) private 로 되돌리면 다시 빠진다.
  assert.equal((await setPlay(a, play.playId, 'private')).status, 200);
  pub = await readShare(); assert.equal('play' in pub, false);
});
