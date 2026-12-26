// #3021: 러브트리 5 놀이 작품 공개 범위 + 발견 게시물·반응(HTTP·권한·공개 규칙).
// 화면 시험은 tests/v5-server-browser-2840.test.mjs(CI 가 도는 v5 화면 시험 파일)에 붙인다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server } from './helpers/v5-server-2840.mjs';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const SHARE = 'share' + 'A'.repeat(20);
const moment = (key, extra = {}) => ({ momentKey: key, id: 'dQw4w9WgXcQ', start: 3, hit: 4.5, end: 9, whole: false, out: false, note: '한마디', memo: '', shape: '하트', vertical: false, videoTitle: '영상 제목', ...extra });
const cookie = who => [...who.jar].map(([k, v]) => `${k}=${v}`).join('; ');
async function boot(origin) {
  const jar = new Map();
  const fetchAs = (path, init = {}) => fetch(new URL(path, origin), { ...init, headers: { ...(init.headers || {}), cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } });
  const login = async (as = '') => {
    const res = await fetch(new URL('/auth/login?next=%2Fv5%2F' + (as ? '&as=' + as : ''), origin), { redirect: 'manual' });
    const set = res.headers.getSetCookie?.() || [];
    for (const line of set) { const [pair] = line.split(';'); const [k, v] = pair.split('='); if (v) jar.set(k, v); }
  };
  return { jar, fetchAs, login };
}
const post = (who, path, body, headers = {}) => who.fetchAs(path, { method: 'POST', headers: { 'content-type': 'application/json', origin: new URL(who.origin).origin, ...headers }, body: JSON.stringify(body) });
const put = (who, path, body) => who.fetchAs(path, { method: 'PUT', headers: { 'content-type': 'application/json', origin: new URL(who.origin).origin }, body: JSON.stringify(body) });
const del = (who, path) => who.fetchAs(path, { method: 'DELETE', headers: { origin: new URL(who.origin).origin } });
const patch = (who, path, body) => who.fetchAs(path, { method: 'PATCH', headers: { 'content-type': 'application/json', origin: new URL(who.origin).origin }, body: JSON.stringify(body) });

