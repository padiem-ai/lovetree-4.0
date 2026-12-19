// #2840 (2 연결): 러브트리 5 의 4.x 서버 연결층(public/v5/server-api.js)을 실제 서버 코드에 붙여 돌린다.
// 화면 없이 연결층만: 같은 계정이면 4.1 과 5 가 같은 워크스페이스를 읽고, 5 가 쓴 트리가 4.1 검사를 통과하는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { register } from 'node:module';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startV5Server } from './helpers/v5-server-2840.mjs';
import { validateState, createTree } from '../public/v41/domain.mjs';
import { createMemoryV5PlaysRepo } from '../server/testing/memory-v5-play-repo.js';
import { createV5PlayService, V5_SOLO_GAMES } from '../server/v5-play-service.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PUBLIC = pathToFileURL(ROOT + 'public').href;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s,c,n){if(s.startsWith('/v41/'))return {url:${JSON.stringify(PUBLIC)}+s,shortCircuit:true};return n(s,c)}`));

const SHARE = 'shareAAAAAAAAAAAAAAAAAAAA1';
const VIDEO = 'dQw4w9WgXcQ';
const moment = (key, start = 3, end = 9, extra = {}) => ({ momentKey: key, id: VIDEO, start, hit: start + 1.5, end, whole: false, out: false, note: '한마디', memo: '', shape: '하트', vertical: false, videoTitle: '영상 제목', ...extra });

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
      const res = await fetch(new URL(url, origin), { ...init, redirect: 'manual', headers: { ...(init.headers || {}), cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } });
      for (const line of res.headers.getSetCookie()) { const [pair] = line.split(';'); const [k, v] = pair.split('='); if (v) jar.set(k, v); else jar.delete(k); }
      return res;
    }
  });
  for (const file of ['sample-api.js', 'server-api.js']) {
    vm.runInContext(await readFile(ROOT + 'public/v5/' + file, 'utf8'), context, { filename: file, importModuleDynamically: vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER });
  }
  const api = vm.runInContext('ServerApi', context);
  const login = async (as = '') => { const res = await context.fetch('/auth/login?next=%2Fv5%2F' + (as ? '&as=' + encodeURIComponent(as) : '')); assert.equal(res.status, 302); };
  return { api, context, jar, assigned, login, // 다른 실행 공간(vm)의 배열·객체라 비교 전에 이쪽 값으로 옮긴다.
  call: async (m, d) => { const v = await api.call(m, d); return v === undefined ? v : JSON.parse(JSON.stringify(v)); } };
}

test('#2840 2 연결: 서버가 없으면(미리 보기) 샘플 층을 쓰고, 4.x 가 JSON 으로 답하면 서버 층을 쓴다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const b = await boot(server.origin);
  assert.equal(await b.api.probe(), true);
  assert.equal(b.api.mode(), 'server');
  assert.equal(await b.call('current'), null, '로그인 전에는 사람이 없다');
  assert.deepEqual(await b.call('list'), []);
  // 로그인은 4.x 로그인 주소로 보낸다(next 는 /v5/ 만). 별명은 받지 않는다.
  void b.call('enter', { name: '별명' });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(b.assigned, ['/auth/login?next=%2Fv5%2F']);
  assert.equal(b.context.sessionStorage.getItem('lt5.next'), '/v5/space');

  const none = await boot('http://127.0.0.1:9');
  assert.equal(await none.api.probe(), false);
  assert.equal(none.api.mode(), 'none');
});

test('#2840 2 연결: 5 에서 심은 트리가 4.1 형식으로 저장되고, 같은 계정의 4.1 워크스페이스에 그대로 보인다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const b = await boot(server.origin);
  await b.login();
  const me = await b.call('current');
  assert.equal(me.name, 'tester_a');

  const { key } = await b.call('save', { tree: { name: '봄 노래', skin: 'mind', moments: [moment('aaaaaaaaaaa'), moment('bbbbbbbbbbb', 10.25, 20.5)] } });
  const row = await server.workspace('subject-a');
  assert.ok(row, '서버 워크스페이스에 저장됐다');
  assert.doesNotThrow(() => validateState(row.doc), '4.1 검사를 그대로 통과한다');
  const tree = row.doc.trees.find((x) => x.id === key);
  assert.equal(tree.title, '봄 노래');
  assert.deepEqual(tree.moments.map((m) => [m.id, m.parentId, m.url, m.startSeconds, m.endSeconds, m.note]), [
    ['aaaaaaaaaaa', null, `https://www.youtube.com/watch?v=${VIDEO}`, 3, 9, '한마디'],
    ['bbbbbbbbbbb', 'aaaaaaaaaaa', `https://www.youtube.com/watch?v=${VIDEO}`, 10, 21, '한마디']
  ]);

  // 다시 읽으면 5 모양으로: 이 기기에 둔 소수점 구간·멈춤 지점·모양이 붙는다.
  const [mine] = await b.call('list');
  assert.equal(mine.key, key);
  assert.equal(mine.mine, true);
  assert.deepEqual(mine.moments.map((m) => [m.momentKey, m.start, m.hit, m.end, m.shape]), [['aaaaaaaaaaa', 3, 4.5, 9, '하트'], ['bbbbbbbbbbb', 10.25, 11.75, 20.5, '하트']]);

  // 다른 기기(이 기기 값이 없는 곳)에서는 4.x 값만으로도 열린다.
  const other = await boot(server.origin);
  await other.login();
  await other.call('current');
  const [seen] = await other.call('list');
  assert.deepEqual(seen.moments.map((m) => [m.start, m.hit, m.end]), [[3, 3, 9], [10, 10, 21]]);
});

test('#2840 2 연결: 4.1 에서 만든 트리에 5 가 순간을 더해도 4.1 만의 값(가지·감정·유튜브 아닌 순간)은 그대로 남는다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  // 4.1 이 먼저 트리 하나를 저장해 둔다(같은 계정).
  const b = await boot(server.origin);
  await b.login();
  const tree41 = createTree({ subject: '고양이', url: `https://www.youtube.com/watch?v=${VIDEO}`, note: '첫 만남', emotion: '설렘', date: '2026-12-01' }, '2026-12-01T00:00:00.000Z');
  const root = tree41.moments[0];
  tree41.moments.push(
    { ...root, id: 'side-branch', parentId: root.id, url: 'https://vimeo.com/123456', title: '비메오', note: '', createdAt: '2026-12-02T00:00:00.000Z' },
    { ...root, id: 'yt-child', parentId: root.id, url: `https://youtu.be/${VIDEO}`, title: '둘째', note: '둘째', startSeconds: 5, endSeconds: 8, createdAt: '2026-12-03T00:00:00.000Z' }
  );
  const first = await b.context.fetch('/api/workspace?features=bound-writes', {});
  const ws = await first.json();
  const put = await b.context.fetch('/api/workspace', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ state: { version: 1, trees: [tree41], prefs: {} }, expectedRevision: ws.revision, clientKey: 'v41-seed', expectedSubject: ws.subject }) });
  assert.equal(put.status, 200);

  await b.call('current');
  const [view] = await b.call('list');
  assert.deepEqual(view.moments.map((m) => m.momentKey), [root.id, 'yt-child'], '유튜브가 아닌 순간은 5 에 보이지 않는다');
  await b.call('add', { treeKey: tree41.id, moments: [moment('ccccccccccc')] });
  await b.call('change', { treeKey: tree41.id, momentKey: 'yt-child', change: { note: '고친 한마디' } });

  const after = (await server.workspace('subject-a')).doc;
  assert.doesNotThrow(() => validateState(after));
  const saved = after.trees.find((x) => x.id === tree41.id);
  const byId = new Map(saved.moments.map((m) => [m.id, m]));
  assert.equal(byId.get(root.id).emotion, '설렘');
  assert.equal(byId.get('side-branch').url, 'https://vimeo.com/123456', '유튜브 아닌 순간이 남는다');
  assert.equal(byId.get('side-branch').parentId, root.id, '가지가 그대로다');
  assert.equal(byId.get('yt-child').parentId, root.id);
  assert.equal(byId.get('yt-child').note, '고친 한마디');
  assert.equal(byId.get('yt-child').url, `https://youtu.be/${VIDEO}`, '옛 주소 모양을 지킨다');
  assert.equal(byId.get('ccccccccccc').parentId, 'yt-child', '새 순간은 마지막 순간에 이어진다');

  // 지우기: 아이가 있는 순간을 지우면 아이는 그 위로 올라간다. 시작 순간은 하나다.
  await b.call('remove', { treeKey: tree41.id, momentKey: 'yt-child' });
  const gone = (await server.workspace('subject-a')).doc.trees.find((x) => x.id === tree41.id);
  assert.doesNotThrow(() => validateState({ version: 1, trees: [gone], prefs: {} }));
  assert.equal(gone.moments.find((m) => m.id === 'ccccccccccc').parentId, root.id);
  assert.equal(gone.moments.filter((m) => m.parentId === null).length, 1);
});

test('#2840 2 연결: 남이 쓴 저장(4.1)과 겹치면 새로 읽어 한 번 더 하고, 남의 트리는 고칠 수 없다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public', shares: { [SHARE]: { share: { id: SHARE, entryMomentId: 'p1', view: 'book', owner: { handle: 'tester_b' } }, tree: { ...createTree({ subject: '공개 트리', url: `https://www.youtube.com/watch?v=${VIDEO}`, note: '' }, '2026-12-01T00:00:00.000Z'), id: SHARE } } } });
  t.after(() => server.close());
  const a = await boot(server.origin); await a.login(); await a.call('current');
  const b = await boot(server.origin); await b.login(); await b.call('current');
  const { key } = await a.call('save', { tree: { name: '하나', moments: [moment('aaaaaaaaaaa')] } });
  await b.call('list');
  await a.call('rename', { treeKey: key, name: '둘' });
  // b 는 옛 판(revision)을 들고 있다. 그래도 한 번 다시 읽고 저장한다.
  await b.call('add', { treeKey: key, moments: [moment('bbbbbbbbbbb')] });
  const saved = (await server.workspace('subject-a')).doc.trees.find((x) => x.id === key);
  assert.equal(saved.title, '둘');
  assert.equal(saved.moments.length, 2);

  // 공개 링크로 연 남의 트리: 보이지만 내 것이 아니고, 고치면 거절된다.
  const theirs = await a.call('tree', { treeKey: SHARE });
  assert.equal(theirs.mine, false);
  assert.equal(theirs.who, 'tester_b');
  await assert.rejects(a.call('rename', { treeKey: SHARE, name: '내 것' }), /404/);
  // 반응 연결 뒤: 공개 주소가 실제 공개 트리가 아니면 404다(연결 전에는 모두 501이었다).
  await assert.rejects(a.call('comment', { treeKey: SHARE, momentKey: 'x', text: 'hi' }), /404/);
});