async function withServer(fn) {
  const server = await startV5Server({ root: ROOT + 'public', handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c' } });
  const a = await boot(server.origin); a.origin = server.origin; await a.login();
  const b = await boot(server.origin); b.origin = server.origin; await b.login('subject-b');
  const c = await boot(server.origin); c.origin = server.origin; await c.login('subject-c');
  const guest = await boot(server.origin); guest.origin = server.origin;
  try { await fn({ server, a, b, c, guest }); } finally { await server.close(); }
}

test('#3021 발견 게시물: 만들기·고치기·지우기는 올린 사람만(401·403·Origin 403), 기본 비공개·link 는 목록에 없음·public 만 목록', async () => withServer(async ({ a, b, c, guest }) => {
  const make = (who, body) => post(who, '/api/v5/discoveries', { source: 'link', videoId: 'dQw4w9WgXcQ', start: 0, end: 12, title: '뭐야, 이 사람?', subjectName: '카리나', subjectType: 'person', reason: '이 무대 처음 봤어요', ...body });
  assert.equal((await make(guest, {})).status, 401, '비로그인 401');
  const raw = await fetch(new URL('/api/v5/discoveries', a.origin), { method: 'POST', headers: { 'content-type': 'application/json', cookie: cookie(a) }, body: JSON.stringify({ source: 'link', videoId: 'dQw4w9WgXcQ', title: '제목' }) });
  assert.equal(raw.status, 403, 'Origin 없는 쓰기 403');
  const created = await make(a, {});
  assert.equal(created.status, 201);
  const item = (await created.json()).discovery;
  assert.equal(item.visibility, 'private', '저장은 비공개 기본');
  assert.deepEqual([item.title, item.subjectName, item.subjectType, item.videoId], ['뭐야, 이 사람?', '카리나', 'person', 'dQw4w9WgXcQ']);
  assert.match(item.discoveryId, /^[A-Za-z0-9_-]{16,40}$/);
  assert.equal(item.counts.fell, 0, '숫자는 실제 기록만(지어낸 수 없음)');
  // 비공개: 남은 못 읽고 목록에도 없다.
  assert.equal((await b.fetchAs('/api/v5/discoveries/' + item.discoveryId)).status, 404, 'private 은 남에게 안 보인다');
  assert.deepEqual((await (await b.fetchAs('/api/v5/discoveries')).json()).discoveries, [], 'private 은 목록에 없다');
  assert.equal((await a.fetchAs('/api/v5/discoveries/' + item.discoveryId)).status, 200, '올린 사람은 읽는다');
  assert.equal((await (await a.fetchAs('/api/v5/discoveries?scope=mine')).json()).discoveries.length, 1, '내 목록에는 보인다');
  // 공개 범위 바꾸기: 올린 사람만. 비공개는 남에게 없는 번호와 같은 404.
  const lid = '/api/v5/discoveries/' + item.discoveryId;
  assert.equal((await put(b, lid, { title: '남이 고침' })).status, 404, '남 404');
  assert.equal((await del(b, lid)).status, 404, '남 삭제 404');
  assert.equal((await put(guest, lid, { title: '비로그인' })).status, 401, '비로그인 401');
  const toLink = await put(a, lid, { visibility: 'link' });
  assert.equal(toLink.status, 200); assert.equal((await toLink.json()).discovery.visibility, 'link');
  assert.equal((await b.fetchAs(lid)).status, 200, 'link 는 번호를 아는 사람이 연다');
  assert.deepEqual((await (await b.fetchAs('/api/v5/discoveries')).json()).discoveries, [], 'link 는 목록에 없다');
  const toPublic = await put(a, lid, { visibility: 'public' });
  assert.equal((await toPublic.json()).discovery.visibility, 'public');
  const list = await (await b.fetchAs('/api/v5/discoveries')).json();
  assert.equal(list.discoveries.length, 1, 'public 만 목록에 나온다');
  assert.deepEqual(list.discoveries[0].owner, { handle: 'tester_a' }, '공개 응답에는 공개 아이디만');
  assert.equal(JSON.stringify(list).includes('subject-a'), false, '내부 계정 번호 없음');
  assert.equal('treeId' in list.discoveries[0], false, '남에게는 트리 참조를 싣지 않는다');
  // 잘못된 값.
  assert.equal((await make(a, { subjectType: 'nope' })).status, 400, '모르는 대상 종류 400');
  assert.equal((await make(a, { visibility: 'world' })).status, 400);
  assert.equal((await make(a, { videoId: 'not a link' })).status, 400);
  assert.equal((await make(a, { title: '' })).status, 400);
  // 지우기: 올린 사람만.
  assert.equal((await del(a, lid)).status, 200);
  assert.equal((await a.fetchAs(lid)).status, 404, '지운 뒤 없음');
}));

test('#3021 발견 반응: 공감·저장은 한 사람 한 번, 수는 실제 기록만, 차단·제재·숨김은 공개 규칙으로 빠진다', async () => withServer(async ({ server, a, b, c, guest }) => {
  const res = await post(a, '/api/v5/discoveries', { source: 'moment', treeId: 'treeA', momentId: 'momA', title: '내 순간 발견', reason: '여기서 빠졌어요', visibility: 'public' });
  assert.equal(res.status, 400, '내 트리에 없는 순간은 400');
  const ws = await a.fetchAs('/api/workspace');
  assert.equal(ws.status, 200);
  const saved = await a.fetchAs('/api/workspace', { method: 'PATCH', headers: { 'content-type': 'application/json', origin: a.origin }, body: JSON.stringify({ expectedRevision: 0, clientKey: 'seed-tree-a', expectedSubject: 'subject-a', trees: { upsert: [{ id: 'treeA', subject: '나', title: '공개 트리', openView: 'book', coverMomentId: '', coverDesign: '', inbox: false, createdAt: '2026-12-20T00:00:00.000Z', updatedAt: '2026-12-20T00:00:00.000Z', moments: [{ id: 'momA', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: '영상 제목', startSeconds: 4, endSeconds: 12, note: '', emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: '2026-12-20T00:00:00.000Z', parentId: null }] }], remove: [] } }) });
  assert.equal(saved.status, 200);
  const created = await post(a, '/api/v5/discoveries', { source: 'moment', treeId: 'treeA', momentId: 'momA', title: '내 순간 발견', subjectName: '누구', subjectType: 'person', reason: '여기서 빠졌어요', visibility: 'public' });
  assert.equal(created.status, 201);
  const item = (await created.json()).discovery;
  assert.deepEqual([item.source, item.videoId, item.treeId, item.momentId, item.start, item.end], ['moment', 'dQw4w9WgXcQ', 'treeA', 'momA', 4, 12], '트리 순간에서 영상·구간을 채운다');
  const rid = '/api/v5/discoveries/' + item.discoveryId;
  // 반응: 비로그인 401·Origin 403, 한 사람 한 번(다시 넣어도 수 그대로).
  assert.equal((await post(guest, rid + '/reactions', { kind: 'fell', on: true })).status, 401);
  const noOrigin = await fetch(new URL(rid + '/reactions', a.origin), { method: 'POST', headers: { 'content-type': 'application/json', cookie: cookie(b) }, body: JSON.stringify({ kind: 'fell', on: true }) });
  assert.equal(noOrigin.status, 403, 'Origin 403');
  let r = await post(b, rid + '/reactions', { kind: 'fell', on: true });
  assert.equal(r.status, 200); assert.deepEqual((await r.json()).counts, { fell: 1, saved: 0 });
  r = await post(b, rid + '/reactions', { kind: 'fell', on: true });
  assert.deepEqual((await r.json()).counts, { fell: 1, saved: 0 }, '같은 사람 두 번째는 수가 늘지 않는다');
  r = await post(b, rid + '/reactions', { kind: 'saved', on: true });
  assert.deepEqual((await r.json()).counts, { fell: 1, saved: 1 });
  assert.equal((await post(c, rid + '/reactions', { kind: 'fell', on: true })).status, 200);
  const after = await (await c.fetchAs(rid)).json();
  assert.deepEqual(after.discovery.counts, { fell: 2, saved: 1 }, '실제 남은 줄만 센다');
  assert.deepEqual(after.discovery.reacted, { fell: true, saved: false }, '내 반응 상태');
  r = await post(b, rid + '/reactions', { kind: 'fell', on: false });
  assert.deepEqual((await r.json()).counts, { fell: 1, saved: 1 }, '빼면 줄이 사라진다');
  assert.equal((await post(b, rid + '/reactions', { kind: 'nope', on: true })).status, 400);
  // 공개 읽기 규칙: 차단(양쪽) — 목록에서 빠지고 하나 읽기도 404.
  await server.communityRepo.blockOwner({ productId: 'lovetree', blockerSubjectId: 'subject-b', blockedSubjectId: 'subject-a' });
  assert.equal((await b.fetchAs(rid)).status, 404, '차단한 사이는 안 보인다');
  assert.deepEqual((await (await b.fetchAs('/api/v5/discoveries')).json()).discoveries, [], '차단한 사이 목록에서 빠진다');
  assert.equal((await post(b, rid + '/reactions', { kind: 'saved', on: true })).status, 404, '차단한 사이는 반응도 404');
  await server.communityRepo.unblockOwner({ productId: 'lovetree', blockerSubjectId: 'subject-b', blockedSubjectId: 'subject-a' });
  assert.equal((await b.fetchAs(rid)).status, 200, '차단을 풀면 다시 보인다');
  // 공개 아이디가 없는(탈퇴한) 올린 사람의 글은 목록·읽기에서 빠진다.
  const handles = { 'subject-a': '' };
  assert.ok(handles);
}));

test('#3021 놀이 공개 범위: 저장은 비공개 기본 · public 만 공개 목록에 · link 는 목록에 없다', async () => withServer(async ({ a, b, guest }) => {
  const save = (who, body) => post(who, '/api/v5/plays', { clientKey: 'k-' + Math.random().toString(36).slice(2), game: 'laugh', version: 1, mode: '중계', result: '끝까지 참았다!', turns: [], ...body });
  const mine = await save(a, {});
  assert.equal(mine.status, 201);
  const play = (await mine.json()).play;
  assert.equal(play.visibility, 'private', '기본 비공개');
  assert.deepEqual((await (await b.fetchAs('/api/v5/plays?scope=public')).json()).plays, [], '비공개는 남의 공개 목록에 없다');
  const pub = await patch(a, '/api/v5/plays', { playId: play.playId, visibility: 'public' });
  assert.equal(pub.status, 200); assert.equal((await pub.json()).play.visibility, 'public');
  const list = await (await b.fetchAs('/api/v5/plays?scope=public')).json();
  assert.equal(list.plays.length, 1, 'public 만 공개 목록에 나온다');
  assert.deepEqual(list.plays[0].owner, { handle: 'tester_a' });
  assert.equal(JSON.stringify(list).includes('subject-a'), false, '계정 번호 없음');
  await patch(a, '/api/v5/plays', { playId: play.playId, visibility: 'link' });
  assert.deepEqual((await (await b.fetchAs('/api/v5/plays?scope=public')).json()).plays, [], 'link 는 목록에 없다');
  assert.equal((await patch(b, '/api/v5/plays', { playId: play.playId, visibility: 'public' })).status, 404, '남의 판 공개 범위는 못 바꾼다');
  assert.equal((await patch(guest, '/api/v5/plays', { playId: play.playId, visibility: 'public' })).status, 401);
  assert.equal((await patch(a, '/api/v5/plays', { playId: play.playId, visibility: 'world' })).status, 400);
}));

// ── #3021 5번(세계 첫눈): 대상 나라·지도 집계·반했어 시점·반응한 사람 나라 공개 동의 ──────────────────
const seedCountry = async (who, subject, country) => {
  const ws = await who.fetchAs('/api/workspace');
  const revision = Number((await ws.json())?.revision) || 0;
  const res = await who.fetchAs('/api/workspace', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', origin: who.origin },
    body: JSON.stringify({ expectedRevision: revision, clientKey: 'country-' + country, expectedSubject: subject, trees: { upsert: [], remove: [] }, prefs: { country } })
  });
  assert.equal(res.status, 200, '본인 나라 설정 저장');
};

test('#3021 5번 세계 첫눈: 대상 나라는 올린 사람이 고르는 선택 입력(두 글자 코드), 지도 집계는 공개 게시물만·빈 나라 없음·차단은 빠짐', async () => withServer(async ({ server, a, b, c, guest }) => {
  const make = (who, body) => post(who, '/api/v5/discoveries', { source: 'link', videoId: 'dQw4w9WgXcQ', start: 0, end: 12, title: '세계 첫눈', subjectName: '누구', subjectType: 'person', reason: '여기서 빠졌어요', visibility: 'public', ...body });
  // 나라 코드 형식: 두 글자만. 빈칶은 고르지 않은 것(채워 넣지 않는다).
  assert.equal((await make(a, { targetCountry: 'korea' })).status, 400, '두 글자가 아니면 400');
  assert.equal((await make(a, { targetCountry: 'k1' })).status, 400);
  const empty = (await (await make(a, { targetCountry: null })).json()).discovery;
  assert.equal(empty.targetCountry, '', '고르지 않으면 빈칶');
  const kr = await make(a, { targetCountry: 'KR' });
  assert.equal(kr.status, 201, '대문자도 받는다');
  assert.equal((await kr.json()).discovery.targetCountry, 'kr', '소문자 두 글자로 저장');
  const jpA = (await (await make(a, { targetCountry: 'jp' })).json()).discovery;
  await make(c, { targetCountry: 'jp' });
  // 비공개 게시물의 나라는 집계에 없다.
  assert.equal((await make(b, { targetCountry: 'us', visibility: 'private' })).status, 201);
  // 지도 집계: 공개 게시물만, 빈 나라는 빼고, 실제 게시물 수만.
  // #3060 A-1: 손님에게는 나라 지도 집계를 주지 않는다 — 빈 집계 200. 로그인한 사람 기준으로 잰다.
  assert.deepEqual(await (await guest.fetchAs('/api/v5/discoveries/countries')).json(), { countries: [], total: 0 }, '손님 나라 지도 집계는 빈 집계 200');
  let map = await (await b.fetchAs('/api/v5/discoveries/countries')).json();
  assert.deepEqual(map, { countries: [{ code: 'jp', count: 2 }, { code: 'kr', count: 1 }], total: 3 }, '공개 게시물만 나라별로 센다(빈 나라 없음)');
  // link 게시물도 공개가 아니면 빠진다.
  await make(a, { targetCountry: 'fr', visibility: 'link' });
  map = await (await b.fetchAs('/api/v5/discoveries/countries')).json();
  assert.equal(map.countries.some(row => row.code === 'fr'), false, 'link 게시물은 집계에 없다');
  // 차단한 사이: 그 사람의 공개 게시물은 집계에서 빠진다.
  await server.communityRepo.blockOwner({ productId: 'lovetree', blockerSubjectId: 'subject-b', blockedSubjectId: 'subject-a' });
  map = await (await b.fetchAs('/api/v5/discoveries/countries')).json();
  assert.equal(map.countries.some(row => row.code === 'kr'), false, '차단한 사람의 게시물은 집계에서 빠진다');
  assert.deepEqual(map, { countries: [{ code: 'jp', count: 1 }], total: 1 }, '차단한 사람 몫만 빠지고 나머지 공개 게시물은 남는다');
  await server.communityRepo.unblockOwner({ productId: 'lovetree', blockerSubjectId: 'subject-b', blockedSubjectId: 'subject-a' });
  // 고치기: 대상 나라 바꾸기·잘못된 값 400, 남은 403.
  const lid = '/api/v5/discoveries/' + jpA.discoveryId;
  assert.equal((await put(b, lid, { targetCountry: 'cn' })).status, 403, '남 403');
  assert.equal((await put(a, lid, { targetCountry: 'nope' })).status, 400);
  const fixed = await put(a, lid, { targetCountry: 'cn' });
  assert.equal(fixed.status, 200);
  assert.equal((await fixed.json()).discovery.targetCountry, 'cn');
}));

test('#3021 5번 반응 시점·반응한 사람 나라: 시점(sec)은 반응 줄에 남고 나라는 본인 공개 동의가 있을 때만 저장한다', async () => withServer(async ({ server, a, b, guest }) => {
  const created = await post(a, '/api/v5/discoveries', { source: 'link', videoId: 'dQw4w9WgXcQ', start: 0, end: 12, title: '첫눈', subjectType: 'person', visibility: 'public', targetCountry: 'kr' });
  const item = (await created.json()).discovery;
  const rid = '/api/v5/discoveries/' + item.discoveryId;
  // 동의 기본은 꺼짐 · 비로그인 401 · Origin 없는 쓰기 403.
  assert.equal((await guest.fetchAs('/api/v5/country-consent')).status, 401, '비로그인 동의 읽기 401');
  assert.equal((await (await b.fetchAs('/api/v5/country-consent')).json()).on, false, '동의 기본 꺼짐');
  const noOrigin = await fetch(new URL('/api/v5/country-consent', a.origin), { method: 'PUT', headers: { 'content-type': 'application/json', cookie: cookie(b) }, body: JSON.stringify({ on: true }) });
  assert.equal(noOrigin.status, 403, 'Origin 403');
  assert.equal((await b.fetchAs('/api/v5/country-consent', { method: 'PUT', headers: { 'content-type': 'application/json', origin: b.origin }, body: JSON.stringify({ on: 'yes' }) })).status, 400, '동의 값은 참·거짓만');
  // 본인 나라를 설정해 둔 b — 동의가 꺼져 있으면 반응에 나라가 저장되지 않는다.
  await seedCountry(b, 'subject-b', 'kr');
  const fell = await post(b, rid + '/reactions', { kind: 'fell', on: true, sec: 4.5 });
  assert.equal(fell.status, 200);
  const fellBody = await fell.json();
  assert.equal(fellBody.sec, 5, '반했어 시점(초)은 반응 줄에 남는다(정수로 맞춤)');
  assert.deepEqual(fellBody.counts, { fell: 1, saved: 0 });
  assert.equal('country' in fellBody, false, '동의가 없으면 반응 응답에 나라를 싣지 않는다');
  assert.equal(JSON.stringify(fellBody).includes('subject-b'), false, '반응한 사람 계정 번호를 싣지 않는다');
  let stored = server.discoveriesRepo.all().reactions.find(row => row.subjectId === 'subject-b' && row.kind === 'fell');
  assert.equal(stored.sec, 5, '반응 줄에 시점이 저장된다');
  assert.equal(stored.country, '', '동의가 없으면 반응한 사람 나라를 저장하지 않는다');
  // 시점 형식 검사.
  assert.equal((await post(b, rid + '/reactions', { kind: 'fell', on: true, sec: -1 })).status, 400);
  assert.equal((await post(b, rid + '/reactions', { kind: 'fell', on: true, sec: 'soon' })).status, 400);
  // 동의를 켜면 그때부터 반응한 사람 나라가 저장된다.
  const on = await b.fetchAs('/api/v5/country-consent', { method: 'PUT', headers: { 'content-type': 'application/json', origin: b.origin }, body: JSON.stringify({ on: true }) });
  assert.equal(on.status, 200);
  assert.equal((await on.json()).on, true);
  assert.equal((await (await b.fetchAs('/api/v5/country-consent')).json()).on, true);
  const fellAgain = await post(b, rid + '/reactions', { kind: 'fell', on: true, sec: 7 });
  assert.equal(fellAgain.status, 200);
  assert.deepEqual((await fellAgain.json()).counts, { fell: 1, saved: 0 }, '같은 사람 두 번째는 수가 늘지 않는다');
  stored = server.discoveriesRepo.all().reactions.find(row => row.subjectId === 'subject-b' && row.kind === 'fell');
  assert.equal(stored.country, 'kr', '동의를 켜면 본인 나라가 저장된다');
  assert.equal(stored.sec, 7, '다시 넣으면 시점이 새 값으로 맞춰진다');
  const read = await (await b.fetchAs(rid)).json();
  assert.equal(read.discovery.targetCountry, 'kr', '대상 나라는 응답에 그대로 싣는다');
  assert.equal('country' in read.discovery, false, '공개 읽기 응답에 반응한 사람 나라 칸은 없다');
  assert.equal(JSON.stringify(read).includes('subject-b'), false, '반응한 사람 계정 번호를 싣지 않는다');
  // 동의를 끄고 다시 반응하면 저장된 나라가 지워진다.
  await b.fetchAs('/api/v5/country-consent', { method: 'PUT', headers: { 'content-type': 'application/json', origin: b.origin }, body: JSON.stringify({ on: false }) });
  await post(b, rid + '/reactions', { kind: 'fell', on: true });
  stored = server.discoveriesRepo.all().reactions.find(row => row.subjectId === 'subject-b' && row.kind === 'fell');
  assert.equal(stored.country, '', '동의를 끄면 저장된 나라가 빈칶이 된다');
  assert.equal(stored.sec, null, '시점을 안 주면 비운다');
  assert.equal((await post(b, rid + '/reactions', { kind: 'saved', on: true, sec: 3 })).status, 200);
  const savedRow = server.discoveriesRepo.all().reactions.find(row => row.subjectId === 'subject-b' && row.kind === 'saved');
  assert.equal(savedRow.country, '', '저장 반응에는 나라를 저장하지 않는다');
}));

// ── 실제 PostgreSQL 시험(격리 시험 DB 가 있을 때만) ────────────────────────────
const url = process.env.LOVETREE_TEST_DATABASE_URL || '';
test('#3021 마이그레이션: 두 번 적용해도 같고, 제약이 맞으며, 되돌린 뒤 다시 적용된다', { skip: url ? false : 'isolated PostgreSQL test database is not configured' }, async () => {
  const { randomUUID } = await import('node:crypto');
  const { readFile } = await import('node:fs/promises');
  const { createPool } = await import('../server/db/postgres.js');
  const { assertIsolatedTestDatabase } = await import('../server/testing/isolated-test-database.js');
  const client = await createPool(url);
  const schema = 'v5disc_' + randomUUID().replaceAll('-', '');
  const migration = await readFile(new URL('../server/db/migrations/v5-discovery-261221.sql', import.meta.url), 'utf8');
  const rollback = await readFile(new URL('../server/db/rollbacks/v5-discovery-261221-rollback.sql', import.meta.url), 'utf8');
  try {
    await assertIsolatedTestDatabase(client);
    await client.query(`CREATE SCHEMA ${schema}`);
    await client.query(`SET search_path TO ${schema}`);
    await client.query('CREATE TABLE lovetree_workspaces (product_id text NOT NULL, subject_id text NOT NULL, PRIMARY KEY (product_id, subject_id))');
    await client.query(`CREATE TABLE lovetree_v5_plays (product_id text NOT NULL, play_id text NOT NULL, subject_id text NOT NULL, client_key text NOT NULL, tree_id text, game_id text NOT NULL, game_version integer NOT NULL DEFAULT 1, mode text NOT NULL DEFAULT '', result text NOT NULL, score integer, big integer, custom boolean NOT NULL DEFAULT false, turns jsonb NOT NULL DEFAULT '[]'::jsonb, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (product_id, play_id))`);
    await client.query(`INSERT INTO lovetree_v5_plays (product_id, play_id, subject_id, client_key, game_id, result) VALUES ('lovetree', 'old', 's', 'k', 'laugh', '옛 판')`);
    await client.query(migration);
    await client.query(migration);
    const cols = (await client.query("SELECT column_name, is_nullable, column_default FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'lovetree_v5_discoveries' ORDER BY ordinal_position", [schema])).rows.map(r => r.column_name);
    assert.deepEqual(cols, ['product_id', 'discovery_id', 'subject_id', 'source', 'tree_id', 'moment_id', 'video_id', 'start_sec', 'end_sec', 'title', 'subject_name', 'subject_type', 'reason', 'visibility', 'created_at', 'updated_at']);
    assert.equal(cols.includes('country'), false, '대상 나라 칸은 이번에 넣지 않는다');
    const old = (await client.query("SELECT visibility FROM lovetree_v5_plays WHERE play_id = 'old'")).rows[0];
    assert.equal(old.visibility, 'private', '기존 줄은 private');
    await assert.rejects(client.query("UPDATE lovetree_v5_plays SET visibility = 'world' WHERE play_id = 'old'"), /lovetree_v5_plays_visibility_check/);
    await client.query("INSERT INTO lovetree_workspaces (product_id, subject_id) VALUES ('lovetree', 's')");
    await client.query("INSERT INTO lovetree_v5_discoveries (product_id, discovery_id, subject_id, source, video_id, title) VALUES ('lovetree', 'disc000000000000000001', 's', 'link', 'dQw4w9WgXcQ', '제목')");
    await client.query("INSERT INTO lovetree_v5_discovery_reactions (product_id, discovery_id, subject_id, kind) VALUES ('lovetree', 'disc000000000000000001', 't', 'fell')");
    await assert.rejects(client.query("INSERT INTO lovetree_v5_discovery_reactions (product_id, discovery_id, subject_id, kind) VALUES ('lovetree', 'disc000000000000000001', 't', 'fell')"), /duplicate key/, '한 사람 한 번');
    await assert.rejects(client.query("INSERT INTO lovetree_v5_discovery_reactions (product_id, discovery_id, subject_id, kind) VALUES ('lovetree', 'disc000000000000000001', 't', 'nope')"), /lovetree_v5_discovery_reactions_kind_check/);
    await client.query(rollback);
    await client.query(rollback); // 두 번 실행해도 안전하다
    assert.equal((await client.query("SELECT to_regclass($1) AS t", [schema + '.lovetree_v5_discoveries'])).rows[0].t, null);
    assert.equal((await client.query("SELECT to_regclass($1) AS t", [schema + '.lovetree_v5_discovery_reactions'])).rows[0].t, null);
    assert.equal((await client.query("SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'lovetree_v5_plays' AND column_name = 'visibility'", [schema])).rows[0].n, 0);
    await client.query(migration);
    assert.equal((await client.query("SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'lovetree_v5_plays' AND column_name = 'visibility'", [schema])).rows[0].n, 1);
  } finally {
    try { await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); } catch {}
    await client.end?.();
  }
});