test('#2840 2 연결: 둘러보기는 서버가 준 공개 순간만 보이고, 내 비공개 트리는 섞이지 않는다', async (t) => {
  const items = [
    { id: 'm1', videoId: VIDEO, shareId: SHARE, treeTitle: '공개 트리', title: '첫 영상', note: '좋아', startSeconds: 4, endSeconds: 12, owner: { handle: 'tester_b' } },
    { id: 'm2', videoId: VIDEO, shareId: SHARE, treeTitle: '공개 트리', title: '둘째 영상', note: '' },
    { id: 'bad', videoId: 'tiktok-1', shareId: SHARE, treeTitle: '공개 트리' }
  ];
  const server = await startV5Server({ root: ROOT + 'public', moments: items });
  t.after(() => server.close());
  const a = await boot(server.origin); await a.login(); await a.call('current');
  await a.call('save', { tree: { name: '나만 보는 트리', moments: [moment('aaaaaaaaaaa')] } });
  const got = await a.call('browse');
  assert.deepEqual(got.trees.map((x) => [x.key, x.name, x.mine, x.moments.length]), [[SHARE, '공개 트리', false, 2]]);
  assert.deepEqual(got.trees[0].moments.map((m) => [m.start, m.end, m.whole]), [[4, 12, false], [0, 0, true]]);

  // 로그아웃하면 사람도, 내 트리 목록도 없다.
  await a.call('leave');
  assert.equal(await a.call('list').then((v) => v.length), 0);
  const fresh = await boot(server.origin);
  assert.equal(await fresh.call('current'), null);
});

test('#2840 2 연결: 둘러보기 트리 순서와 범위는 4.x 사람 목록(#2828)이 정하고, 목록에 없는 트리는 빠진다', async (t) => {
  const B = 'shareBBBBBBBBBBBBBBBBBBBB2', C = 'shareCCCCCCCCCCCCCCCCCCCC3';
  const items = [
    { id: 'a1', videoId: VIDEO, shareId: SHARE, treeTitle: '옛 이름', title: '가', startSeconds: 1, endSeconds: 5, owner: { handle: 'tester_b' } },
    // 같은 사람의 둘째 트리: 사람 목록은 사람당 한 장이라 고르지 않았다.
    { id: 'b1', videoId: VIDEO, shareId: B, treeTitle: '둘째 트리', title: '나', owner: { handle: 'tester_b' } },
    // 공개 순간 첫 쪽에는 없고, 사람 카드로만 나온 트리 — 그 트리의 순간만 따로 묻는다.
    { id: 'c1', videoId: VIDEO, shareId: C, treeTitle: '새 사람 트리', title: '다', startSeconds: 2, endSeconds: 8, owner: { handle: 'tester_c' }, feedHidden: true }
  ];
  const people = [
    { owner: { handle: 'tester_c', aiTester: false }, bio: null, fresh: true, card: { shareId: C, title: '새 사람 트리', owner: { handle: 'tester_c' } } },
    { owner: { handle: 'tester_b', aiTester: false }, bio: null, fresh: false, card: { shareId: SHARE, title: '공개 트리', owner: { handle: 'tester_b' } } }
  ];
  const server = await startV5Server({ root: ROOT + 'public', moments: items, people });
  t.after(() => server.close());
  const guest = await boot(server.origin);
  const got = await guest.call('browse');
  assert.deepEqual(got.trees.map((x) => [x.key, x.name, x.who, x.moments.length]), [[C, '새 사람 트리', 'tester_c', 1], [SHARE, '공개 트리', 'tester_b', 1]]);
  assert.deepEqual(server.calls.filter((c) => c.path === '/api/public/moments' && c.shareId).map((c) => c.shareId), [C]);
});

// #2840 2-2: 반응(댓글·마음)·팔로우 — 4.1 과 같은 공개 경로를 쓰고, 서로의 글이 양쪽에 보이며, 새 접속에도 남는다.
test('#2840 반응 연결: 댓글 쓰기·지우기, 마음 켜고 끄기, 팔로우가 4.1 서버에 남고 새로고침(새 접속) 뒤에도 그대로다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const a = await boot(server.origin); await a.login(); await a.call('current');
  const b41 = await boot(server.origin); await b41.login('subject-b');
  assert.equal((await b41.call('current')).name, 'tester_b');
  // 4.1 둘러보기에 보이는 사람 B 의 공개 트리(팔로우 대상) — 순간 둘(DISCOVER_MIN_MOMENTS=2).
  const madeB = await b41.call('save', { tree: { name: 'B의 트리', moments: [moment('bbbbbbbbbb1'), moment('bbbbbbbbbb2')] } });
  const shareB = 'share' + 'B'.repeat(20);
  await server.publish({ subjectId: 'subject-b', treeId: madeB.key, shareId: shareB });
  // A 의 트리 하나를 공개한다(공개 주소가 있어야 순간 댓글·마음이 오간다).
  const { key } = await a.call('save', { tree: { name: '봄 노래', skin: 'mind', moments: [moment('aaaaaaaaaaa'), moment('bbbbbbbbbbb')] } });
  const shareA = 'share' + 'A'.repeat(20);
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId: shareA });

  // 팔로우: 켜기 → 목록에 남고, 4.1 목록에도 같고, 새 접속(새로고침)에도 남고, 끄면 사라진다.
  assert.deepEqual(await a.call('follows'), []);
  assert.deepEqual(await a.call('follow', { who: 'tester_b', on: true }), [{ who: 'tester_b', characterId: 'wave' }]);
  assert.deepEqual(await a.call('follows'), [{ who: 'tester_b', characterId: 'wave' }]);
  const follows41 = await (await a.context.fetch('/api/community/me/follows')).json();
  assert.deepEqual(follows41.items.map((row) => row.handle), ['tester_b']);
  assert.deepEqual((await a.call('browse')).follows, [{ who: 'tester_b', characterId: 'wave' }]);
  const aAgain = await boot(server.origin); await aAgain.login(); await aAgain.call('current');
  assert.deepEqual(await aAgain.call('follows'), [{ who: 'tester_b', characterId: 'wave' }]);

  // 처음에는 숫자 0.
  const before = await a.call('tree', { treeKey: key });
  assert.deepEqual(before.moments.map((m) => [m.comments, m.likes, m.liked]), [[0, 0, false], [0, 0, false]]);

  // 5 에서 댓글 쓰기·마음 켜기 → 응답과 저장된 값이 4.1 규칙 그대로다.
  const posted = await a.call('comment', { treeKey: key, momentKey: 'aaaaaaaaaaa', text: '첫 댓글' });
  assert.match(posted.id, /^v/);
  const firstRows = await a.call('comments', { treeKey: key, momentKey: 'aaaaaaaaaaa' });
  assert.deepEqual(firstRows.map((r) => ({ id: r.id, who: r.who, text: r.text, mine: r.mine })), [{ id: posted.id, who: 'tester_a', text: '첫 댓글', mine: true }]);
  assert.deepEqual([firstRows[0].authorHandle, firstRows[0].aiTester, firstRows[0].isOwner, firstRows[0].shareId], ['tester_a', false, true, shareA], '#2953 댓글 머리줄 값');
  assert.deepEqual(await a.call('like', { treeKey: key, momentKey: 'aaaaaaaaaaa', on: true }), { likes: 1 });
  let tree = await a.call('tree', { treeKey: key });
  assert.deepEqual([tree.moments[0].comments, tree.moments[0].likes, tree.moments[0].liked], [1, 1, true]);

  // 다른 사람이 4.1 community-api 와 같은 경로·본문·머리글로 댓글을 쓰고 마음을 누른다.
  const post41 = await b41.context.fetch(`/api/community/shares/${shareA}/moments/aaaaaaaaaaa/comments`, { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': 'v41-comment-0001' }, body: JSON.stringify({ body: '4.1 에서 남긴 댓글' }) });
  assert.equal(post41.status, 201);
  const react41 = await b41.context.fetch(`/api/community/shares/${shareA}/moments/aaaaaaaaaaa/reaction`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'heart' }) });
  assert.equal(react41.status, 200); assert.equal((await react41.json()).hearts, 2);

  // 로그인하지 않은 새 접속(새로고침)에도 4.1 댓글·마음이 그대로 보인다.
  const guest = await boot(server.origin);
  const seen = await guest.call('tree', { treeKey: shareA });
  assert.equal(seen.moments[0].comments, 2); assert.equal(seen.moments[0].likes, 2); assert.equal(seen.moments[0].liked, false);
  assert.deepEqual((await guest.call('comments', { treeKey: shareA, momentKey: 'aaaaaaaaaaa' })).map((r) => [r.who, r.text, r.mine]), [['tester_a', '첫 댓글', false], ['tester_b', '4.1 에서 남긴 댓글', false]]);

  // 4.1 쪽도 5 가 남긴 댓글·마음을 같은 API 로 읽는다.
  const stats41 = (await (await b41.context.fetch(`/api/community/shares/${shareA}/moments`)).json()).stats.find((s) => s.momentId === 'aaaaaaaaaaa');
  assert.equal(stats41.hearts, 2); assert.equal(stats41.comments, 2);
  const comments41 = await (await b41.context.fetch(`/api/community/shares/${shareA}/moments/aaaaaaaaaaa/comments`)).json();
  assert.deepEqual(comments41.comments.map((c) => c.body).sort(), ['4.1 에서 남긴 댓글', '첫 댓글'].sort());

  // 마음 끄기·다시 켜기 → 4.1 숫자도 따라 바뀌고, 새 접속에도 유지된다.
  assert.deepEqual(await a.call('like', { treeKey: key, momentKey: 'aaaaaaaaaaa', on: false }), { likes: 1 });
  assert.deepEqual(await a.call('like', { treeKey: key, momentKey: 'aaaaaaaaaaa', on: true }), { likes: 2 });
  const again = await boot(server.origin); await again.login(); await again.call('current');
  const back = await again.call('tree', { treeKey: key });
  assert.deepEqual([back.moments[0].comments, back.moments[0].likes, back.moments[0].liked], [2, 2, true]);

  // 댓글 지우기: 남의 댓글은 5 에서 지울 수 없고(403), 내 댓글은 지워진다(로그아웃 상태는 401).
  await assert.rejects(guest.call('uncomment', { id: posted.id }), /^Error: 401$/);
  await assert.rejects(b41.call('uncomment', { id: posted.id }), /^Error: 403$/);
  assert.equal(await a.call('uncomment', { id: posted.id }), true);
  assert.deepEqual((await a.call('comments', { treeKey: key, momentKey: 'aaaaaaaaaaa' })).map((r) => r.text), ['4.1 에서 남긴 댓글']);

  // 팔로우 끄기 → 목록에서 빠지고, 새 접속에도 빈 목록이다.
  assert.deepEqual(await a.call('follow', { who: 'tester_b', on: false }), []);
  const aAfter = await boot(server.origin); await aAfter.login(); await aAfter.call('current');
  assert.deepEqual(await aAfter.call('follows'), []);
});