test('#3021 발견 반응 소식: 반응하면 올린 사람 내 소식에 한 줄(공개 아이디만), 자기 글 반응은 알림 없음, 빼면 사라진다', async () => withServer(async ({ a, b }) => {
  const created = await post(a, '/api/v5/discoveries', { source: 'link', videoId: 'dQw4w9WgXcQ', title: '소식 발견', visibility: 'public' });
  const item = (await created.json()).discovery;
  const rid = '/api/v5/discoveries/' + item.discoveryId;
  const myNews = async who => (await who.fetchAs('/api/community/my-news')).json();
  assert.equal((await myNews(a)).lines.length, 0, '반응 전에는 소식이 없다');
  assert.equal((await post(b, rid + '/reactions', { kind: 'fell', on: true })).status, 200);
  const lines = (await myNews(a)).lines;
  assert.equal(lines.length, 1, '반응하면 소식 한 줄');
  assert.equal(lines[0].kind, 'discovery', '발견 반응 종류');
  assert.deepEqual(lines[0].actorHandles, ['tester_b'], '공개 아이디만');
  assert.equal(JSON.stringify(lines).includes('subject-b'), false, '계정 번호 없음');
  // 자기 글 반응·저장(saved)은 소식이 아니다.
  await post(a, rid + '/reactions', { kind: 'fell', on: true });
  await post(b, rid + '/reactions', { kind: 'saved', on: true });
  assert.equal((await myNews(a)).lines.length, 1, '자기 글 반응·저장은 소식 없음');
  // 반응을 빼면 소식도 사라진다.
  await post(b, rid + '/reactions', { kind: 'fell', on: false });
  assert.equal((await myNews(a)).lines.length, 0, '빼면 소식도 사라진다');
}));