// #2884 ①: 혼자 놀이 기록(5 전용 표 lovetree_v5_plays) — 로그인한 본인 것만, 같은 clientKey 는 한 줄, 다른 기기에서도 읽힌다.
test('#2884 ① 혼자 놀이 기록: 로그인해야 저장되고, 같은 clientKey 는 한 줄이며, 본인 것만 읽는다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const guest = await boot(server.origin);
  const play = { clientKey: 'play-key-0001', game: 'laugh', version: 1, mode: '중계', result: '끝까지 참았다!', score: null, big: null, custom: false, turns: [{ at: 0, choice: '참았다' }, { at: 1, choice: '참았다' }] };
  const post = (b, body) => b.context.fetch('/api/v5/plays', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  // 로그인하지 않으면 못 쓴다.
  assert.equal((await post(guest, play)).status, 401);

  const a = await boot(server.origin); await a.login(); await a.call('current');
  const first = await post(a, play);
  assert.equal(first.status, 201);
  const saved = (await first.json()).play;
  assert.deepEqual(Object.keys(saved).sort(), ['big', 'createdAt', 'custom', 'game', 'mode', 'playId', 'result', 'score', 'treeId', 'turns', 'version']);
  assert.match(saved.playId, /^[A-Za-z0-9_-]{16}$/);
  assert.deepEqual([saved.game, saved.version, saved.mode, saved.result, saved.score, saved.big, saved.custom, saved.treeId, saved.turns.length], ['laugh', 1, '중계', '끝까지 참았다!', null, null, false, null, 2]);

  // 같은 clientKey 로 다시 보내면 새 줄이 아니라 같은 판을 200 으로 돌려준다(다른 내용을 보내도 그대로).
  const again = await post(a, { ...play, result: '다른 결과' });
  assert.equal(again.status, 200);
  const againPlay = (await again.json()).play;
  assert.deepEqual([againPlay.playId, againPlay.result], [saved.playId, '끝까지 참았다!']);
  assert.equal(server.playRepo.all().filter((r) => r.subjectId === 'subject-a').length, 1);

  // 처음 안 심은 판에 나중에 treeId 가 오면 그것만 붙는다(결과를 트리로 심을 때).
  const bound = await post(a, { ...play, treeId: 'tree-laugh-1' });
  assert.equal(bound.status, 200);
  assert.equal((await bound.json()).play.treeId, 'tree-laugh-1');
  assert.equal(server.playRepo.all().length, 1, '줄은 여전히 하나');

  // 다른 판 하나 더(심은 트리) + 긴 결과는 60자로 잘린다.
  const other = await post(a, { clientKey: 'play-key-0002', game: 'v', version: 1, mode: '', result: '가'.repeat(80), score: 3, big: 1, custom: true, turns: [{ at: 0, choice: '정답', correct: true }, { at: 1, choice: '정답은 아님', correct: false }] });
  assert.equal(other.status, 201);
  const long = (await other.json()).play;
  assert.equal(Array.from(long.result).length, 60, '결과는 60자로 잘린다');
  assert.equal(server.playRepo.all().find((r) => r.playId !== saved.playId).result, '가'.repeat(60));
  assert.deepEqual([long.score, long.big, long.custom], [3, 1, true]);

  // 내 목록: treeId 로 거르면 그 트리 판만, limit 으로 수를 줄인다.
  const byTree = await a.context.fetch('/api/v5/plays?treeId=tree-laugh-1').then((r) => r.json());
  assert.deepEqual(byTree.plays.map((p) => p.playId), [saved.playId]);
  const all = await a.context.fetch('/api/v5/plays').then((r) => r.json());
  assert.equal(all.plays.length, 2);
  assert.ok(all.plays.every((p) => !('subjectId' in p) && !('subject_id' in p)), '응답에 계정 키가 없다');
  assert.equal((await a.context.fetch('/api/v5/plays?limit=1').then((r) => r.json())).plays.length, 1);
  assert.equal((await a.context.fetch('/api/v5/plays?limit=0')).status, 400);

  // 로그인하지 않으면 못 읽는다. 다른 사람은 내 판을 보지 못한다(빈 목록).
  assert.equal((await guest.context.fetch('/api/v5/plays')).status, 401);
  const b = await boot(server.origin); await b.login('subject-b'); await b.call('current');
  assert.deepEqual((await b.context.fetch('/api/v5/plays').then((r) => r.json())).plays, []);
  assert.deepEqual((await b.context.fetch('/api/v5/plays?treeId=tree-laugh-1').then((r) => r.json())).plays, []);

  // 모양이 어긋나면 400 invalid_play(방 전용 놀이·차례 61개·빈 결과).
  const bad = async (patch) => {
    const res = await post(a, { ...play, clientKey: 'bad-' + Math.random().toString(36).slice(2), ...patch });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error.code, 'invalid_play');
  };
  await bad({ game: 'duel' });
  await bad({ turns: Array.from({ length: 61 }, (_, i) => ({ at: i, choice: '참았다' })) });
  await bad({ result: '   ' });
});

// #2884 ①: 트리를 지우면 워크스페이스 onCommit 훅이 그 트리에 붙은 판을 지운다.
test('#2884 ① 트리를 지우면 그 트리에 붙은 판이 지워지고, 남은 트리의 판은 그대로다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const a = await boot(server.origin); await a.login(); await a.call('current');
  const keep = await a.call('save', { tree: { name: '남는 트리', skin: 'mind', moments: [moment('aaaaaaaaaaa')] } });
  const gone = await a.call('save', { tree: { name: '지울 트리', skin: 'mind', moments: [moment('bbbbbbbbbbb')] } });
  const post = (body) => a.context.fetch('/api/v5/plays', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  assert.equal((await post({ clientKey: 'k-keep', game: 'laugh', result: '끝까지 참았다!', treeId: keep.key })).status, 201);
  assert.equal((await post({ clientKey: 'k-gone', game: 'laugh', result: '웃었다!', treeId: gone.key })).status, 201);
  assert.equal(server.playRepo.all().filter((r) => r.subjectId === 'subject-a').length, 2);

  const ws = await a.context.fetch('/api/workspace?features=bound-writes,delta-writes').then((r) => r.json());
  const patch = await a.context.fetch('/api/workspace', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ expectedRevision: ws.revision, clientKey: 'v5-rm-tree-1', expectedSubject: ws.subject, trees: { upsert: [], remove: [gone.key] } }) });
  assert.equal(patch.status, 200);
  const left = (await a.context.fetch('/api/v5/plays').then((r) => r.json())).plays;
  assert.deepEqual(left.map((p) => p.treeId), [keep.key], '지운 트리의 판만 빠진다');
  assert.equal((await a.context.fetch('/api/v5/plays?treeId=' + gone.key).then((r) => r.json())).plays.length, 0);
});

// #2896: 심기 전 판을 다른 기기에서 이어 심을 수 있게, 내 목록에는 같은 줄에 잇는 clientKey 가 실린다(본인 것만).
test('#2896 심기 전 판 읽기: 내 목록에는 clientKey 가 실리고, 같은 열쇠로 다시 보내면 그 줄에 treeId 만 붙는다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const a = await boot(server.origin); await a.login(); await a.call('current');
  const b = await boot(server.origin); await b.login('subject-b'); await b.call('current');
  const post = (body) => a.context.fetch('/api/v5/plays', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const base = { clientKey: 'k-resume-1', game: 'laugh', version: 1, mode: '중계', result: '끝까지 참았다!', turns: [] };
  const res = await post(base);
  assert.equal(res.status, 201);
  const saved = (await res.json()).play;
  assert.equal('clientKey' in saved, false, '저장 응답 모양은 그대로');
  const list = (await a.context.fetch('/api/v5/plays').then((r) => r.json())).plays;
  assert.deepEqual(list.map((p) => [p.playId, p.clientKey, p.treeId]), [[saved.playId, 'k-resume-1', null]]);
  // 같은 clientKey 로 다시 보내면 새 줄이 아니라 그 줄에 treeId 만 붙는다(다른 기기에서 되살린 결과를 심을 때).
  assert.equal((await post({ ...base, treeId: 'tree-x' })).status, 200);
  const bound = (await a.context.fetch('/api/v5/plays?treeId=tree-x').then((r) => r.json())).plays;
  assert.deepEqual(bound.map((p) => [p.playId, p.treeId, p.clientKey]), [[saved.playId, 'tree-x', 'k-resume-1']]);
  assert.equal(server.playRepo.all().filter((r) => r.subjectId === 'subject-a').length, 1, '줄은 하나');
  assert.deepEqual((await b.context.fetch('/api/v5/plays').then((r) => r.json())).plays, [], '다른 사람 목록에는 없다');
});

// #2884 ①: 서비스 규칙(메모리 저장소) — 안 심은 판은 계정당 최근 100개만 남기고, 30일 지난 안 심은 판만 정리한다.
test('#2884 ① 보관 규칙: 안 심은 판은 계정당 100개 상한, 30일 정리는 안 심은 판만, 방 전용 3판은 놀이 목록 밖', async () => {
  assert.equal(V5_SOLO_GAMES.length, 22);
  for (const room of ['duo', 'duel', 'talk']) assert.equal(V5_SOLO_GAMES.includes(room), false, room + ' 는 방 전용이다');
  let clock = Date.parse('2026-12-01T00:00:00.000Z');
  const repo = createMemoryV5PlaysRepo({ now: () => new Date(clock) });
  const service = createV5PlayService({ repo, productId: 'lovetree' });
  const base = { game: 'laugh', version: 1, mode: '중계', result: '끝까지 참았다!', turns: [] };
  for (let i = 1; i <= 105; i += 1) { clock += 1000; await service.save({ subjectId: 'sub-a', body: { ...base, clientKey: 'k' + i } }); }
  const rows = repo.all();
  assert.equal(rows.length, 100, '계정당 안 심은 판 100개');
  assert.equal(rows.some((r) => r.clientKey === 'k1'), false, '가장 오래된 안 심은 판부터 지운다');
  assert.equal(rows.some((r) => r.clientKey === 'k105'), true);
  // 다른 사람은 영향받지 않는다.
  await service.save({ subjectId: 'sub-b', body: { ...base, clientKey: 'kb1' } });
  assert.equal(repo.all().filter((r) => r.subjectId === 'sub-b').length, 1);
  // 심은 판은 31일이 지나도 남고, 안 심은 판만 30일 정리에 지워진다.
  const planted = await service.save({ subjectId: 'sub-b', body: { ...base, clientKey: 'kb2', treeId: 'tree-live' } });
  assert.equal(planted.play.treeId, 'tree-live');
  clock += 31 * 24 * 60 * 60 * 1000;
  assert.equal(await service.prune(), 101, '안 심은 판 100(sub-a) + 1(sub-b)만 지운다');
  assert.deepEqual(repo.all().map((r) => r.clientKey), ['kb2']);
  assert.equal(repo.all()[0].treeId, 'tree-live');
});