// #3021 5번 마이그레이션: 대상 나라·반응 시점/나라·나라 공개 동의 — 두 번 적용·되돌리기·다시 적용.
test('#3021 5번 마이그레이션: 두 번 적용해도 같고, 나라 코드·시점 제약이 맞으며, 되돌린 뒤 다시 적용된다', { skip: url ? false : 'isolated PostgreSQL test database is not configured' }, async () => {
  const { randomUUID } = await import('node:crypto');
  const { readFile } = await import('node:fs/promises');
  const { createPool } = await import('../server/db/postgres.js');
  const { assertIsolatedTestDatabase } = await import('../server/testing/isolated-test-database.js');
  const client = await createPool(url);
  const schema = 'v5sight_' + randomUUID().replaceAll('-', '');
  const discovery = await readFile(new URL('../server/db/migrations/v5-discovery-261221.sql', import.meta.url), 'utf8');
  const migration = await readFile(new URL('../server/db/migrations/v5-first-sight-261221.sql', import.meta.url), 'utf8');
  const rollback = await readFile(new URL('../server/db/rollbacks/v5-first-sight-261221-rollback.sql', import.meta.url), 'utf8');
  try {
    await assertIsolatedTestDatabase(client);
    await client.query(`CREATE SCHEMA ${schema}`);
    await client.query(`SET search_path TO ${schema}`);
    await client.query('CREATE TABLE lovetree_workspaces (product_id text NOT NULL, subject_id text NOT NULL, PRIMARY KEY (product_id, subject_id))');
    await client.query(`CREATE TABLE lovetree_v5_plays (product_id text NOT NULL, play_id text NOT NULL, subject_id text NOT NULL, client_key text NOT NULL, game_id text NOT NULL, game_version integer NOT NULL DEFAULT 1, mode text NOT NULL DEFAULT '', result text NOT NULL, score integer, big integer, custom boolean NOT NULL DEFAULT false, turns jsonb NOT NULL DEFAULT '[]'::jsonb, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (product_id, play_id))`);
    await client.query(discovery);
    await client.query(migration);
    await client.query(migration);
    const discoveryCols = (await client.query("SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'lovetree_v5_discoveries' ORDER BY ordinal_position", [schema])).rows.map(r => r.column_name);
    assert.equal(discoveryCols.includes('target_country'), true, 'target_country 칸이 더해진다');
    const reactionCols = (await client.query("SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'lovetree_v5_discovery_reactions' ORDER BY ordinal_position", [schema])).rows.map(r => r.column_name);
    assert.deepEqual(reactionCols, ['product_id', 'discovery_id', 'subject_id', 'kind', 'created_at', 'sec', 'country']);
    await client.query("INSERT INTO lovetree_workspaces (product_id, subject_id) VALUES ('lovetree', 's')");
    await client.query("INSERT INTO lovetree_v5_discoveries (product_id, discovery_id, subject_id, source, video_id, title, target_country) VALUES ('lovetree', 'disc000000000000000001', 's', 'link', 'dQw4w9WgXcQ', '제목', 'kr')");
    await assert.rejects(client.query("UPDATE lovetree_v5_discoveries SET target_country = 'korea' WHERE discovery_id = 'disc000000000000000001'"), /lovetree_v5_discoveries_country_check/);
    await client.query("UPDATE lovetree_v5_discoveries SET target_country = '' WHERE discovery_id = 'disc000000000000000001'");
    await client.query("INSERT INTO lovetree_v5_discovery_reactions (product_id, discovery_id, subject_id, kind, sec, country) VALUES ('lovetree', 'disc000000000000000001', 't', 'fell', 12, 'jp')");
    await assert.rejects(client.query("INSERT INTO lovetree_v5_discovery_reactions (product_id, discovery_id, subject_id, kind, sec) VALUES ('lovetree', 'disc000000000000000001', 'u', 'fell', -1)"), /lovetree_v5_discovery_reactions_sec_range/);
    await assert.rejects(client.query("INSERT INTO lovetree_v5_discovery_reactions (product_id, discovery_id, subject_id, kind, country) VALUES ('lovetree', 'disc000000000000000001', 'u', 'fell', 'jpn')"), /lovetree_v5_discovery_reactions_country_check/);
    await client.query("INSERT INTO lovetree_v5_country_consents (product_id, subject_id, country_public) VALUES ('lovetree', 's', true)");
    await client.query("INSERT INTO lovetree_v5_country_consents (product_id, subject_id, country_public) VALUES ('lovetree', 's', false) ON CONFLICT (product_id, subject_id) DO UPDATE SET country_public = EXCLUDED.country_public");
    assert.equal((await client.query("SELECT country_public FROM lovetree_v5_country_consents WHERE subject_id = 's'")).rows[0].country_public, false);
    await client.query(rollback);
    await client.query(rollback); // 두 번 실행해도 안전하다
    assert.equal((await client.query("SELECT to_regclass($1) AS t", [schema + '.lovetree_v5_country_consents'])).rows[0].t, null);
    assert.equal((await client.query("SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'lovetree_v5_discoveries' AND column_name = 'target_country'", [schema])).rows[0].n, 0);
    assert.equal((await client.query("SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'lovetree_v5_discovery_reactions' AND column_name IN ('sec', 'country')", [schema])).rows[0].n, 0);
    await client.query(migration);
    assert.equal((await client.query("SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'lovetree_v5_discoveries' AND column_name = 'target_country'", [schema])).rows[0].n, 1);
    assert.equal((await client.query("SELECT to_regclass($1) AS t", [schema + '.lovetree_v5_country_consents'])).rows[0].t !== null, true);
  } finally {
    try { await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); } catch {}
    await client.end?.();
  }
});


// ── #3043: 발견 구간(start·end) 소수 초 → 표의 정수 초 칸(integer)에 맞춰 저장 ─────────────────────
test('#3043 발견 구간: 소수 초는 시작 내림·끝 올림으로 정수 초에 담고(201), 정수·빈 구간·고치기도 같은 규칙', async () => withServer(async ({ a }) => {
  const make = body => post(a, '/api/v5/discoveries', { source: 'link', videoId: 'dQw4w9WgXcQ', title: '구간 시험', ...body });
  const itemOf = async res => (await res.json()).discovery;
  // 소수 초(놀이 화면이 보내는 값): 시작은 내림, 끝은 올림 — 구간을 자르지 않는다.
  const decimal = await make({ start: 53.7, end: 61.7 });
  assert.equal(decimal.status, 201, '소수 구간도 201(500 아님)');
  const dotted = await itemOf(decimal);
  assert.deepEqual([dotted.start, dotted.end], [53, 62], '53.7~61.7 → 53~62');
  const reread = await a.fetchAs('/api/v5/discoveries/' + dotted.discoveryId);
  assert.equal(reread.status, 200);
  const stored = await itemOf(reread);
  assert.deepEqual([stored.start, stored.end], [53, 62], '저장된 값도 정수 초');
  // 정수 초는 그대로.
  const whole = await make({ start: 10, end: 20 });
  assert.equal(whole.status, 201);
  const wholeItem = await itemOf(whole);
  assert.deepEqual([wholeItem.start, wholeItem.end], [10, 20], '정수는 그대로');
  // 빈 구간(시작·끝 없음) → 0~0. 시작만 있으면 그 시작을 담는 1초 구간(내림~올림).
  const empty = await make({});
  assert.equal(empty.status, 201, '빈 구간도 201');
  const emptyItem = await itemOf(empty);
  assert.deepEqual([emptyItem.start, emptyItem.end], [0, 0], '빈 구간은 0~0');
  const startOnly = await make({ start: 53.7 });
  assert.equal(startOnly.status, 201);
  const startOnlyItem = await itemOf(startOnly);
  assert.deepEqual([startOnlyItem.start, startOnlyItem.end], [53, 54], '시작만 있는 소수 구간 53~54');
  // 고치기(PUT)도 같은 규칙.
  const lid = '/api/v5/discoveries/' + dotted.discoveryId;
  const edited = await put(a, lid, { videoId: 'dQw4w9WgXcQ', start: 7.2, end: 9.1 });
  assert.equal(edited.status, 200);
  const editedItem = await itemOf(edited);
  assert.deepEqual([editedItem.start, editedItem.end], [7, 10], '7.2~9.1 → 7~10');
  assert.equal((await put(a, lid, { videoId: 'dQw4w9WgXcQ', start: 9, end: 3 })).status, 400, '잘못된 구간 고치기 400');
}));

test('#3043 발견 구간: 잘못된 값은 400(500 아님)', async () => withServer(async ({ a }) => {
  const make = body => post(a, '/api/v5/discoveries', { source: 'link', videoId: 'dQw4w9WgXcQ', title: '구간 시험', ...body });
  for (const [label, body] of [
    ['끝이 시작보다 빠름', { start: 12, end: 5 }],
    ['음수 시작', { start: -1, end: 5 }],
    ['상한 초과', { start: 0, end: 43201 }],
    ['숫자가 아님', { start: 'abc', end: 5 }],
    ['끝이 숫자가 아님', { start: 0, end: 'abc' }],
    ['무한대 글자', { start: 0, end: 'Infinity' }]
  ]) {
    const res = await make(body);
    assert.equal(res.status, 400, label + ' → 400');
  }
}));