// #2840 2-3: 새 소식 — 4.1 '내 소식'(my-news)을 /v5/ 소식 자리에 옮기고, 읽음 처리도 4.1 과 같다(목록을 열면 읽음, 안 읽은 수는 따로).
test('#2840 새 소식 연결: 4.1 내 소식(댓글·마음·담기·답글)이 /v5/ 새 소식으로 오고, 목록을 열면 4.1 같이 읽음이 된다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const a = await boot(server.origin); await a.login(); await a.call('current');
  const b = await boot(server.origin); await b.login('subject-b'); await b.call('current');
  const shareA = 'share' + 'A'.repeat(20), shareB = 'share' + 'B'.repeat(20);
  const { key: treeA } = await a.call('save', { tree: { name: '봄 노래', moments: [moment('aaaaaaaaaaa', 3, 9, { note: '첫 순간' }), moment('bbbbbbbbbbb')] } });
  await server.publish({ subjectId: 'subject-a', treeId: treeA, shareId: shareA });
  const { key: treeB } = await b.call('save', { tree: { name: 'B의 트리', moments: [moment('bbbbbbbbbb1'), moment('bbbbbbbbbb2')] } });
  await server.publish({ subjectId: 'subject-b', treeId: treeB, shareId: shareB });

  // 손님에게는 소식이 없다. 처음에는 안 읽은 수 0.
  const guest = await boot(server.origin);
  assert.equal(await guest.call('newsUnread'), 0);
  await assert.rejects(guest.call('news'), /^Error: 401$/);
  assert.equal(await a.call('newsUnread'), 0);
  assert.deepEqual(await a.call('news'), []);

  // B 가 5 로 A 의 공개 순간에 댓글·마음을 남기고, 4.1 길로 담기(favorite)를 누른다.
  await b.call('comment', { treeKey: shareA, momentKey: 'aaaaaaaaaaa', text: 'B의 첫 댓글' });
  await b.call('like', { treeKey: shareA, momentKey: 'aaaaaaaaaaa', on: true });
  const favorite = await b.context.fetch(`/api/community/shares/${shareA}/favorite`, { method: 'PUT' });
  assert.equal(favorite.status, 200);
  // 목록을 열기 전에는 읽음이 아니다 — 줄 셋(댓글·마음·담기)이 안 읽은 수다.
  assert.equal(await a.call('newsUnread'), 3);
  assert.equal(await b.call('newsUnread'), 0, '내가 남긴 것은 내 소식이 아니다');
  const first = (await a.call('news')).sort((x, y) => x.kind.localeCompare(y.kind));
  assert.deepEqual(first.map((r) => [r.kind, r.who, r.title, r.treeKey, r.momentKey, r.read]), [
    ['comment', 'tester_b', '봄 노래', treeA, 'aaaaaaaaaaa', true],
    ['like', 'tester_b', '봄 노래', treeA, 'aaaaaaaaaaa', true],
    ['take', 'tester_b', '봄 노래', treeA, '', true]
  ]);
  assert.equal(first.find((r) => r.kind === 'comment').line, '첫 순간');
  assert.equal(first.find((r) => r.kind === 'comment').video, VIDEO);
  // 목록을 열었으니 읽음이고, 4.1 안 읽은 수도 0 이다.
  assert.equal(await a.call('newsUnread'), 0);
  assert.equal((await (await a.context.fetch('/api/community/my-news/unread-count')).json()).unreadCount, 0);
  // 줄별 읽음 쓰기는 4.1 에 없다(목록 열기가 읽음) — 5 쪽은 성공으로 답한다.
  assert.equal(await a.call('read'), true);
  assert.equal(await a.call('read', [first[0].id]), true);

  // 같은 날 같은 순간의 댓글은 4.1 처럼 한 줄로 묶이고, 새 댓글이 오면 그 줄만 안 읽음이 된다.
  await b.call('comment', { treeKey: shareA, momentKey: 'aaaaaaaaaaa', text: 'B의 두 번째 댓글' });
  const raw41 = await (await a.context.fetch('/api/community/my-news/unread-count')).json();
  assert.equal(raw41.unreadCount, 1);
  assert.equal(await a.call('newsUnread'), 1);
  const second = await a.call('news');
  assert.equal(second.length, 3, '댓글 줄은 하나로 묶인다');
  assert.equal(second.filter((r) => r.kind === 'comment').length, 1);
  assert.equal(await a.call('newsUnread'), 0);
  // 4.1 원래 목록에도 같은 줄들이 같은 종류로 있다.
  const list41 = await (await a.context.fetch('/api/community/my-news')).json();
  assert.deepEqual([...new Set(list41.lines.map((l) => l.kind))].sort(), ['comment', 'favorite', 'heart']);

  // 남의 트리(shareB)의 내 댓글에 B 가 답글을 단다 → 답글 소식은 그 트리 공개 주소로 온다.
  const myComment = await a.call('comment', { treeKey: shareB, momentKey: 'bbbbbbbbbb1', text: 'A의 댓글' });
  const reply41 = await b.context.fetch(`/api/community/shares/${shareB}/moments/bbbbbbbbbb1/comments`, { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': 'v41-reply-0001' }, body: JSON.stringify({ body: 'B의 답글', parentId: myComment.id }) });
  assert.equal(reply41.status, 201);
  assert.equal(await a.call('newsUnread'), 1);
  const replies = (await a.call('news')).filter((r) => r.kind === 'reply');
  assert.deepEqual(replies.map((r) => [r.who, r.treeKey, r.momentKey, r.line, r.read]), [['tester_b', shareB, 'bbbbbbbbbb1', 'B의 답글', true]]);
  assert.equal(await a.call('newsUnread'), 0);

  // 새 접속(새로고침): 읽음이 유지되고, 목록은 그대로 보인다.
  const again = await boot(server.origin); await again.login(); await again.call('current');
  assert.equal(await again.call('newsUnread'), 0);
  const kept = await again.call('news');
  assert.ok(kept.some((r) => r.kind === 'comment') && kept.some((r) => r.kind === 'like') && kept.some((r) => r.kind === 'take') && kept.some((r) => r.kind === 'reply'));
  assert.equal(await again.call('newsUnread'), 0);
});

// #2840 2-3: 가져가기 — 남의 공개 트리를 4.1 방문 화면과 같은 저장 길(tree/save·moments/<id>/save)로 담는다.
test('#2840 가져가기 연결: 남의 공개 트리를 트리째·순간 하나로 4.1 방문 저장 경로로 담고, 새로고침 뒤에도 남으며 원본은 그대로다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const a = await boot(server.origin); await a.login(); await a.call('current');
  const b = await boot(server.origin); await b.login('subject-b'); await b.call('current');
  const shareA = 'share' + 'A'.repeat(20);
  const { key: treeA } = await a.call('save', { tree: { name: '봄 노래', moments: [moment('aaaaaaaaaaa'), moment('bbbbbbbbbbb')] } });
  await server.publish({ subjectId: 'subject-a', treeId: treeA, shareId: shareA });
  const { key: target } = await b.call('save', { tree: { name: '내 트리', moments: [moment('bbbbbbbbbb1')] } });

  const guest = await boot(server.origin);
  await assert.rejects(guest.call('take', { treeKey: shareA }), /^Error: 401$/);
  await assert.rejects(b.call('take', { treeKey: 'share' + 'Z'.repeat(20) }), /^Error: 404$/);

  // 1) 트리째 담기(새 트리) = POST /api/visits/<shareId>/tree/save
  const mark = server.calls.length;
  const whole = await b.call('take', { treeKey: shareA });
  assert.match(whole.key, /^visit-/);
  assert.equal(whole.copied, 2);
  // 2) 순간 하나 담기(내 트리에) = POST /api/visits/<shareId>/moments/<momentId>/save
  const one = await b.call('take', { treeKey: shareA, into: target, momentKey: 'aaaaaaaaaaa' });
  assert.deepEqual(one, { key: target, copied: 1, skipped: [] });
  // 3) 순간 하나 담기(새 트리) = POST /api/visits/<shareId>/tree/save + momentIds
  const solo = await b.call('take', { treeKey: shareA, momentKey: 'bbbbbbbbbbb' });
  assert.equal(solo.copied, 1);
  assert.deepEqual(server.calls.slice(mark).filter((c) => c.path.startsWith('/api/visits/')).map((c) => [c.method, c.path]), [
    ['POST', `/api/visits/${shareA}/tree/save`],
    ['POST', `/api/visits/${shareA}/moments/aaaaaaaaaaa/save`],
    ['POST', `/api/visits/${shareA}/tree/save`]
  ]);

  // 내 워크스페이스에 4.1 방문 흔적(visitSource)과 함께 들어갔다.
  const wsB = await server.workspace('subject-b');
  const copied = wsB.doc.trees.find((x) => x.id === whole.key);
  assert.equal(copied.title, '봄 노래');
  assert.equal(copied.visitSource.shareId, shareA);
  assert.deepEqual(copied.moments.map((m) => m.visitSource.shareId), [shareA, shareA]);
  const targetRow = wsB.doc.trees.find((x) => x.id === target);
  assert.deepEqual(targetRow.moments.map((m) => m.visitSource?.momentId || ''), ['', 'aaaaaaaaaaa']);
  const soloRow = wsB.doc.trees.find((x) => x.id === solo.key);
  assert.equal(soloRow.moments.length, 1);
  assert.equal(soloRow.moments[0].visitSource.momentId, 'bbbbbbbbbbb');
  // 원본(A)은 그대로다.
  const source = (await server.workspace('subject-a')).doc.trees.find((x) => x.id === treeA);
  assert.equal(source.moments.length, 2);
  assert.equal(source.visitSource, undefined);
  assert.ok(source.moments.every((m) => !m.visitSource));

  // 5 목록·트리에도 담긴 것이 보인다(새로고침 = 새 접속에도).
  const b2 = await boot(server.origin); await b2.login('subject-b'); await b2.call('current');
  const list = await b2.call('list');
  assert.deepEqual(list.map((x) => [x.name, x.moments.length]).sort(), [['내 트리', 2], ['봄 노래', 1], ['봄 노래', 2]].sort());
  assert.equal(await b2.call('tree', { treeKey: whole.key }).then((x) => x.mine), true);
  assert.deepEqual((await b2.call('tree', { treeKey: target })).moments.map((m) => m.note), ['한마디', '한마디']);
});
