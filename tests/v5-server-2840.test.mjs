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
import { createMemoryV5TreeExtrasRepo } from '../server/testing/memory-v5-tree-extras-repo.js';
import { createMemoryShareRepo } from '../server/testing/memory-share-repo.js';
import { createMemoryTreeVisibilityRepo } from '../server/testing/memory-tree-visibility-repo.js';
import { createMemoryCommunityRepo } from '../server/testing/memory-community-repo.js';
import { createV5TreeExtrasService, V5_TREE_EXTRAS_LIMITS } from '../server/v5-tree-extras-service.js';
import { createMemoryV5TapsRepo } from '../server/testing/memory-v5-taps-repo.js';
import { createV5TapsRepo } from '../server/db/v5-taps-postgres.js';
import { createV5TapsService } from '../server/v5-taps-service.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PUBLIC = pathToFileURL(ROOT + 'public').href;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s,c,n){if(s.startsWith('/v41/'))return {url:${JSON.stringify(PUBLIC)}+s,shortCircuit:true};return n(s,c)}`));

const SHARE = 'shareAAAAAAAAAAAAAAAAAAAA1';
const VIDEO = 'dQw4w9WgXcQ';
const moment = (key, start = 3, end = 9, extra = {}) => ({ momentKey: key, id: VIDEO, start, hit: start + 1.5, end, whole: false, out: false, note: '한마디', memo: '', shape: '하트', vertical: false, videoTitle: '영상 제목', ...extra });

// 브라우저의 전역(fetch·localStorage·location)을 흉내 내고 v5 의 고전 스크립트 둘을 그 위에 올린다.
// from 을 주면 같은 브라우저의 새 화면(새로 고침·다른 탭)처럼 로그인과 기기 저장소를 함께 쓴다.
async function boot(origin, pathname = '/v5/space', from = null) {
  const jar = from ? from.jar : new Map();
  const store = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
  const assigned = [],events = [];
  const context = vm.createContext({
    console, crypto: globalThis.crypto, btoa, atob, URL, Error, TypeError, RangeError, JSON, Promise, Date, Math, Array, Object, Set, Map, Number, String,
    // #3063 server-api 가 제재 거절 신호를 보내는지 확인하는 그릇(브라우저의 window 이벤트 대역)
    CustomEvent: class { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } },
    dispatchEvent: (event) => { events.push(event); return true; },
    localStorage: from ? from.context.localStorage : store(), sessionStorage: store(),
    // #3073: 화면 언어(lang.js 의 Lang.now). 로그인 주소에 lang= 로 붙는다.
    Lang: { now: 'ko' },
    location: { pathname, search: '', assign: (u) => assigned.push(u) },
    fetch: async (url, init = {}) => {
      const method = String(init.method || 'GET').toUpperCase();
      const headers = { ...(init.headers || {}) };
      // 브라우저처럼 같은 출처 쓰기에는 Origin 이 붙는다(서버 CSRF 검사 통과용).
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
  return { api, context, jar, assigned, events, login, // 다른 실행 공간(vm)의 배열·객체라 비교 전에 이쪽 값으로 옮긴다.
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
  // 로그인은 4.x 로그인 주소로 보낸다(next 는 /v5/ 만, #3073 지금 화면 언어를 lang= 로). 별명은 받지 않는다.
  void b.call('enter', { name: '별명' });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(b.assigned, ['/auth/login?next=%2Fv5%2F&lang=ko']);
  assert.equal(b.context.sessionStorage.getItem('lt5.next'), '/v5/space');
  // 화면 언어가 바뀌면 같은 함수가 그 말을 싣는다. 여섯 말이 아닌 값은 붙이지 않는다.
  for (const [now, want] of [['es', ['/auth/login?next=%2Fv5%2F&lang=es']], ['KO', ['/auth/login?next=%2Fv5%2F']], ['fr', ['/auth/login?next=%2Fv5%2F']]]) {
    b.assigned.length = 0;
    b.context.Lang.now = now;
    void b.call('enter', {});
    await new Promise((r) => setTimeout(r, 0));
    assert.deepEqual([...b.assigned], want, 'Lang.now=' + now);
  }
  b.context.Lang.now = 'ko';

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

  // 다른 기기에서도 열린다. #3000 묶음 C부터는 트리 전용 값이 서버 표(lovetree_v5_tree_extras)에 있어
  //  다른 기기에도 소수점 구간·멈춤 지점이 그대로 보인다(예전에는 이 기기에만 있어 4.x 값 3·10 으로 보였다).
  const other = await boot(server.origin);
  await other.login();
  await other.call('current');
  const [seen] = await other.call('list');
  assert.deepEqual(seen.moments.map((m) => [m.start, m.hit, m.end]), [[3, 4.5, 9], [10.25, 11.75, 20.5]]);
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
  assert.deepEqual(view.moments.map((m) => m.momentKey), [root.id, 'side-branch', 'yt-child'], '유튜브가 아닌 순간도 5 에 보인다');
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
  assert.deepEqual(Object.keys(saved).sort(), ['big', 'createdAt', 'custom', 'game', 'mode', 'playId', 'result', 'score', 'treeId', 'turns', 'version', 'visibility']);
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
  assert.equal(V5_SOLO_GAMES.length, 29);
  for (const room of ['duo', 'duel', 'talk']) assert.equal(V5_SOLO_GAMES.includes(room), false, room + ' 는 방 전용이다');
  for (const fresh of ['past', 'person', 'whothis', 'first', 'faces', 'cup', 'kin']) assert.equal(V5_SOLO_GAMES.includes(fresh), true, fresh + ' 는 2판 새 혼자 놀이');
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

// #3000 묶음 C: 5 전용 트리 값 표(lovetree_v5_tree_extras) — 주인만 쓰기, 읽기·검증·크기 상한.
test('#3000 트리 전용 값: 주인만 쓰고(비로그인 401·남 403·Origin 403), 읽기와 부분 저장·허용 값·크기 상한을 지킨다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const a = await boot(server.origin); await a.login(); await a.call('current');
  const b = await boot(server.origin); await b.login('subject-b'); await b.call('current');
  const guest = await boot(server.origin);
  const saved = await a.call('save', { tree: { name: '값 트리', skin: 'mind', moments: [moment('aaaaaaaaaaa'), moment('bbbbbbbbbbb')] } });
  const key = saved.key;
  const put = (who, extras, headers = {}) => who.context.fetch('/api/v5/tree-extras', {
    method: 'PUT', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ treeId: key, extras })
  });
  const read = (who) => who.context.fetch('/api/v5/tree-extras?treeId=' + encodeURIComponent(key));

  // 비로그인: 읽기·쓰기 모두 401. 남: 읽기·쓰기 모두 403.
  assert.equal((await guest.context.fetch('/api/v5/tree-extras?treeId=' + key)).status, 401);
  assert.equal((await put(guest, { skin: 'board' })).status, 401);
  assert.equal((await read(b)).status, 403);
  assert.equal((await put(b, { skin: 'board' })).status, 403);

  // Origin 검사: 다른 출처·없는 요청 모두 403.
  assert.equal((await put(a, { skin: 'board' }, { origin: 'https://evil.test' })).status, 403);
  const rawPut = await fetch(server.origin + '/api/v5/tree-extras', {
    method: 'PUT', headers: { cookie: 'lt5test=subject-a', 'content-type': 'application/json' },
    body: JSON.stringify({ treeId: key, extras: { skin: 'board' } })
  });
  assert.equal(rawPut.status, 403);
  assert.equal((await rawPut.json()).error.code, 'origin_forbidden');

  // 주인 저장(전체 값).
  const full = {
    skin: 'board', kind: 'play', genre: 'night', memoOpen: true, memoTake: true, anniversaryDate: '2026-11-21', stayMomentKey: 'aaaaaaaaaaa',
    play: { name: '놀이 이름', id: 'laugh', version: 1, mode: '중계' },
    looks: { gauge: 'heart', memoView: 'stick', board: { paper: 1, words: ['비밀 메모'], ties: [{ id: 't1', why: '실 까닭' }] } },
    loose: [{ memoKey: 'loose0000001', text: '떼어 둔 속마음', from: 'aaaaaaaaaaa' }],
    moments: {
      aaaaaaaaaaa: { start: 3, hit: 4.5, end: 9, whole: false, out: false, memo: '첫 줄\n둘째 줄', ticks: [{ line: 0, t: 3.5, who: '카리나' }], shape: '하트', vertical: false, people: ['카리나'], year: 2026, at: 1766000000000 },
      bbbbbbbbbbb: { start: 10, hit: 11, end: 20, whole: false, out: true, memo: '', shape: '별', vertical: true }
    }
  };
  const first = await put(a, full);
  assert.equal(first.status, 200);
  const firstBody = await first.json();
  assert.equal(firstBody.owner, true);
  assert.deepEqual(Object.keys(firstBody.extras).sort(), ['anniversaryDate', 'genre', 'kind', 'looks', 'loose', 'memoOpen', 'memoTake', 'moments', 'play', 'skin', 'stayMomentKey', 'treeId', 'updatedAt']);
  assert.deepEqual([firstBody.extras.skin, firstBody.extras.genre, firstBody.extras.kind, firstBody.extras.memoOpen, firstBody.extras.memoTake, firstBody.extras.anniversaryDate, firstBody.extras.stayMomentKey],
    ['board', 'night', 'play', true, true, '2026-11-21', 'aaaaaaaaaaa']);
  assert.equal(firstBody.extras.play.name, '놀이 이름');
  assert.deepEqual(firstBody.extras.moments.aaaaaaaaaaa.ticks, [{ line: 0, t: 3.5, who: '카리나' }]);
  assert.deepEqual(firstBody.extras.moments.aaaaaaaaaaa.people, ['카리나']);
  assert.equal(firstBody.extras.moments.bbbbbbbbbbb.out, true);
  assert.equal(typeof firstBody.extras.updatedAt, 'string');
  const reread = await read(a);
  assert.equal(reread.status, 200);
  assert.deepEqual((await reread.json()).extras, firstBody.extras, '다시 읽어도 같은 값');

  // 부분 저장: 보낸 칸만 바뀌고 순간 값은 합쳐진다. null 은 그 순간 값을 지운다.
  const partial = await put(a, { skin: 'book', memoTake: false, moments: { aaaaaaaaaaa: { memo: '새 메모' }, bbbbbbbbbbb: null } });
  assert.equal(partial.status, 200);
  const p = (await partial.json()).extras;
  assert.equal(p.skin, 'book');
  assert.equal(p.genre, 'night');
  assert.equal(p.memoOpen, true);
  assert.equal(p.memoTake, false);
  assert.equal(p.moments.bbbbbbbbbbb, undefined, 'null 로 보낸 순간 값은 지운다');
  assert.equal(p.moments.aaaaaaaaaaa.memo, '새 메모');
  assert.equal(p.moments.aaaaaaaaaaa.start, 3, '보내지 않은 순간 값은 남는다');
  assert.deepEqual(p.moments.aaaaaaaaaaa.ticks, [{ line: 0, t: 3.5, who: '카리나' }], '새 메모 첫 줄에도 표시가 남는다');
  assert.equal(p.loose.length, 1);

  // 허용 값 목록·모양 검사.
  const bad = async (extras, status = 400) => {
    server.rateLimiter.hits.clear(); // 한 시험에서 검증 오류를 연달아 보내느라 쓰기 한도에 걸리지 않게 한다.
    const res = await put(a, extras);
    assert.equal(res.status, status, JSON.stringify(extras).slice(0, 100));
    return (await res.json()).error.code;
  };
  assert.equal(await bad({ skin: 'neon' }), 'invalid_extras');
  assert.equal(await bad({ genre: 'pop' }), 'invalid_extras');
  assert.equal(await bad({ anniversaryDate: '2026-02-30' }), 'invalid_extras');
  assert.equal(await bad({ anniversaryDate: '1899-12-31' }), 'invalid_extras');
  assert.equal(await bad({ stayMomentKey: 'zzzzzzzzzzz' }), 'invalid_extras');
  assert.equal(await bad({ moments: { zzzzzzzzzzz: { memo: '없는 순간' } } }), 'invalid_extras');
  assert.equal(await bad({ moments: { aaaaaaaaaaa: { shape: '음표' } } }), 'invalid_extras');
  assert.equal(await bad({ moments: { aaaaaaaaaaa: { ticks: [{ line: 0, t: '빠름' }] } } }), 'invalid_extras');
  assert.equal(await bad({ surprise: true }), 'invalid_extras');
  assert.equal(await bad({ looks: { big: 'a'.repeat(V5_TREE_EXTRAS_LIMITS.looksChars) } }, 413), 'tree_extras_too_large');
  assert.equal(await bad({ play: { name: '큰 놀이', data: 'a'.repeat(V5_TREE_EXTRAS_LIMITS.playChars) } }, 413), 'tree_extras_too_large');
  // 칸별 상한 안이어도 합친 extra 가 512KiB 를 넘으면 거절한다.
  const huge = {
    looks: { big: 'a'.repeat(V5_TREE_EXTRAS_LIMITS.looksChars - 20) },
    loose: Array.from({ length: V5_TREE_EXTRAS_LIMITS.looseItems }, (_, i) => ({ memoKey: 'los' + String(i).padStart(8, '0'), text: 'a'.repeat(2000) }))
  };
  assert.equal(await bad(huge, 413), 'tree_extras_too_large');

  // 메모 공개를 끄면 퍼가기 동의도 꺼진다.
  const coerced = await put(a, { memoOpen: false, memoTake: true });
  assert.equal(coerced.status, 200);
  const c = (await coerced.json()).extras;
  assert.deepEqual([c.memoOpen, c.memoTake], [false, false]);

  // 요청 모양·방법 검사.
  assert.equal((await a.context.fetch('/api/v5/tree-extras?treeId=' + key + '&shareId=' + SHARE)).status, 400);
  assert.equal((await a.context.fetch('/api/v5/tree-extras')).status, 400);
  assert.equal((await a.context.fetch('/api/v5/tree-extras', { method: 'DELETE' })).status, 405);
  const wrongType = await a.context.fetch('/api/v5/tree-extras', { method: 'PUT', headers: { 'content-type': 'text/plain' }, body: '{}' });
  assert.equal(wrongType.status, 415);
  const missingExtras = await a.context.fetch('/api/v5/tree-extras', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ treeId: key }) });
  assert.equal(missingExtras.status, 400);
});

// #3000 묶음 C: 공개 읽기는 4.x 공개 규칙(비공개·숨김·제재·차단·탈퇴 막힘)과 메모 기본 비공개를 지킨다.
test('#3000 트리 전용 값 공개 읽기: 4.x 공개 규칙으로 막고 메모 기본 비공개·퍼가기 동의를 지킨다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const a = await boot(server.origin); await a.login(); await a.call('current');
  const b = await boot(server.origin); await b.login('subject-b'); await b.call('current');
  const guest = await boot(server.origin);
  const saved = await a.call('save', { tree: { name: '공개 값 트리', skin: 'mind', moments: [moment('aaaaaaaaaaa'), moment('bbbbbbbbbbb')] } });
  const key = saved.key;
  const put = (extras) => a.context.fetch('/api/v5/tree-extras', {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ treeId: key, extras })
  });
  const write = await put({
    skin: 'board', genre: 'night', memoOpen: false, memoTake: true, anniversaryDate: '2026-11-21', stayMomentKey: 'aaaaaaaaaaa',
    play: { name: '공개 놀이', id: 'laugh' },
    looks: { gauge: 'heart', fold: { aaaaaaaaaaa: true }, pins: ['aaaaaaaaaaa'], whys: ['까닭'], mv: { aaaaaaaaaaa: ['letter', 'sky'] }, board: { words: ['보드 글'], ties: [{ id: 't1', why: '실 까닭' }] } },
    loose: [{ memoKey: 'loose0000001', text: '떼어 둔 속마음', from: 'aaaaaaaaaaa' }],
    moments: {
      aaaaaaaaaaa: { start: 3, hit: 4.5, end: 9, whole: false, out: false, memo: '비밀 메모', ticks: [{ line: 0, t: 3.5, who: '카리나' }], shape: '하트', vertical: false, people: ['카리나'], year: 2026 },
      bbbbbbbbbbb: { start: 10, hit: 11, end: 20, whole: false, out: true, memo: '둘째 메모', shape: '별' }
    }
  });
  assert.equal(write.status, 200);
  const { shareId } = await server.publish({ subjectId: 'subject-a', treeId: key });
  const getShare = (who) => who.context.fetch('/api/v5/tree-extras?shareId=' + encodeURIComponent(shareId));
  const getOwn = () => a.context.fetch('/api/v5/tree-extras?treeId=' + encodeURIComponent(key));

  // 손님·로그인한 남 모두 같은 공개 투영. 메모는 기본 비공개, loose·stay 는 빠진다.
  const guestRes = await getShare(guest);
  assert.equal(guestRes.status, 200);
  const guestBody = await guestRes.json();
  assert.equal(guestBody.owner, false);
  const pub = guestBody.extras;
  assert.deepEqual([pub.skin, pub.genre, pub.memoOpen, pub.memoTake, pub.anniversaryDate], ['board', 'night', false, false, '2026-11-21']);
  assert.equal('loose' in pub, false);
  assert.equal('stayMomentKey' in pub, false);
  assert.equal('fold' in pub.looks, false);
  assert.equal('pins' in pub.looks, false);
  assert.equal('whys' in pub.looks, false);
  assert.equal('mv' in pub.looks, false, '속마음을 켜지 않은 트리는 순간마다 고른 모양도 알리지 않는다');
  assert.deepEqual(pub.looks.board.words, []);
  assert.equal(pub.looks.board.ties[0].why, '');
  assert.equal(pub.looks.gauge, 'heart');
  assert.deepEqual(Object.keys(pub.moments).sort(), ['aaaaaaaaaaa', 'bbbbbbbbbbb']);
  for (const m of Object.values(pub.moments)) {
    assert.equal('memo' in m, false);
    assert.equal('ticks' in m, false);
    assert.equal('put' in m, false);
  }
  assert.equal(pub.moments.aaaaaaaaaaa.shape, '하트');
  assert.deepEqual(pub.moments.aaaaaaaaaaa.people, ['카리나']);
  assert.equal(pub.moments.aaaaaaaaaaa.year, 2026);
  assert.equal(pub.moments.bbbbbbbbbbb.shape, '별');
  assert.deepEqual((await (await getShare(b)).json()).extras, pub, '로그인한 남도 같은 공개 투영');
  // 주인은 내 트리 번호로 전체 값을 읽는다.
  const own = (await (await getOwn()).json()).extras;
  assert.equal(own.loose[0].text, '떼어 둔 속마음');
  assert.equal(own.stayMomentKey, 'aaaaaaaaaaa');
  assert.equal(own.moments.aaaaaaaaaaa.memo, '비밀 메모');
  assert.equal(Number.isSafeInteger(own.moments.aaaaaaaaaaa.put), true);

  // 비공개 트리: 공개 주소는 403, 주인 읽기는 그대로.
  await server.visibilityRepo.set({ productId: 'lovetree', subjectId: 'subject-a', treeId: key, visibility: 'private' });
  let res = await getShare(guest);
  assert.equal(res.status, 403);
  assert.equal((await res.json()).error.code, 'share_private');
  assert.equal((await getOwn()).status, 200);
  await server.visibilityRepo.set({ productId: 'lovetree', subjectId: 'subject-a', treeId: key, visibility: 'public' });

  // 메모 공개 + 퍼가기 허용을 켜면 그때만 메모·ticks·보드 글이 보이고 loose·stay 는 여전히 빠진다.
  assert.equal((await put({ memoOpen: true, memoTake: true })).status, 200);
  const opened = (await (await getShare(guest)).json()).extras;
  assert.deepEqual([opened.memoOpen, opened.memoTake], [true, true]);
  assert.equal(opened.moments.aaaaaaaaaaa.memo, '비밀 메모');
  assert.equal('put' in opened.moments.aaaaaaaaaaa, false);
  assert.deepEqual(opened.moments.aaaaaaaaaaa.ticks, [{ line: 0, t: 3.5, who: '카리나' }]);
  assert.equal(opened.moments.bbbbbbbbbbb.memo, '둘째 메모');
  assert.deepEqual(opened.looks.board.words, ['보드 글']);
  assert.equal(opened.looks.board.ties[0].why, '실 까닭');
  assert.equal('loose' in opened, false);
  assert.equal('stayMomentKey' in opened, false);

  // 관리자가 숨긴 순간은 공개 읽기에서 빠지고 주인 읽기에는 남는다.
  await server.communityRepo.setMomentHidden({ productId: 'lovetree', subjectId: 'subject-a', treeId: key, momentId: 'aaaaaaaaaaa', hidden: true, actorSubjectId: 'subject-admin' });
  const hidden = (await (await getShare(guest)).json()).extras;
  assert.deepEqual(Object.keys(hidden.moments), ['bbbbbbbbbbb']);
  assert.ok((await (await getOwn()).json()).extras.moments.aaaaaaaaaaa);
  await server.communityRepo.setMomentHidden({ productId: 'lovetree', subjectId: 'subject-a', treeId: key, momentId: 'aaaaaaaaaaa', hidden: false, actorSubjectId: 'subject-admin' });

  // 차단: b 가 a 를 차단하면 b 의 공개 읽기는 404 share_unviewable(공유 링크 읽기와 같은 답), 손님은 그대로 200.
  await server.communityRepo.blockOwner({ productId: 'lovetree', blockerSubjectId: 'subject-b', blockedSubjectId: 'subject-a' });
  res = await getShare(b);
  assert.equal(res.status, 404);
  assert.equal((await res.json()).error.code, 'share_unviewable');
  assert.equal((await getShare(guest)).status, 200);
  await server.communityRepo.unblockOwner({ productId: 'lovetree', blockerSubjectId: 'subject-b', blockedSubjectId: 'subject-a' });

  // 운영이 숨긴 공유: 공개 읽기는 404, 주인 내 트리 읽기는 그대로.
  await server.communityRepo.setShareHidden({ productId: 'lovetree', shareId, hidden: true, actorSubjectId: 'subject-admin' });
  res = await getShare(guest);
  assert.equal(res.status, 404);
  assert.equal((await res.json()).error.code, 'share_not_found');
  assert.equal((await getOwn()).status, 200);
  await server.communityRepo.setShareHidden({ productId: 'lovetree', shareId, hidden: false, actorSubjectId: 'subject-admin' });
  assert.equal((await getShare(guest)).status, 200);

  // 제재(정지) 중인 주인: 공개 읽기는 404 로 막힌다.
  await server.communityRepo.applySanction({ productId: 'lovetree', subjectId: 'subject-a', kind: 'suspend', reason: 'test', endsAt: new Date(Date.now() + 86400000).toISOString(), actorSubjectId: 'subject-admin' });
  res = await getShare(guest);
  assert.equal(res.status, 404);
  assert.equal((await res.json()).error.code, 'share_not_found');

  // 탈퇴·삭제(작업공간 없음): 공유 행이 남아 있어도 404 tree_not_found.
  const shareRepo = createMemoryShareRepo();
  const goneShare = 't'.repeat(24);
  await shareRepo.create({ productId: 'lovetree', shareId: goneShare, subjectId: 'subject-gone', treeId: 'tree-gone', entryMomentId: 'aaaaaaaaaaa', view: 'book', momentCount: 2 });
  const visibilityRepo = createMemoryTreeVisibilityRepo();
  await visibilityRepo.set({ productId: 'lovetree', subjectId: 'subject-gone', treeId: 'tree-gone', visibility: 'public' });
  const noWorkspace = createV5TreeExtrasService({
    repo: createMemoryV5TreeExtrasRepo(), workspaceRepo: { load: async () => null }, shareRepo, visibilityRepo,
    communityRepo: createMemoryCommunityRepo(), productId: 'lovetree'
  });
  await assert.rejects(noWorkspace.readPublic({ shareId: goneShare }), (error) => error.status === 404 && error.code === 'tree_not_found');
});

// #3000 묶음 C: 트리를 지우면 그 트리의 5 전용 값도 함께 지워진다.
test('#3000 트리 전용 값: 트리를 삭제하면 최근 삭제에 있는 동안 가려지고, 완전히 삭제하면 그 트리 값만 없어진다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const a = await boot(server.origin); await a.login(); await a.call('current');
  const keep = await a.call('save', { tree: { name: '남는 트리', skin: 'mind', moments: [moment('aaaaaaaaaaa')] } });
  const gone = await a.call('save', { tree: { name: '지울 트리', skin: 'mind', moments: [moment('bbbbbbbbbbb')] } });
  const put = (key, extras) => a.context.fetch('/api/v5/tree-extras', {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ treeId: key, extras })
  });
  assert.equal((await put(keep.key, { skin: 'book', moments: { aaaaaaaaaaa: { start: 3, hit: 4.5, end: 9, whole: false, out: false, memo: '남는 메모', shape: '하트' } } })).status, 200);
  assert.equal((await put(gone.key, { skin: 'board', moments: { bbbbbbbbbbb: { start: 3, hit: 4.5, end: 9, whole: false, out: false, memo: '지울 메모', shape: '별' } } })).status, 200);
  assert.equal(server.extrasRepo.all().filter((row) => row.subjectId === 'subject-a').length, 2);

  const ws = await a.context.fetch('/api/workspace?features=bound-writes,delta-writes').then((r) => r.json());
  const patch = await a.context.fetch('/api/workspace', {
    method: 'PATCH', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ expectedRevision: ws.revision, clientKey: 'v5-rm-extras-1', expectedSubject: ws.subject, trees: { upsert: [], remove: [gone.key] } })
  });
  assert.equal(patch.status, 200);
  const rows = () => server.extrasRepo.all().filter((row) => row.subjectId === 'subject-a').map((row) => row.treeId);
  // #3115: 최근 삭제에 있는 동안은 읽히지 않되 서버가 지킨다.
  assert.equal((await a.context.fetch('/api/v5/tree-extras?treeId=' + gone.key)).status, 403);
  assert.deepEqual(rows(), [keep.key, gone.key]);
  const trashed = await a.context.fetch('/api/workspace?features=bound-writes,delta-writes').then((r) => r.json());
  const purge = await a.context.fetch('/api/workspace', {
    method: 'PATCH', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ expectedRevision: trashed.revision, clientKey: 'v5-rm-extras-2', expectedSubject: trashed.subject, trashAction: { kind: 'purge', ids: [trashed.state.trash[0].id] } })
  });
  assert.equal(purge.status, 200);
  assert.deepEqual(rows(), [keep.key], '완전히 삭제한 트리의 줄만 사라진다');
  assert.equal((await a.context.fetch('/api/v5/tree-extras?treeId=' + gone.key)).status, 403);
  const kept = await (await a.context.fetch('/api/v5/tree-extras?treeId=' + keep.key)).json();
  assert.equal(kept.extras.skin, 'book');
  assert.equal(kept.extras.moments.aaaaaaaaaaa.memo, '남는 메모');
});

// #3000 묶음 C: server-api.js 의 읽기·쓰기·기기 값 첫 이전 함수. 서버 값이 있으면 서버가 이긴다.
test('#3000 트리 전용 값: 기기에만 있던 값을 처음 로그인 때 한 번 올리고 서버 값이 있으면 서버가 이긴다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const a = await boot(server.origin); await a.login(); await a.call('current');
  const guest = await boot(server.origin);
  const one = await a.call('save', { tree: { name: '서버 트리', skin: 'mind', moments: [moment('aaaaaaaaaaa')] } });
  const two = await a.call('save', { tree: { name: '기기 트리', skin: 'mind', moments: [moment('ccccccccccc')] } });
  // 이 시험의 전제를 새 저장 길에 맞춘다: 심기(save)가 전용 값 줄을 함께 남기므로, tree2 는 그 줄을 지워
  //  '아직 기기에만 값이 있는 옛 기기' 상태로 만든다(tree1 줄은 남긴다 — 서버가 먼저 가진 쪽).
  await server.extrasRepo.deleteForMissingTrees({ productId: 'lovetree', subjectId: 'subject-a', treeIds: [one.key] });
  const save = async (treeId, part) => JSON.parse(JSON.stringify(await a.api.saveTreeExtras(treeId, part)));
  const read = async (who, q) => JSON.parse(JSON.stringify(await who.api.readTreeExtras(q)));

  // 서버에 먼저 저장된 값(tree1) + 기기에만 있던 값(tree2, 없는 트리).
  const savedOne = await save(one.key, { skin: 'book', kind: 'basic', memoOpen: false, moments: { aaaaaaaaaaa: { start: 3, hit: 4.5, end: 9, whole: false, out: false, memo: '서버 메모', shape: '하트' } } });
  assert.equal(savedOne.skin, 'book');
  a.context.localStorage.setItem('lt5.extra.subject-a', JSON.stringify({ trees: {
    [one.key]: { skin: 'board', kind: 'basic', memoOpen: true, open: true, loose: [{ memoKey: 'loose0000001', text: '로컬 메모' }], moments: { aaaaaaaaaaa: { start: 3, hit: 4.5, end: 9, whole: false, out: false, memo: '로컬 메모', shape: '별', liked: true } } },
    [two.key]: { kind: 'play', skin: 'play', genre: 'music', stay: 'ccccccccccc', anniversaryDate: '2026-11-21', play: { name: '기기 놀이', id: 'laugh' }, looks: { gauge: 'book' }, loose: [{ memoKey: 'loose0000002', text: '기기에서 떼어 둔 속마음' }], moments: { ccccccccccc: { start: 10, hit: 11, end: 20, whole: false, out: false, memo: '둘째 기기 메모', shape: '별', liked: true } } },
    unknownTreeId000000000000: { skin: 'board' }
  } }));
  const imported = JSON.parse(JSON.stringify(await a.api.importLocalExtras()));
  assert.deepEqual(imported.imported, [two.key]);
  assert.deepEqual(imported.skipped, [one.key]);
  assert.deepEqual(imported.ignored, ['unknownTreeId000000000000']);
  assert.deepEqual(imported.invalid, []);
  assert.equal(imported.done, true);
  assert.equal(a.context.localStorage.getItem('lt5.extrasImported.subject-a'), '1');

  // 서버가 이긴다: tree1 은 서버 값 그대로.
  const oneAfter = await read(a, { treeId: one.key });
  assert.equal(oneAfter.skin, 'book');
  assert.equal(oneAfter.moments.aaaaaaaaaaa.memo, '서버 메모');
  assert.equal(oneAfter.moments.aaaaaaaaaaa.shape, '하트');
  // 기기에만 있던 tree2 는 올라갔다(내 마음 liked 는 기기 전용이라 빠진다).
  const twoAfter = await read(a, { treeId: two.key });
  assert.deepEqual([twoAfter.skin, twoAfter.kind, twoAfter.genre, twoAfter.stayMomentKey, twoAfter.anniversaryDate], ['play', 'play', 'music', 'ccccccccccc', '2026-11-21']);
  assert.equal(twoAfter.play.name, '기기 놀이');
  assert.equal(twoAfter.looks.gauge, 'book');
  assert.deepEqual(twoAfter.loose.map((item) => item.text), ['기기에서 떼어 둔 속마음']);
  assert.equal(twoAfter.moments.ccccccccccc.memo, '둘째 기기 메모');
  assert.equal(twoAfter.moments.ccccccccccc.shape, '별');
  assert.equal('liked' in twoAfter.moments.ccccccccccc, false);

  // 두 번째 로그인에서는 다시 올리지 않는다(서버 요청 없음).
  const callsBefore = server.calls.length;
  const again = JSON.parse(JSON.stringify(await a.api.importLocalExtras()));
  assert.equal(again.done, true);
  assert.deepEqual(again.imported, []);
  assert.equal(server.calls.length, callsBefore);

  // 공개 읽기 함수와 부분 쓰기 함수도 같은 길로 동작한다.
  const { shareId } = await server.publish({ subjectId: 'subject-a', treeId: two.key });
  const pub = await read(guest, { shareId });
  assert.equal(pub.skin, 'play');
  assert.equal('loose' in pub, false);
  assert.equal('stayMomentKey' in pub, false);
  const updated = await save(two.key, { skin: 'shelf', moments: { ccccccccccc: { memo: '바뀐 메모' } } });
  assert.equal(updated.skin, 'shelf');
  assert.equal(updated.kind, 'play');
  assert.equal(updated.genre, 'music');
  assert.equal(updated.moments.ccccccccccc.memo, '바뀐 메모');
  assert.equal(updated.moments.ccccccccccc.start, 10);
});

test('#3000 놀이 표 확장: 2판 새 놀이 7종의 값이 저장·조회되고 기존 모양은 그대로다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' }); t.after(() => server.close());
  const a = await boot(server.origin); await a.login(); await a.call('current');
  const post = (body) => a.context.fetch('/api/v5/plays', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const base = { game: 'cup', version: 1, mode: '혼자', result: '우승!', turns: [] };
  for (const game of ['past', 'person', 'whothis', 'first', 'faces', 'cup', 'kin']) assert.equal((await post({ ...base, clientKey: 'k-new-' + game, game })).status, 201, game);
  const full = await post({ ...base, clientKey: 'k-full', made: true, genre: 'romance', who: '카리나', say: '  이 장면  ', data: { order: [0, 1, 2], wins: [2, 1], n: 3 }, versus: 'win', sourceShareId: SHARE, sourceKind: 'dare' });
  assert.equal(full.status, 201);
  const saved = (await full.json()).play;
  assert.deepEqual([saved.made, saved.genre, saved.who, saved.say, saved.versus, saved.sourceShareId, saved.sourceKind], [true, 'romance', '카리나', '이 장면', 'win', SHARE, 'dare']);
  assert.deepEqual(saved.data, { order: [0, 1, 2], wins: [2, 1], n: 3 });
  const legacy = server.playRepo.all().find((r) => r.clientKey === 'k-new-past');
  assert.deepEqual([legacy.made, legacy.genre, legacy.who, legacy.say, legacy.versus, legacy.sourceShareId, legacy.sourceKind, legacy.data], [false, '', '', '', '', null, '', {}]);
  const listed = (await a.context.fetch('/api/v5/plays').then((r) => r.json())).plays.find((p) => p.playId === saved.playId);
  assert.deepEqual([listed.made, listed.data], [true, { order: [0, 1, 2], wins: [2, 1], n: 3 }]);
  const api = JSON.parse(JSON.stringify(await a.api.savePlayFull({ clientKey: 'k-api', game: 'kin', version: 1, mode: '혼자', result: '끝!', turns: [], made: true, data: { met: '2024-01-01', with: ['카리나'] }, genre: 'music' })));
  assert.deepEqual([api.id, api.made, api.genre, api.data.met], ['kin', true, 'music', '2024-01-01']);
  server.rateLimiter.hits.clear();
  assert.equal((await post({ ...base, clientKey: 'k-big', data: { quiz: '가'.repeat(20001) } })).status, 413);
  assert.equal((await post({ ...base, clientKey: 'k-bad', data: { secret: 1 } })).status, 400);
  assert.equal((await post({ ...base, clientKey: 'k-kind', sourceKind: 'other' })).status, 400);
  assert.equal((await post({ ...base, clientKey: 'k-trunc', genre: '가'.repeat(30), who: '나'.repeat(30), say: '다'.repeat(130), versus: '라'.repeat(70) })).status, 201);
  const trunc = server.playRepo.all().find((r) => r.clientKey === 'k-trunc');
  assert.deepEqual([trunc.genre.length, trunc.who.length, trunc.say.length, trunc.versus.length], [24, 24, 120, 60]);
});

test('#3000 놀이 수: 같은 사람·같은 놀이·같은 날 한 번만 세고 공개 합계만 보여 준다', async (t) => {
  let clock = new Date('2026-12-20T09:00:00.000Z');
  const server = await startV5Server({ root: ROOT + 'public', now: () => clock }); t.after(() => server.close());
  const a = await boot(server.origin); await a.login(); await a.call('current');
  const b = await boot(server.origin); await b.login('subject-b'); await b.call('current');
  const guest = await boot(server.origin);
  const post = (who, body) => who.context.fetch('/api/v5/play-counts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const raw = (who, body) => fetch(new URL('/api/v5/play-counts', server.origin), { method: 'POST', headers: { 'content-type': 'application/json', cookie: [...who.jar].map(([k, v]) => `${k}=${v}`).join('; ') }, body: JSON.stringify(body) });
  let res = await guest.context.fetch('/api/v5/play-counts');
  assert.equal(res.status, 200); assert.deepEqual(await res.json(), { games: [], today: '2026-12-20' });
  assert.equal((await guest.context.fetch('/api/v5/play-counts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"game":"cup"}' })).status, 401);
  assert.equal((await raw(a, { game: 'cup' })).status, 403);
  res = await post(a, { game: 'cup', shareId: SHARE });
  assert.equal(res.status, 201); assert.deepEqual(await res.json(), { counted: true, duplicate: false, game: 'cup' });
  res = await post(a, { game: 'cup' });
  assert.equal(res.status, 200); assert.deepEqual(await res.json(), { counted: false, duplicate: true, game: 'cup' });
  assert.equal(server.playCountRepo.all().length, 1, '같은 사람·놀이·날은 한 줄');
  assert.equal((await post(b, { game: 'cup' })).status, 201); assert.equal((await post(a, { game: 'duo' })).status, 201);
  const pub = await (await guest.context.fetch('/api/v5/play-counts')).json();
  assert.deepEqual(pub, { games: [{ game: 'cup', total: 2, today: 2 }, { game: 'duo', total: 1, today: 1 }], today: '2026-12-20' });
  assert.equal(JSON.stringify(pub).includes('subject-a'), false);
  assert.deepEqual(JSON.parse(JSON.stringify(await a.api.countPlay('cup'))), { counted: false, duplicate: true, game: 'cup' });
  assert.deepEqual(JSON.parse(JSON.stringify(await a.api.playCounts({ game: 'cup' }))), { games: [{ game: 'cup', total: 2, today: 2 }], today: '2026-12-20' });
  clock = new Date('2026-12-21T09:00:00.000Z');
  assert.equal((await post(a, { game: 'cup' })).status, 201);
  assert.deepEqual((await (await guest.context.fetch('/api/v5/play-counts?game=cup')).json()).games, [{ game: 'cup', total: 3, today: 1 }]);
  assert.equal((await post(a, { game: 'nope' })).status, 400); assert.equal((await post(a, { game: 'cup', visitor: 'subject-x' })).status, 400);
  assert.equal((await post(a, { game: 'cup', shareId: 'bad' })).status, 400);
  server.rateLimiter.hits.clear();
  let last = 0; for (let i = 0; i < 11; i += 1) last = (await post(a, { game: 'cup' })).status;
  assert.equal(last, 429, '쓰기 한도');
});

test('#3000 2인 방: 긴 난수 코드·만료·상한·차례·차단 거절을 서버가 지킨다', async (t) => {
  let clock = new Date('2026-12-20T09:00:00.000Z');
  const server = await startV5Server({ root: ROOT + 'public', now: () => clock }); t.after(() => server.close());
  const a = await boot(server.origin); await a.login(); await a.call('current');
  const b = await boot(server.origin); await b.login('subject-b'); await b.call('current');
  const c = await boot(server.origin); await c.login('subject-c'); await c.call('current');
  const guest = await boot(server.origin);
  const post = (who, body) => who.context.fetch('/api/v5/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const raw = (who, body) => fetch(new URL('/api/v5/rooms', server.origin), { method: 'POST', headers: { 'content-type': 'application/json', cookie: [...who.jar].map(([k, v]) => `${k}=${v}`).join('; ') }, body: JSON.stringify(body) });
  assert.equal((await guest.context.fetch('/api/v5/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"game":"duo"}' })).status, 401);
  assert.equal((await raw(a, { game: 'duo' })).status, 403);
  assert.equal((await post(a, { action: 'create', game: 'laugh' })).status, 400);
  assert.equal((await post(a, { action: 'create', game: 'duo', visitor: 'x' })).status, 400);
  assert.equal((await post(a, { action: 'join', key: 'short' })).status, 400);
  assert.equal((await post(a, { action: 'join', key: 'x'.repeat(24) })).status, 404);
  let res = await post(a, { game: 'duo' }); assert.equal(res.status, 200);
  let room = (await res.json()).room;
  assert.match(room.key, /^[A-Za-z0-9_-]{24,64}$/);
  assert.deepEqual([room.game, room.role, room.paired, room.rev, room.done, room.turns.length, room.expiresAt], ['duo', 0, false, 0, false, 0, '2026-12-21T09:00:00.000Z']);
  assert.equal(JSON.stringify(room).includes('subject-a'), false, '계정 번호는 응답에 없다');
  // #3034 4): 로그인 전에도 방 상태만 본다 — 방 내용 없이 open·full·closed·expired.
  const peek = (key) => guest.context.fetch('/api/v5/rooms?key=' + encodeURIComponent(key));
  let pk = await peek(room.key); assert.equal(pk.status, 200); assert.deepEqual(await pk.json(), { room: { state: 'open' } }, '혼자인 방은 열림');
  assert.equal((await peek('short')).status, 400); assert.equal((await peek('x'.repeat(24))).status, 404);
  assert.equal((await post(b, { key: room.key })).status, 200);
  const bView = (await (await post(b, { key: room.key })).json()).room; assert.deepEqual([bView.role, bView.paired], [1, true]); assert.equal((await post(c, { key: room.key })).status, 403, '이미 두 사람이 있는 방');
  pk = await peek(room.key); assert.equal(pk.status, 200); assert.deepEqual(await pk.json(), { room: { state: 'full' } }, '두 사람이 차면 찬 방');
  assert.equal(JSON.stringify(await (await peek(room.key)).json()).includes('subject-a'), false, '방 상태에는 계정·내용이 없다');
  const item = { id: 'dQw4w9WgXcQ', start: 3, hit: 4.5, end: 9, whole: false, out: false, note: '한마디', memo: '비밀 메모', ticks: [{ t: 1 }], momentKey: 'mk-1' };
  assert.equal((await post(b, { key: room.key, rev: 0, turn: { item, label: '첫 차례' } })).status, 409, '호스트 차례에 게스트는 못 보낸다');
  res = await post(a, { key: room.key, rev: 0, turn: { item, label: '첫 차례' } }); assert.equal(res.status, 200);
  room = (await res.json()).room;
  assert.equal(room.rev, 1); assert.equal(room.turns[0].label, '첫 차례');
  assert.equal('memo' in room.turns[0].item, false, '메모는 방에 저장·전달하지 않는다'); assert.equal('ticks' in room.turns[0].item, false);
  assert.equal((await post(a, { key: room.key, rev: 0, turn: { end: true } })).status, 409); assert.equal((await post(c, { key: room.key, rev: 1, turn: { end: true } })).status, 403);
  assert.equal((await post(b, { key: room.key, rev: 1, turn: { item: { ...item, id: 'dQw4w9WgXcQ', start: 9, hit: 2, end: 10 } } })).status, 400);
  res = await post(b, { key: room.key, rev: 1, turn: { item: { ...item, start: 1, hit: 2, end: 5, note: '둘째' }, label: '둘째 차례' } }); assert.equal(res.status, 200); room = (await res.json()).room;
  assert.equal(room.rev, 2);
  const plain = { id: 'abcdefghijk', start: 0, hit: 1, end: 2, whole: false, out: false };
  assert.equal((await post(a, { key: room.key, rev: 2, turn: { item: plain } })).status, 200);
  assert.equal((await post(b, { key: room.key, rev: 3, turn: { item: plain } })).status, 200);
  assert.equal((await post(a, { key: room.key, rev: 4, turn: { item: plain } })).status, 200);
  res = await post(b, { key: room.key, rev: 5, turn: { end: true, label: '끝' } }); assert.equal(res.status, 200); room = (await res.json()).room;
  assert.deepEqual([room.rev, room.done, room.turns.length], [6, true, 6]);
  assert.equal((await post(a, { key: room.key, rev: 6, turn: { end: true } })).status, 409, '끝난 방');
  // 나가기·닫힌 방·참가자만
  let r2 = (await (await post(a, { game: 'duel' })).json()).room;
  assert.equal((await post(b, { key: r2.key, leave: true })).status, 403, '참가자가 아닌 사람은 못 나간다');
  assert.equal((await post(a, { key: r2.key, leave: true })).status, 200); assert.equal((await post(b, { key: r2.key })).status, 410, '닫힌 방');
  assert.deepEqual(await (await peek(r2.key)).json(), { room: { state: 'closed' } }, '나간 방은 닫힘');
  r2 = (await (await post(a, { game: 'duel' })).json()).room;
  assert.equal((await post(b, { key: r2.key })).status, 200); assert.equal((await post(c, { key: r2.key, leave: true })).status, 403); assert.equal((await post(a, { key: r2.key, leave: true })).status, 200);
  // 차단(양방향): 막힌 사이는 같은 방에 못 들어간다.
  await server.communityRepo.blockOwner({ productId: 'lovetree', blockerSubjectId: 'subject-b', blockedSubjectId: 'subject-a' });
  const blocked = (await (await post(b, { game: 'talk' })).json()).room;
  assert.equal((await post(a, { key: blocked.key })).status, 403);
  await server.communityRepo.unblockOwner({ productId: 'lovetree', blockerSubjectId: 'subject-b', blockedSubjectId: 'subject-a' }); assert.equal((await post(a, { key: blocked.key })).status, 200);
  // 호스트당 활성 방 5개 상한.
  for (let i = 0; i < 5; i += 1) assert.equal((await post(c, { game: 'duo' })).status, 200);
  assert.equal((await post(c, { game: 'duo' })).status, 409, '상한');
  // 만료: 24시간 뒤 410, 7일 넘은 방만 정리.
  const timed = (await (await post(b, { game: 'duel' })).json()).room;
  clock = new Date(clock.getTime() + 24 * 60 * 60 * 1000 + 1);
  res = await post(a, { key: timed.key }); assert.equal(res.status, 410); assert.equal((await res.json()).error.code, 'room_expired');
  assert.deepEqual(await (await peek(timed.key)).json(), { room: { state: 'expired' } }, '시간이 끝난 방은 만료');
  assert.equal(await server.roomService.prune(), 0, '7일 전 만료된 방만 정리한다'); clock = new Date(clock.getTime() + 7 * 24 * 60 * 60 * 1000 + 1);
  assert.ok(await server.roomService.prune() >= 1);
  const apiRoom = JSON.parse(JSON.stringify(await a.api.room({ game: 'duo' }))); assert.match(apiRoom.key, /^[A-Za-z0-9_-]{24,64}$/);
  const apiJoin = JSON.parse(JSON.stringify(await b.api.room({ key: apiRoom.key }))); assert.equal(apiJoin.role, 1);
});

// #3000 묶음 D: 러브트리 5 사람 모으기(lovetree_v5_collects)·빠졌다(lovetree_v5_falls)·러비 목록.
// 주인만 쓰고(비로그인 401 · 남의 출처 403), 공개 목록은 공개 아이디만 내보내며 차단(양쪽)·제재·비공개를 뺀다.
test('#3000 묶음 D 사람 API: 모으기·빠졌다는 주인만 쓰고, 러비 목록·수집가는 공개 아이디만 · 차단·제재·비공개를 뺀다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public', handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c' } });
  t.after(() => server.close());
  const stamp = '2026-12-20T00:00:00.000Z';
  const treeDoc = (id, title) => ({
    version: 1, prefs: {}, trees: [{
      id, subject: '나', title, createdAt: stamp, updatedAt: stamp, coverMomentId: id + '-m1', openView: undefined, coverDesign: '', inbox: false,
      moments: [
        { id: id + '-m1', url: 'https://www.youtube.com/watch?v=' + VIDEO, title: '에스파 카리나 무대', note: '한마디', emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId: null },
        { id: id + '-m2', url: 'https://www.youtube.com/watch?v=' + VIDEO, title: '리센느 원이 직캠', note: '두번째', emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId: id + '-m1' }
      ]
    }]
  });
  for (const [subjectId, id] of [['subject-a', 'treeA'], ['subject-b', 'treeB'], ['subject-c', 'treeC']]) {
    const saved = await server.repo.commit({ productId: 'lovetree', subjectId, doc: treeDoc(id, '공개 트리 ' + id), expectedRevision: 0, clientKey: 'seed-' + id, requestHash: 'h-' + id });
    assert.equal(saved.status, 'saved');
  }
  const SHARE_A = 'share' + 'A'.repeat(20), SHARE_B = 'share' + 'B'.repeat(20), SHARE_C = 'share' + 'C'.repeat(20);
  await server.publish({ subjectId: 'subject-a', treeId: 'treeA', shareId: SHARE_A });
  await server.publish({ subjectId: 'subject-b', treeId: 'treeB', shareId: SHARE_B });
  await server.publish({ subjectId: 'subject-c', treeId: 'treeC', shareId: SHARE_C });
  // 팔로우: tester_b 가 tester_a 를, tester_c 가 tester_a 를 따른다(총계 2).
  server.followRepo.seed({ productId: 'lovetree', followerSubjectId: 'subject-b', followeeSubjectId: 'subject-a' });
  server.followRepo.seed({ productId: 'lovetree', followerSubjectId: 'subject-c', followeeSubjectId: 'subject-a' });

  const a = await boot(server.origin);
  await a.login();
  assert.equal((await a.call('current'))?.name, 'tester_a', '로그인한 나')
  const send = async (who, path, method, body, headers = {}) => {
    const init = { method, headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers } };
    if (body !== undefined) init.body = JSON.stringify(body);
    const res = await who.context.fetch(path, init);
    return { status: res.status, json: await res.json().catch(() => null) };
  };
  const guest = await boot(server.origin);

  // 1) 러비 목록: 공개 트리가 있는 회원만(공개 아이디 있는 계정만), 팔로워 총계·트리 수를 센 그대로.
  // #3060 A-1: 손님에게는 러비 목록을 주지 않는다(빈 목록 200). 로그인한 사람 기준으로 잰다.
  const guestList = await send(guest, '/api/v5/lovees', 'GET');
  assert.deepEqual([guestList.status, guestList.json], [200, { lovees: [] }], '손님 러비 목록은 빈 목록 200');
  const list = await send(a, '/api/v5/lovees', 'GET');
  assert.equal(list.status, 200);
  const byHandle = new Map(list.json.lovees.map((x) => [x.handle, x]));
  assert.deepEqual([...byHandle.keys()].sort(), ['tester_a', 'tester_b', 'tester_c'], '공개 트리가 있는 회원만 나온다');
  assert.deepEqual(byHandle.get('tester_a'), { handle: 'tester_a', followers: 2, trees: 1 }, '팔로워 총계 2 · 트리 1');
  assert.equal(byHandle.get('tester_b').followers, 0);
  assert.deepEqual(await a.call('lovees'), list.json.lovees.map((x) => ({ who: x.handle, followers: x.followers, trees: x.trees })), 'server-api 도 같은 모양으로 받는다');
  // 공개 트리를 내리면(비공개) 러비 목록에서 빠진다.
  await server.visibilityRepo.set({ productId: 'lovetree', subjectId: 'subject-c', treeId: 'treeC', visibility: 'private' });
  const afterPrivate = await send(a, '/api/v5/lovees', 'GET');
  assert.deepEqual(afterPrivate.json.lovees.map((x) => x.handle).sort(), ['tester_a', 'tester_b'], '비공개로 내린 트리의 주인은 빠진다');
  await server.visibilityRepo.set({ productId: 'lovetree', subjectId: 'subject-c', treeId: 'treeC', visibility: 'public' });

  // 2) 모으기: 비로그인 401 · 남의 출처 403 · 주인은 되고, 사람 이름표는 정해진 것만.
  assert.equal((await send(guest, '/api/v5/collects', 'PUT', { person: 'karina', on: true })).status, 401, '비로그인 쓰기 401');
  assert.equal((await send(a, '/api/v5/collects', 'PUT', { person: 'karina', on: true }, { origin: 'https://evil.example' })).status, 403, '허용되지 않은 출처 403');
  assert.equal((await send(a, '/api/v5/collects', 'PUT', { person: 'karina', on: true }, { origin: server.origin })).status, 200);
  assert.equal((await send(a, '/api/v5/collects', 'PUT', { person: 'nobody', on: true }, { origin: server.origin })).status, 404, '없는 사람 404');
  assert.equal((await send(a, '/api/v5/collects', 'PUT', { person: 'BAD NAME', on: true }, { origin: server.origin })).status, 400, '잘못된 이름 400');
  assert.deepEqual(await a.call('collects'), ['karina'], '내가 모으는 사람 목록');
  assert.deepEqual(await guest.call('collects'), [], '비로그인은 빈 목록');
  assert.deepEqual((await send(a, '/api/v5/collects', 'PUT', { person: 'karina', on: false }, { origin: server.origin })).json.people, [], '모으기 끄기');
  assert.deepEqual((await send(a, '/api/v5/collects', 'PUT', { person: 'karina', on: true }, { origin: server.origin })).json.people, ['karina']);
  // 다른 두 사람도 카리나를 모은다(수집가 목록 시험).
  await server.peopleService.setCollect({ subjectId: 'subject-b', body: { person: 'karina', on: true } });
  await server.peopleService.setCollect({ subjectId: 'subject-c', body: { person: 'karina', on: true } });

  // 3) 사람 화면: 수집가는 공개 아이디만 · 내가 모으는지 · 오늘 빠졌다 수.
  // #3060 A-1: 손님에게는 사람 화면을 주지 않는다(빈 모양 200) — 모양은 그대로, 내용만 빈다.
  const guestPerson = await send(guest, '/api/v5/people?person=karina', 'GET');
  assert.deepEqual([guestPerson.status, guestPerson.json], [200, { person: 'karina', on: false, fallsToday: 0, collectors: [] }], '손님 사람 화면은 빈 모양 200');
  assert.equal((await send(guest, '/api/v5/people?person=nobody', 'GET')).status, 404, '손님도 없는 사람은 404');
  assert.equal((await send(guest, '/api/v5/people?person=' + encodeURIComponent('카리나'), 'GET')).status, 400, '손님도 틀린 이름은 400');
  const karina = (await send(a, '/api/v5/people?person=karina', 'GET')).json;
  assert.deepEqual(karina.collectors.map((c) => c.handle).sort(), ['tester_a', 'tester_b', 'tester_c'], '수집가 3명(공개 아이디만)');
  assert.equal(karina.on, true, '로그인한 나는 모으는 중');
  assert.equal(karina.fallsToday, 0);
  assert.deepEqual(Object.keys(karina.collectors[0]), ['handle'], '응답에는 공개 아이디만 싣는다');
  assert.equal((await a.call('person', { person: 'karina' })).on, true, '로그인한 나는 모으는 중');

  // 차단(양쪽): tester_a 가 tester_b 를 막으면 tester_a 화면의 수집가에서 tester_b 가 빠지고, tester_b 화면에서도 tester_a 가 빠진다.
  await server.communityRepo.blockOwner({ productId: 'lovetree', blockerSubjectId: 'subject-a', blockedSubjectId: 'subject-b' });
  assert.deepEqual((await a.call('person', { person: 'karina' })).collectors.map((c) => c.who).sort(), ['tester_a', 'tester_c'], '막은 사람은 수집가 목록에서 빠진다');
  const b = await boot(server.origin);
  await b.login('subject-b');
  assert.equal((await b.call('current'))?.name, 'tester_b');
  assert.deepEqual((await b.call('person', { person: 'karina' })).collectors.map((c) => c.who).sort(), ['tester_b', 'tester_c'], '막힌 쪽에서도 상대가 빠진다(양쪽)');
  await server.communityRepo.unblockOwner({ productId: 'lovetree', blockerSubjectId: 'subject-a', blockedSubjectId: 'subject-b' });

  // 제재: 정지된 회원은 수집가 목록과 러비 목록에서 빠진다.
  await server.communityRepo.applySanction({ productId: 'lovetree', subjectId: 'subject-b', kind: 'suspend', reason: '시험', endsAt: new Date(Date.now() + 86400000).toISOString(), actorSubjectId: 'admin', at: stamp });
  assert.deepEqual((await a.call('person', { person: 'karina' })).collectors.map((c) => c.who).sort(), ['tester_a', 'tester_c'], '제재 중인 회원의 수집가 줄은 빠진다');
  assert.deepEqual((await send(a, '/api/v5/lovees', 'GET')).json.lovees.map((x) => x.handle).sort(), ['tester_a', 'tester_c'], '제재 중인 회원은 러비 목록에서도 빠진다');

  // 4) 빠졌다: 비로그인 401 · 하루 한 번 · 사람별 합계만 공개.
  assert.equal((await send(guest, '/api/v5/falls', 'POST', { person: 'karina' }, { origin: server.origin })).status, 401, '비로그인 빠졌다 401');
  const first = await send(a, '/api/v5/falls', 'POST', { person: 'karina' }, { origin: server.origin });
  assert.deepEqual([first.status, first.json.n, first.json.created], [200, 1, true]);
  const again = await send(a, '/api/v5/falls', 'POST', { person: 'karina' }, { origin: server.origin });
  assert.deepEqual([again.json.n, again.json.created], [1, false], '같은 날 두 번째는 세지 않는다');
  const twice = (await send(b, '/api/v5/falls', 'POST', { person: 'karina' }, { origin: server.origin })).json;
  assert.deepEqual([twice.n, twice.created], [2, true], '다른 사람이 누르면 하나 더');
  const today = await send(a, '/api/v5/falls', 'GET');
  assert.deepEqual(today.json.rows, [{ personId: 'karina', n: 2 }], '오늘 합계만 공개');
  assert.deepEqual(await a.call('crushes'), [{ person: 'karina', n: 2 }]);
  // #3060 A-1: 손님에게는 오늘 빠졌다 순위를 주지 않는다 — 빈 목록 200.
  const guestToday = await send(guest, '/api/v5/falls', 'GET');
  assert.deepEqual([guestToday.status, guestToday.json.rows], [200, []], '손님 빠졌다 순위는 빈 목록 200');
  assert.deepEqual(await guest.call('crushes'), [], '손님 crushes 빈 목록');
  assert.equal((await send(a, '/api/v5/falls', 'POST', { person: 'nobody' }, { origin: server.origin })).status, 404);
  // 서버에 남는 것은 공개 아이디뿐 — 표에는 계정 번호만 있고 응답 어디에도 이메일·내부 이름이 없다.
  const raw = JSON.stringify([list.json, karina, today.json]);
  assert.ok(!raw.includes('subject-'), '응답에 내부 계정 번호가 없다');
});

// #3000 묶음 D: 서버 시작 경로(server/index.js)가 5 서비스를 모두 정의한 뒤에 듣는다.
// 번들만 설치한 배포 판에서 v5PeopleService 가 정의 전에 쓰여 ReferenceError 로 죽던 자리를 잡는다(가짜 pg 로 DB 없이 띄운다).
test('#3000 서버 시작: server/index.js 가 DB 없이 떠서 /healthz 200 을 주고 5 사람·놀이 수 경로가 이어져 있다', { timeout: 90000 }, async (t) => {
  const { spawn } = await import('node:child_process');
  const net = await import('node:net');
  const port = await new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => { const free = probe.address().port; probe.close(() => resolve(free)); });
  });
  const child = spawn(process.execPath, [
    '--import', './tests/helpers/pg-stub.mjs',
    './server/index.js'
  ], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), LOVETREE_PRODUCT_ID: 'lovetree', LOVETREE_DATABASE_URL: 'postgres://stub:stub@127.0.0.1:1/stub' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let out = '';
  child.stdout.on('data', (chunk) => { out += chunk; });
  child.stderr.on('data', (chunk) => { out += chunk; });
  t.after(() => { if (child.exitCode === null) { try { child.kill('SIGTERM'); } catch {} } });
  let res = null;
  for (let i = 0; i < 100 && child.exitCode === null; i += 1) {
    try { res = await fetch(`http://127.0.0.1:${port}/healthz`); if (res.ok) break; } catch {}
    await new Promise((r) => setTimeout(r, 300));
  }
  assert.ok(res && res.status === 200, '서버가 떴다: ' + out.slice(-600));
  assert.deepEqual(await res.json(), { ok: true, db: true, status: 'ok' });
  // 5 사람 경로가 핸들러 표에 이어져 실제로 답한다(정의를 빠뜨리면 여기서 404 로 드러난다).
  const lovees = await fetch(`http://127.0.0.1:${port}/api/v5/lovees`);
  assert.equal(lovees.status, 200);
  assert.deepEqual(await lovees.json(), { lovees: [] });
  const gone = await fetch(`http://127.0.0.1:${port}/api/v5/people?person=nobody`);
  assert.equal(gone.status, 404, '없는 사람은 404 로 답한다(경로가 살아 있다)');
  // 5 놀이 수 경로도 핸들러 표에 이어져 실제로 답한다(정의를 빠뜨리면 여기서 404 로 드러난다).
  const counts = await fetch(`http://127.0.0.1:${port}/api/v5/play-counts`);
  assert.equal(counts.status, 200, '놀이 수 경로가 살아 있다: ' + out.slice(-600));
  assert.ok(Array.isArray((await counts.json()).games), '놀이 수 응답 모양');
  // #3021: 발견 게시물 경로도 핸들러 표에 이어져 실제로 답한다(비공개만 있으니 빈 목록).
  const discoveries = await fetch(`http://127.0.0.1:${port}/api/v5/discoveries`);
  assert.equal(discoveries.status, 200, '발견 경로가 살아 있다: ' + out.slice(-600));
  assert.deepEqual(await discoveries.json(), { discoveries: [] });
  // #3021 5번: 세계 첫눈 지도용 공개 집계 경로도 살아 있다.
  const countries = await fetch(`http://127.0.0.1:${port}/api/v5/discoveries/countries`);
  assert.equal(countries.status, 200, '나라 집계 경로가 살아 있다: ' + out.slice(-600));
  assert.deepEqual(await countries.json(), { countries: [], total: 0 });
  // #3021 6번(취향 월드컵): 월드컵 목록 경로가 살아 있다.
  const cups = await fetch(`http://127.0.0.1:${port}/api/v5/cups`);
  assert.equal(cups.status, 200, '월드컵 경로가 살아 있다: ' + out.slice(-600));
  assert.deepEqual(await cups.json(), { cups: [] });
  // #3021 5·7번: 계정별 동의 경로는 로그인 없으면 401 로 답한다(경로가 없으면 404).
  const consent = await fetch(`http://127.0.0.1:${port}/api/v5/country-consent`);
  assert.equal(consent.status, 401, '나라 공개 동의 경로가 살아 있다: ' + out.slice(-600));
  const match = await fetch(`http://127.0.0.1:${port}/api/v5/match-prefs`);
  assert.equal(match.status, 401, '매칭 동의 경로가 살아 있다: ' + out.slice(-600));
  child.kill('SIGTERM');
  await new Promise((resolve) => child.once('exit', resolve));
  assert.ok(!/ReferenceError/.test(out), '시작 중 정의 오류 없음: ' + out.slice(-600));
});

// #3021: 샘플 층(sample-api.js)은 로컬 정적 확인용이다. 운영 주소에서는 서버가 답하지 않아도 샘플 자료를 쓰지 않는다.
test('#3021 account 층 고르기: 운영 주소에서는 서버가 답하지 않아도 샘플이 아니라 서버 층만 쓴다', async () => {
  const loadAccount = async (location) => {
    const context = vm.createContext({
      console, JSON, Object, Promise, String, Error,
      location,
      ServerApi: { probe: async () => false, mode: () => 'none', call: async (m) => 'server:' + m },
      SampleApi: { call: async (m) => 'sample:' + m }
    });
    vm.runInContext(await readFile(ROOT + 'public/v5/account.js', 'utf8'), context, { filename: 'account.js' });
    return vm.runInContext('account', context);
  };
  // 운영 주소(https://lovetree.padiem.net/v5/): 서버가 답하지 않아도 서버 층만.
  const prod = await loadAccount({ pathname: '/v5/', search: '', hostname: 'lovetree.padiem.net', protocol: 'https:', assign() {} });
  assert.equal(prod.sampleLayer(), false, '운영 주소는 샘플 층을 쓰지 않는다');
  assert.equal(prod.server(), true, '운영 주소는 서버 층이다');
  assert.deepEqual(await prod.list(), 'server:list', '프로브가 실패해도 샘플로 떨어지지 않는다');
  // 로컬 정적 확인(127.0.0.1·localhost·file): 서버가 없으면 샘플 층.
  for (const location of [
    { pathname: '/v5/', search: '', hostname: '127.0.0.1', protocol: 'http:', assign() {} },
    { pathname: '/v5/', search: '', hostname: 'localhost', protocol: 'http:', assign() {} },
    { pathname: '/v5/index.html', search: '', hostname: '', protocol: 'file:', assign() {} }
  ]) {
    const local = await loadAccount(location);
    assert.equal(local.sampleLayer(), true, '로컬 정적 확인 자리: ' + location.hostname);
    assert.equal(local.server(), false, '로컬 정적 확인은 서버 층이 아니다: ' + location.hostname);
    assert.deepEqual(await local.list(), 'sample:list', '로컬 정적 확인은 샘플 층을 쓴다');
  }
});

test('#3000 묶음 C 쪽지 서버 연결: 메모·줄별 시각(ticks)이 트리 전용 값 표에 남고, 공개 읽기는 memoOpen 일 때만 메모를 준다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const a = await boot(server.origin); await a.login(); await a.call('current');
  const guest = await boot(server.origin);
  const one = await a.call('save', { tree: { name: '쪽지 트리', skin: 'mind', moments: [moment('aaaaaaaaaaa'), moment('bbbbbbbbbbb', 10, 20)] } });
  // 쪽지 두 줄 + 줄별 시각: change 가 트리 전용 값(lovetree_v5_tree_extras)으로 올라간다.
  await a.call('change', { treeKey: one.key, momentKey: 'aaaaaaaaaaa', change: { memo: '첫 줄\n둘째 줄', ticks: [{ line: 0, t: 2.5 }, { line: 1, t: 7 }] } });
  const mine = await a.api.readTreeExtras({ treeId: one.key });
  assert.equal(mine.moments.aaaaaaaaaaa.memo, '첫 줄\n둘째 줄');
  assert.deepEqual([...mine.moments.aaaaaaaaaaa.ticks].map((x) => [x.line, x.t]), [[0, 2.5], [1, 7]]);
  // 공개 읽기: memoOpen 이 아니면 메모·ticks 가 빠진다(서버 규칙).
  const { shareId } = await server.publish({ subjectId: 'subject-a', treeId: one.key });
  const hidden = await guest.api.readTreeExtras({ shareId });
  assert.equal(hidden.moments.aaaaaaaaaaa?.memo, undefined, '공개 전에는 메모가 오지 않는다');
  // 주인이 메모를 공개하면 공개 읽기에도 메모가 온다.
  await a.api.saveTreeExtras(one.key, { memoOpen: true });
  const shown = await guest.api.readTreeExtras({ shareId });
  assert.equal(shown.memoOpen, true);
  assert.equal(shown.moments.aaaaaaaaaaa.memo, '첫 줄\n둘째 줄');
  assert.deepEqual([...shown.moments.aaaaaaaaaaa.ticks].map((x) => [x.line, x.t]), [[0, 2.5], [1, 7]]);
  // 기념일 · 머무는 순간 · 장르도 같은 표에 남는다.
  await a.api.saveTreeExtras(one.key, { anniversaryDate: '2026-12-01', stayMomentKey: 'bbbbbbbbbbb', genre: 'night' });
  const got = await a.api.readTreeExtras({ treeId: one.key });
  assert.deepEqual([got.anniversaryDate, got.stayMomentKey, got.genre], ['2026-12-01', 'bbbbbbbbbbb', 'night']);
});

test('#3000 묶음 C 보기 허용 목록: 길(path)이 서버에 저장되어 다른 기기에도 남고, 허용 밖 모양은 400 이다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const a = await boot(server.origin); await a.login(); await a.call('current');
  const one = await a.call('save', { tree: { name: '길 트리', skin: 'mind', moments: [moment('aaaaaaaaaaa')] } });
  // 보기 바꾸기: 길(path) — 12-20 에 서버 허용 목록(V5_TREE_SKINS)에 들어갔다.
  await a.call('look', { treeKey: one.key, skin: 'path' });
  const mine = await a.api.readTreeExtras({ treeId: one.key });
  assert.equal(mine.skin, 'path', '서버 표에 path 가 저장된다');
  // 다른 기기(기기 캐시 없음)에도 서버 값으로 보인다.
  const b = await boot(server.origin); await b.login(); await b.call('current');
  const [seen] = await b.call('list');
  assert.equal(seen.skin, 'path', '다른 기기의 목록에도 길(path)이 보인다');
  const opened = await b.call('tree', { treeKey: one.key });
  assert.equal(opened.skin, 'path', '다른 기기에서 연 트리도 길(path)이다');
  // 허용 밖 값은 400 이고 기존 값은 그대로다.
  await assert.rejects(() => a.api.saveTreeExtras(one.key, { skin: 'neon' }), (error) => String(error.message) === '400');
  assert.equal((await a.api.readTreeExtras({ treeId: one.key })).skin, 'path', '거절된 뒤에도 path 그대로');

});

test('#3063 5.1 벚꽃·별밤: 두 모양이 서버에 저장·읽히고, /v5/ 가 모양을 바꾸지 않고 다른 값만 고쳐도, 4.1 이 트리를 저장해도 그대로 남는다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const a = await boot(server.origin); await a.login(); await a.call('current');
  const one = await a.call('save', { tree: { name: '벚꽃 트리', skin: 'mind', moments: [moment('aaaaaaaaaaa'), moment('bbbbbbbbbbb', 10, 20)] } });
  const two = await a.call('save', { tree: { name: '별밤 트리', skin: 'mind', moments: [moment('ccccccccccc')] } });
  // 5.1 이 고른 두 모양: 서버 허용 목록(V5_TREE_SKINS)에 들어 저장·읽기가 된다.
  await a.api.saveTreeExtras(one.key, { skin: 'blossom' });
  await a.api.saveTreeExtras(two.key, { skin: 'starry' });
  assert.equal((await a.api.readTreeExtras({ treeId: one.key })).skin, 'blossom');
  assert.equal((await a.api.readTreeExtras({ treeId: two.key })).skin, 'starry');
  // 허용 밖 값은 여전히 400 이고 저장된 값은 그대로다.
  await assert.rejects(() => a.api.saveTreeExtras(one.key, { skin: 'sakura' }), (error) => String(error.message) === '400');
  assert.equal((await a.api.readTreeExtras({ treeId: one.key })).skin, 'blossom', '거절된 뒤에도 blossom 그대로');

  // /v5/ 로 여는 다른 기기(기기 캐시 없음): 트리 값은 blossom 그대로 받는다(화면은 shape.js shapeOf 가 love 로 그린다).
  const v5 = await boot(server.origin); await v5.login(); await v5.call('current');
  const opened = await v5.call('tree', { treeKey: one.key });
  assert.equal(opened.skin, 'blossom', '/v5/ 가 받은 트리 값은 blossom');
  // 모양 바꾸기 없이 다른 값만 고친다: 순간 메모(change) · 기기 우선 저장(saveExtras: 장르·메모 공개).
  await v5.call('change', { treeKey: one.key, momentKey: 'aaaaaaaaaaa', change: { memo: '5 에서 쓴 메모' } });
  await v5.api.saveExtras(one.key, { genre: 'night', memoOpen: true });
  const afterV5 = await v5.api.readTreeExtras({ treeId: one.key });
  assert.equal(afterV5.skin, 'blossom', '/v5/ 에서 다른 값만 고쳐 저장해도 love 로 덮이지 않는다');
  assert.equal(afterV5.moments.aaaaaaaaaaa.memo, '5 에서 쓴 메모');
  assert.equal(afterV5.genre, 'night');
  // 순간을 하나 더하고 이름을 바꿔 트리를 다시 저장해도 그대로다.
  await v5.call('add', { treeKey: one.key, moments: [moment('ddddddddddd', 30, 40)] });
  await v5.call('rename', { treeKey: one.key, name: '5 에서 바꾼 이름' });
  const again = await v5.call('tree', { treeKey: one.key });
  assert.equal(again.moments.length, 3, '순간이 하나 더해졌다');
  assert.equal((await v5.api.readTreeExtras({ treeId: one.key })).skin, 'blossom', '/v5/ 에서 순간을 더하고 이름을 바꿔도 blossom');

  // 4.1 이 같은 트리를 저장한다(워크스페이스 PATCH: 제목 바꾸기). 트리 전용 값 줄은 지워지지도 덮이지도 않는다.
  const ws = await a.context.fetch('/api/workspace?features=bound-writes,delta-writes').then((r) => r.json());
  const tree41 = ws.state.trees.find((x) => x.id === one.key);
  const patch = await a.context.fetch('/api/workspace', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ expectedRevision: ws.revision, clientKey: 'v41-rename-blossom', expectedSubject: ws.subject, trees: { upsert: [{ ...tree41, title: '4.1 에서 바꾼 이름', updatedAt: new Date().toISOString() }], remove: [] } }) });
  assert.equal(patch.status, 200, '4.1 저장 성공');
  const after41 = await a.api.readTreeExtras({ treeId: one.key });
  assert.equal(after41.skin, 'blossom', '4.1 에서 저장해도 blossom 그대로');
  assert.equal(after41.moments.aaaaaaaaaaa.memo, '5 에서 쓴 메모');
  assert.equal((await a.api.readTreeExtras({ treeId: two.key })).skin, 'starry', '다른 트리의 starry 도 그대로');
  const seen = await v5.api.readTreeExtras({ treeId: one.key });
  assert.equal(seen.skin, 'blossom');
});

// #3000 묶음 B: 화면이 쓰는 기기 우선 저장(saveExtras)은 서버가 거절하면 조용히 삼키지 않고 알린다.
// (쪽지 공개처럼 사용자가 누른 저장이 429 등으로 거절됐는데 성공한 줄 알고 지나가면 안 된다.)
test('#3000 묶음 B 저장 실패: 기기 우선 저장은 서버가 거절하면 기기 값을 남기고 오류를 올린다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public', fail: (path, method) => path === '/api/v5/tree-extras' && method === 'PUT' ? 503 : 0 });
  t.after(() => server.close());
  const a = await boot(server.origin); await a.login(); await a.call('current');
  const one = await a.call('save', { tree: { name: '실패 트리', skin: 'mind', moments: [moment('aaaaaaaaaaa')] } });
  await assert.rejects(() => a.api.saveExtras(one.key, { memoOpen: true }), (error) => String(error.message) === '503', '서버 거절을 조용히 넘기지 않는다');
  const local = await a.api.readExtras({ treeId: one.key });
  assert.equal(local?.memoOpen, true, '기기 값은 남는다');
});

test('#3000 묶음 F 축하 공유 상태: 주인만 쓰고, 공개 읽기는 공유 주소로 되며, bare 면 메모성 값이 빠지고 취소·비공개·남의 변경은 막힌다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const a = await boot(server.origin); await a.login(); await a.call('current');
  const b = await boot(server.origin); await b.login('subject-b'); await b.call('current');
  const guest = await boot(server.origin);
  const one = await a.call('save', { tree: { name: '축하 트리', skin: 'mind', moments: [moment('aaaaaaaaaaa')] } });
  const shareId = await a.api.shareTree(one.key);
  assert.match(shareId, /^[\w-]{20,64}$/, '4.1 공유 행의 shareId 를 그대로 쓴다');
  const saved = await a.api.saveShareState(shareId, {
    form: 'heart', n: 30, days: 5, template: 'mind', skin: 'mind', bare: true, at: 'aaaaaaaaaaa',
    looks: { memoView: 'letter', fold: { aaaaaaaaaaa: 'o' }, pins: { x: { m: 'mind', x: 1, y: 2 } }, whys: ['까닭'], mv: { aaaaaaaaaaa: ['tv', ''] }, board: { words: [{ text: '비밀 글', x: 1, y: 2 }], ties: [{ a: 'aaaaaaaaaaa', b: 'aaaaaaaaaaa', why: '비밀 까닭' }], paper: 1 } }
  });
  assert.deepEqual([saved.form, saved.n, saved.days, saved.bare], ['heart', 30, 5, true]);
  // bare(메모 빼고 공유)면 메모성 값(보드 글·실 까닭·접기·핀)이 저장되지 않는다.
  const looks = saved.looks;
  assert.equal(looks.memoView, 'letter', '메모와 상관없는 모양 값은 남는다');
  assert.equal('fold' in looks, false, '접기 빠짐');
  assert.equal('pins' in looks, false, '핀 빠짐');
  assert.equal('whys' in looks, false, '까닭 빠짐');
  assert.equal('mv' in looks, false, '속마음의 모양 빠짐');
  assert.deepEqual(looks.board.words, [], '보드 글 빠짐');
  assert.equal(looks.board.ties[0].why, '', '실 까닭 빠짐');
  assert.equal(looks.board.paper, 1);
  // 다른 사람·로그인 전이 바꾸려 하면 막힌다(403 / 401).
  await assert.rejects(() => b.api.saveShareState(shareId, { form: 'star', n: 1, days: 1 }), (error) => String(error.message) === '403');
  await assert.rejects(() => guest.api.saveShareState(shareId, { form: 'star', n: 1, days: 1 }), (error) => ['401', '403'].includes(String(error.message)));
  // 공개 읽기(게스트·다른 회원): 축하 상태가 보인다.
  const seen = await guest.api.shareState(shareId);
  assert.deepEqual([seen.form, seen.n, seen.days, seen.bare], ['heart', 30, 5, true]);
  assert.equal((await b.api.shareState(shareId)).form, 'heart');
  // 허용 밖 값은 400.
  await assert.rejects(() => a.api.saveShareState(shareId, { form: 'heart', n: 0, days: 1 }), (error) => String(error.message) === '400');
  await assert.rejects(() => a.api.saveShareState(shareId, { form: 'heart', n: 30 }), (error) => String(error.message) === '400');
  await assert.rejects(() => a.api.saveShareState(shareId, { form: 'diamond', n: 1, days: 1 }), (error) => String(error.message) === '400');
  // 주인이 바꾸면 같은 공유 주소가 새 값으로 보인다(만들기·바꾸기 같은 길).
  const changed = await a.api.saveShareState(shareId, { form: 'star', n: 100, days: 13, template: 'mind', skin: 'mind', bare: false, looks: { fold: { a: 'o' } } });
  // #3192: 접기·보드 글 같은 메모성 값은 bare 를 끄더라도 트리의 메모를 공개했을 때만 남는다.
  assert.deepEqual([changed.form, changed.n, changed.days, 'fold' in changed.looks], ['star', 100, 13, false]);
  await a.call('current');
  await a.api.saveExtras(one.key, { memoOpen: true });
  const opened = await a.api.saveShareState(shareId, { form: 'star', n: 100, days: 13, template: 'mind', skin: 'mind', bare: false, looks: { fold: { a: 'o' } } });
  assert.equal('fold' in opened.looks, true, '메모를 공개한 트리에서는 남는다');
  // 주소 닫기를 생략한 기존 요청: 공유 모양은 비공개 동안만 숨기고 주소는 유지한다.
  await a.api.setTreeVisibility(one.key, 'private');
  await assert.rejects(() => guest.api.shareState(shareId), (error) => ['403', '404'].includes(String(error.message)));
  await a.call('open', { treeKey: one.key, on: true });
  assert.equal((await guest.api.shareState(shareId)).form, 'star', '다시 공개하면 같은 주소로 보인다');
  // 주인이 공유를 취소하면 410 이고, 취소된 공유는 주인도 바꿀 수 없다(409).
  const sid2 = await a.api.shareTree(one.key);
  await a.api.saveShareState(sid2, { form: 'tree', n: 30, days: 2, template: 'mind', skin: 'mind', bare: true, looks: {} });
  assert.equal((await guest.api.shareState(sid2)).form, 'tree');
  await a.api.revokeShare(sid2);
  await assert.rejects(() => guest.api.shareState(sid2), (error) => String(error.message) === '410');
  await assert.rejects(() => a.api.saveShareState(sid2, { form: 'star', n: 1, days: 1 }), (error) => String(error.message) === '409');
  await assert.rejects(() => guest.call('tree', { treeKey: sid2 }), (error) => ['404', '410'].includes(String(error.message)));
});

// #3063 M0: 5.1 미리 보기(/v51/) — 로그인 뒤 돌아올 자리와 정적 제공.
test('#3063 M0 5.1 미리 보기: /v51/ 에서 로그인해도 돌아올 자리를 적어 두고 back() 이 /v51/ 도 받는다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const b = await boot(server.origin, '/v51/space');
  void b.call('enter', { name: '별명' });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(b.assigned, ['/auth/login?next=%2Fv51%2F&lang=ko'], '5.1 에서 시작한 로그인의 next 는 /v51/(#3073 화면 언어 lang= 를 함께 싣는다)');
  assert.equal(b.context.sessionStorage.getItem('lt5.next'), '/v51/space', '/v51/ 자리를 적어 둔다');
  await b.login();
  assert.ok((await b.call('current')) !== null);
  assert.equal(b.api.back(), '/v51/space', 'back() 이 /v51/ 자리를 돌려준다');
  b.context.sessionStorage.setItem('lt5.next', '/v41/');
  assert.equal(b.api.back(), '', 'back() 은 /v5/·/v51/ 밖 주소를 받지 않는다');

  const g = await boot(server.origin, '/v51/');
  void g.call('enter', { name: '별명' });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(g.context.sessionStorage.getItem('lt5.next'), '/v51/', '5.1 첫 화면에서도 적어 둔다');
  assert.equal(g.api.back(), '/v51/');
});

test('#3063 M1 정적 제공: 시험 서버가 /v51/ 껍데기와 /v51/·/v5/ 자산을 내고 경로 이탈을 403 으로 막는다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  for (const path of ['/v51/', '/v51', '/v51/space', '/v51/door', '/v51/lovees', '/v51/moments', '/v51/reel', '/v51/trees', '/v51/p/tester_a']) {
    const res = await fetch(server.origin + path);
    assert.equal(res.status, 200, path + ' 200');
    assert.match(res.headers.get('content-type') || '', /^text\/html; charset=utf-8$/, path + ' content-type');
    const html = await res.text();
    assert.ok(html.includes('src="/v5/lang.js"') && html.includes('src="/v5/server-api.js"') && html.includes('src="/v5/store.js"'), path + ' 는 /v5/ 공용 파일을 부른다');
    assert.ok(html.includes('src="/v51/app.js"') && html.includes('src="/v51/home.js"'), path + ' 는 /v51/ 로 갈라진 파일을 부른다');
    assert.ok(['reel.js', 'card.js', 'search.js'].every((n) => html.includes('src="/v51/' + n + '"')), path + ' 는 M2 갈라진 파일을 부른다');
    assert.ok(html.includes('href="/v5/limone76.css"') && html.includes('href="/v51/style.css"'), path + ' 는 공용·갈라진 스타일을 부른다');
  }
  const types = [
    ['/v51/index.html', /^text\/html; charset=utf-8$/],
    ['/v51/style.css', /^text\/css; charset=utf-8$/],
    ['/v51/app.js', /^text\/javascript; charset=utf-8$/],
    ['/v51/home.js', /^text\/javascript; charset=utf-8$/],
    ['/v51/limone/door.js', /^text\/javascript; charset=utf-8$/],
    ['/v51/moments.js', /^text\/javascript; charset=utf-8$/],
    ['/v51/reel.js', /^text\/javascript; charset=utf-8$/],
    ['/v51/moments11.js', /^text\/javascript; charset=utf-8$/],
    ['/v51/trees11.js', /^text\/javascript; charset=utf-8$/],
    ['/v51/flow11.css', /^text\/css; charset=utf-8$/],
    ['/v51/browse.js', /^text\/javascript; charset=utf-8$/],
    ['/v51/card.js', /^text\/javascript; charset=utf-8$/],
    ['/v51/search.js', /^text\/javascript; charset=utf-8$/],
    ['/v5/style.css', /^text\/css; charset=utf-8$/],
    ['/v5/limone/play.css', /^text\/css; charset=utf-8$/],
    ['/v5/lang.js', /^text\/javascript; charset=utf-8$/],
    ['/v5/server-api.js', /^text\/javascript; charset=utf-8$/],
    ['/v5/limone/lang/ko.js', /^text\/javascript; charset=utf-8$/],
    ['/v5/limone/assets/mark.svg', /^image\/svg\+xml$/],
    ['/v5/limone/assets/apricot.png', /^image\/png$/],
    ['/v5/lemon/wave.png', /^image\/png$/]
  ];
  for (const [path, want] of types) {
    const res = await fetch(server.origin + path);
    assert.equal(res.status, 200, path + ' 200');
    assert.match(res.headers.get('content-type') || '', want, path + ' content-type');
    await res.arrayBuffer();
  }
  for (const path of ['/v51/..%2f..%2fpackage.json', '/v5/..%2f..%2fpackage.json', '/v51/..%5c..%5cpackage.json', '/v51/%2e%2e%5c%2e%2e%5cpackage.json', '/v51/index.html%00.css', '/v5/..%2f..%2fserver%2findex.js']) {
    const res = await fetch(server.origin + path);
    const body = await res.text();
    assert.ok(res.status === 403 || res.status === 400, path + ' 경로 이탈 차단 — ' + res.status);
    assert.equal(res.status, 403, path + ' 는 403');
    assert.ok(!body.includes('"scripts"') && !body.includes('createServer'), path + ' 본문에 바깥 파일이 새지 않는다');
  }
});

// ---- #3093: 서버 답을 기다리는 동안 바꾼 트리 전용 값 ----
// 서버가 답을 만든 뒤 그 답이 늦게 닿는 경우(1.2초)를 흉내 낸다 — 답에는 바꾸기 전 값이 들어 있다.
function slowExtras(b, ms = 1200) {
  const plain = b.context.fetch;
  let hit; const asked = new Promise((resolve) => { hit = resolve; });
  b.context.fetch = async (url, init = {}) => {
    const res = await plain(url, init);
    if (String(url).startsWith('/api/v5/tree-extras?treeId=')) { hit(); await new Promise((resolve) => setTimeout(resolve, ms)); }
    return res;
  };
  return { asked };
}
const deviceExtras = (b, key) => JSON.parse(b.context.localStorage.getItem('lt5.extra.subject-a')).trees[key];
const serverExtras = async (server, key) => server.extrasRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: key });
const four = (x, m) => ({ skin: x?.skin, memo: x?.moments?.[m]?.memo, genre: x?.genre || '', memoOpen: x?.memoOpen === true });
const M1 = 'aaaaaaaaaaa', M2 = 'bbbbbbbbbbb';
const OLD = { skin: 'mind', memo: '옛 메모', genre: '', memoOpen: false };
const NEW = { skin: 'book', memo: '새 메모', genre: 'night', memoOpen: true };
async function twoTrees(t, options = {}) {
  const server = await startV5Server({ root: ROOT + 'public', ...options });
  t.after(() => server.close());
  const first = await boot(server.origin); await first.login(); await first.call('current');
  const one = (await first.call('save', { tree: { name: '하나', skin: 'mind', moments: [moment(M1, 3, 9, { memo: '옛 메모' })] } })).key;
  const two = (await first.call('save', { tree: { name: '둘', skin: 'mind', moments: [moment(M2, 3, 9, { memo: '옛 메모' })] } })).key;
  // 새 화면 하나가 처음 올리기까지 마친 보통 상태로 만든다.
  const settled = await boot(server.origin, '/v5/space', first); await settled.call('current'); await settled.call('list');
  const open = async () => { const b = await boot(server.origin, '/v5/space', first); await b.call('current'); return b; };
  return { server, first, settled, one, two, open };
}
const editFour = async (b, key, m) => {
  await b.call('look', { treeKey: key, skin: NEW.skin });
  await b.call('change', { treeKey: key, momentKey: m, change: { memo: NEW.memo } });
  await b.api.saveExtras(key, { genre: NEW.genre });
  await b.api.saveExtras(key, { memoOpen: NEW.memoOpen });
};

test('#3093 느린 응답: 한 트리에서 바꾼 네 가지가 기기에 남고, 이어서 다른 것을 고쳐도 서버 값이 옛것으로 돌아가지 않는다', async (t) => {
  const { server, one, open } = await twoTrees(t);
  const b = await open(), slow = slowExtras(b);
  const listing = b.call('list');
  await slow.asked;
  await editFour(b, one, M1);
  const sent = four(await serverExtras(server, one), M1);
  await listing;
  const device = four(deviceExtras(b, one), M1);
  await b.call('change', { treeKey: one, momentKey: M1, change: { note: '이어서 고침' } });
  assert.deepEqual({ sent, device, saved: four(await serverExtras(server, one), M1) }, { sent: NEW, device: NEW, saved: NEW });
});

test('#3093 느린 응답: 기다리는 동안 바꾼 모양·메모·장르·메모 공개가 두 트리 모두 기기와 서버에 남는다', async (t) => {
  const { server, one, two, open } = await twoTrees(t);
  const b = await open(), slow = slowExtras(b);
  const listing = b.call('list');
  await slow.asked;
  await Promise.all([editFour(b, one, M1), editFour(b, two, M2)]);
  await listing;
  const device = [four(deviceExtras(b, one), M1), four(deviceExtras(b, two), M2)];
  // 이어서 다른 것(한마디)만 고친다 — 이때 옛 값이 서버로 되돌아가면 안 된다.
  await b.call('change', { treeKey: one, momentKey: M1, change: { note: '이어서 고침' } });
  await b.call('change', { treeKey: two, momentKey: M2, change: { note: '이어서 고침' } });
  const saved = [four(await serverExtras(server, one), M1), four(await serverExtras(server, two), M2)];
  assert.deepEqual({ device, saved }, { device: [NEW, NEW], saved: [NEW, NEW] });
});

test('#3093 느린 응답: 다른 탭에서 바꾼 값도 옛 답으로 덮지 않는다', async (t) => {
  const { server, settled, one, open } = await twoTrees(t);
  const tab = await open(), slow = slowExtras(tab);
  const listing = tab.call('list');
  await slow.asked;
  await editFour(settled, one, M1);
  await listing;
  const device = four(deviceExtras(tab, one), M1);
  await tab.call('change', { treeKey: one, momentKey: M1, change: { note: '이어서 고침' } });
  assert.deepEqual({ device, saved: four(await serverExtras(server, one), M1) }, { device: NEW, saved: NEW });
});

for (const status of [400, 429, 503]) {
  test('#3093 느린 응답 중 서버가 ' + status + ' 로 거절해도 바꾼 기기 값은 남는다', async (t) => {
    let refuse = 0;
    const { server, one, open } = await twoTrees(t, { fail: (path, method) => path === '/api/v5/tree-extras' && method === 'PUT' ? refuse : 0 });
    refuse = status;
    const b = await open(), slow = slowExtras(b);
    const listing = b.call('list');
    await slow.asked;
    await b.call('look', { treeKey: one, skin: NEW.skin });
    await b.call('change', { treeKey: one, momentKey: M1, change: { memo: NEW.memo } });
    for (const part of [{ genre: NEW.genre }, { memoOpen: true }]) await assert.rejects(() => b.api.saveExtras(one, part), (error) => String(error.message) === String(status));
    await listing;
    assert.deepEqual(four(deviceExtras(b, one), M1), NEW, '거절돼도 기기 값은 바꾼 그대로');
    assert.deepEqual(four(await serverExtras(server, one), M1), OLD, '서버는 아직 옛 값');
    // 서버가 다시 받으면: 429·503 은 다음에 열 때 다시 보내고, 400 은 다시 보내지 않고 서버 값을 따른다.
    refuse = 0;
    const next = await open(); await next.call('list');
    const want = status === 400 ? OLD : NEW;
    assert.deepEqual({ device: four(deviceExtras(next, one), M1), saved: four(await serverExtras(server, one), M1) }, { device: want, saved: want });
  });
}

test('#3093 새로 고침: 모양을 두 번 바꾸고 저장이 끝나기 전에 새로 고쳐도 마지막 모양이 남고 서버에도 간다', async (t) => {
  const { server, one, open } = await twoTrees(t);
  const b = await open(); await b.call('list');
  // 새로 고침으로 끊긴 저장: 쓰기 요청이 서버에 닿지 않고 끝나지도 않는다.
  const plain = b.context.fetch;
  b.context.fetch = (url, init = {}) => init.method && init.method !== 'GET' ? new Promise(() => {}) : plain(url, init);
  void b.call('look', { treeKey: one, skin: 'lp' });
  void b.call('look', { treeKey: one, skin: 'book' });
  await new Promise((resolve) => setTimeout(resolve, 20));
  const next = await open();
  const seen = (await next.call('list')).find((x) => x.key === one);
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.deepEqual([seen.skin, deviceExtras(next, one).skin, (await serverExtras(server, one)).skin], ['book', 'book', 'book']);
});

test('#3093 기기 값이 없는 새 기기: 서버 답이 오기 전에 트리를 열어 모양을 바꿔도 서버의 메모·장르가 지워지지 않는다', async (t) => {
  const { server, settled, one } = await twoTrees(t);
  await settled.api.saveExtras(one, { genre: 'night' });
  const fresh = await boot(server.origin); await fresh.login(); await fresh.call('current');
  const slow = slowExtras(fresh), listing = fresh.call('list');
  await slow.asked;
  await fresh.call('tree', { treeKey: one });
  await fresh.call('look', { treeKey: one, skin: 'book' });
  await listing;
  const want = { skin: 'book', memo: '옛 메모', genre: 'night', memoOpen: false };
  assert.deepEqual({ saved: four(await serverExtras(server, one), M1), device: four(deviceExtras(fresh, one), M1) }, { saved: want, device: want });
});

test('#3093 순간 옮기기: 옮긴 순간의 메모가 받는 트리의 서버 값에도 간다', async (t) => {
  const { server, one, two, open } = await twoTrees(t);
  const b = await open(); await b.call('list');
  await b.call('add', { treeKey: one, moments: [moment('ccccccccccc', 12, 18, { memo: '옮길 메모' })] });
  await b.call('move', { treeKey: one, momentKey: 'ccccccccccc', toKey: two });
  assert.equal((await serverExtras(server, two)).moments.ccccccccccc?.memo, '옮길 메모');
});

// #3113: 4.1 기록을 5 에서 고쳐도, 고치지 않은 값은 그대로다.
test('#3113 4.1 가지·긴 한마디·소수 구간을 5 에서 고쳐도 고치지 않은 값은 그대로다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const b = await boot(server.origin);
  await b.login();
  const stamp = '2026-12-01T00:00:00.000Z';
  const yt = `https://www.youtube.com/watch?v=${VIDEO}`;
  const note300 = '다'.repeat(300);
  const note500 = '가'.repeat(200) + '😊' + '나'.repeat(298);
  const edited = '라' + note500.slice(1);
  const memoLong = '메'.repeat(178) + '😊';
  const memoEdited = '모'.repeat(398) + '😊';
  const row = (id, parentId, extra = {}) => ({
    id, parentId, title: extra.title, note: extra.note ?? '', emotion: '설렘', date: '2026-12-01',
    url: extra.url || yt, relation: extra.relation ?? '', links: extra.links || [], createdAt: extra.createdAt || stamp,
    ...(extra.startSeconds != null ? { startSeconds: extra.startSeconds, endSeconds: extra.endSeconds } : {})
  });
  const tree = {
    id: 'keep41tree', subject: '긴기록', title: '긴 기록', openView: 'tree',
    coverMomentId: 'keep-root', coverDesign: 'texture-1', coverMode: 'design', flyStyle: 'timeline',
    inbox: false, createdAt: stamp, updatedAt: stamp,
    mapLayout: { views: { network: { points: { 'keep-root': [0.1, 0.2], 'keep-a': [0.3, 0.4] }, hubs: { a1: [0.5, 0.6] } } } },
    moments: [
      row('keep-root', null, { title: '뿌리', note: note300, createdAt: '2026-12-01T00:00:00.000Z' }),
      row('keep-a', 'keep-root', { title: '가지 하나', note: note500, relation: '첫 가지', links: ['keep-c'], startSeconds: 10, endSeconds: 21, createdAt: '2026-12-02T00:00:00.000Z' }),
      row('keep-b', 'keep-root', { title: '가지 둘', note: '둘째', relation: '둘째 가지', links: ['keep-a'], startSeconds: 4, endSeconds: 12, createdAt: '2026-12-03T00:00:00.000Z' }),
      row('keep-c', 'keep-root', { title: '가지 셋', note: '셋째', relation: '셋째 가지', links: ['keep-a'], createdAt: '2026-12-04T00:00:00.000Z' }),
      row('keep-vimeo', 'keep-root', { title: '영상 밖', note: '밖', url: 'https://vimeo.com/123456', relation: '바깥', createdAt: '2026-12-05T00:00:00.000Z' })
    ]
  };
  const line = {
    id: 'keep41line', subject: '한줄', title: '한 줄', openView: 'tree', coverMomentId: '', coverDesign: '',
    inbox: false, createdAt: stamp, updatedAt: stamp,
    moments: [
      row('line-a', null, { title: '앞', note: '앞자리', createdAt: '2026-12-01T00:00:00.000Z' }),
      row('line-b', 'line-a', { title: '뒤', note: '뒷자리', createdAt: '2026-12-02T00:00:00.000Z' })
    ]
  };
  const opened = await b.context.fetch('/api/workspace?features=bound-writes');
  const ws = await opened.json();
  const seeded = await b.context.fetch('/api/workspace', {
    method: 'PUT', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ state: { version: 1, trees: [tree, line], prefs: {} }, expectedRevision: ws.revision, clientKey: 'v41-keep-3113', expectedSubject: ws.subject })
  });
  assert.equal(seeded.status, 200, await seeded.text());
  const extraPut = await b.context.fetch('/api/v5/tree-extras', {
    method: 'PUT', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      treeId: 'keep41tree',
      extras: {
        skin: 'mind',
        looks: { gauge: 'heart' },
        moments: { 'keep-a': { start: 10.25, hit: 11.5, end: 20.5, whole: false, memo: memoLong } }
      }
    })
  });
  assert.equal(extraPut.status, 200);
  await b.call('current');
  const before = (await b.call('tree', { treeKey: 'keep41tree' })).moments.map((m) => m.momentKey);
  assert.deepEqual(before, ['keep-root', 'keep-a', 'keep-b', 'keep-c', 'keep-vimeo'], '유튜브가 아닌 순간도 5 에 보이고, 처음 보는 순서는 저장된 차례다');

  await b.call('change', { treeKey: 'keep41tree', momentKey: 'keep-a', change: { note: edited } });
  await b.call('order', { treeKey: 'keep41tree', keys: ['keep-root', 'keep-c', 'keep-a', 'keep-vimeo', 'keep-b'] });
  await b.call('add', { treeKey: 'keep41tree', moments: [moment('keep-new11')] });
  await b.call('remove', { treeKey: 'keep41tree', momentKey: 'keep-b' });
  await b.call('rename', { treeKey: 'keep41tree', name: '긴 기록 둘' });
  await b.call('change', { treeKey: 'keep41line', momentKey: 'line-b', change: { memo: memoEdited } });
  await b.call('order', { treeKey: 'keep41line', keys: ['line-b', 'line-a'] });

  const saved = (await server.workspace('subject-a')).doc;
  assert.doesNotThrow(() => validateState(saved));
  const got = saved.trees.find((x) => x.id === 'keep41tree');
  const by = new Map(got.moments.map((m) => [m.id, m]));
  const ex = await serverExtras(server, 'keep41tree');
  const other = await boot(server.origin);
  await other.login();
  await other.call('current');
  const seen = (await other.call('tree', { treeKey: 'keep41tree' })).moments.map((m) => m.momentKey);
  const lined = saved.trees.find((x) => x.id === 'keep41line');
  const lineBy = new Map(lined.moments.map((m) => [m.id, m]));
  const lineEx = await serverExtras(server, 'keep41line');
  const html = await readFile(ROOT + 'public/v5/index.html', 'utf8');
  const html51 = await readFile(ROOT + 'public/v51/index.html', 'utf8');
  const compose = await readFile(ROOT + 'public/v5/compose/compose.js', 'utf8');
  const paper = await readFile(ROOT + 'public/v5/memo.js', 'utf8');
  const sentence = (file) => /id="sentence"[^>]*maxlength="500"/.test(file);
  const memoBox = (file) => /id="memo"[^>]*maxlength="2000"/.test(file);
  assert.deepEqual({
    note300: by.get('keep-root').note,
    note500: by.get('keep-a').note,
    noteShort: by.get('keep-c').note,
    parents: ['keep-root', 'keep-a', 'keep-c', 'keep-vimeo', 'keep-new11'].map((id) => [id, by.get(id).parentId]),
    relations: ['keep-a', 'keep-c', 'keep-vimeo'].map((id) => [id, by.get(id).relation]),
    links: ['keep-a', 'keep-c'].map((id) => [id, by.get(id).links]),
    emotions: by.get('keep-a').emotion,
    dates: by.get('keep-a').date,
    titles: by.get('keep-a').title,
    hidden: [by.get('keep-vimeo').url, by.get('keep-vimeo').note],
    range: [by.get('keep-a').startSeconds, by.get('keep-a').endSeconds, by.has('keep-b')],
    rangeB: [by.get('keep-c').startSeconds, by.get('keep-c').endSeconds],
    fraction: [ex?.moments?.['keep-a']?.start, ex?.moments?.['keep-a']?.hit, ex?.moments?.['keep-a']?.end, ex?.moments?.['keep-a']?.whole],
    memo: ex?.moments?.['keep-a']?.memo,
    cover: [got.coverMomentId, got.coverDesign, got.coverMode, got.flyStyle],
    map: got.mapLayout,
    name: [got.title, got.subject],
    order: seen,
    gauge: ex?.looks?.gauge,
    shown: ex?.looks?.shown,
    lineParents: [lineBy.get('line-b').parentId, lineBy.get('line-a').parentId],
    lineNotes: [lineBy.get('line-a').note, lineBy.get('line-b').note],
    lineShown: lineEx?.looks?.shown,
    lineMemo: lineEx?.moments?.['line-b']?.memo,
    limits: [sentence(html), memoBox(html), memoBox(html51), !compose.includes('.slice(0,44)') && !compose.includes('.slice(0,160)'), !paper.includes('maxLength=160')]
  }, {
    note300, note500: edited, noteShort: '셋째',
    parents: [['keep-root', null], ['keep-a', 'keep-root'], ['keep-c', 'keep-root'], ['keep-vimeo', 'keep-root'], ['keep-new11', 'keep-root']],
    relations: [['keep-a', '첫 가지'], ['keep-c', '셋째 가지'], ['keep-vimeo', '바깥']],
    links: [['keep-a', ['keep-c']], ['keep-c', ['keep-a']]],
    emotions: '설렘', dates: '2026-12-01', titles: '가지 하나',
    hidden: ['https://vimeo.com/123456', '밖'],
    range: [10, 21, false],
    rangeB: [undefined, undefined],
    fraction: [10.25, 11.5, 20.5, false],
    memo: memoLong,
    cover: ['keep-root', 'texture-1', 'design', 'timeline'],
    map: { views: { network: { points: { 'keep-root': [0.1, 0.2], 'keep-a': [0.3, 0.4] }, hubs: { a1: [0.5, 0.6] } } } },
    name: ['긴 기록 둘', '긴기록'],
    order: ['keep-root', 'keep-c', 'keep-a', 'keep-vimeo', 'keep-new11'],
    gauge: 'heart',
    shown: ['keep-root', 'keep-c', 'keep-a', 'keep-vimeo', 'keep-new11'],
    lineParents: [null, 'line-b'],
    lineNotes: ['앞자리', '뒷자리'],
    lineShown: undefined,
    lineMemo: memoEdited,
    limits: [true, true, true, true, true]
  });
});

// #3113: 보는 차례를 적을 때 4.1 걸음 차례를 looks 안에 함께 둔다. 4.1 이 그 뒤를 바꾸면 옛 차례를 버린다.
test('#3113 4.1이 차례를 바꾸면 5는 그때의 보는 차례를 버리고 4.1 차례를 따른다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const b = await boot(server.origin);
  await b.login();
  const stamp = '2026-12-01T00:00:00.000Z';
  const yt = `https://www.youtube.com/watch?v=${VIDEO}`;
  const row = (id, parentId) => ({
    id, parentId, title: id, note: id, emotion: '', date: '2026-12-01', url: yt, relation: '', links: [], createdAt: stamp
  });
  const walkIds = (moments) => {
    const kids = new Map(), out = [], seen = new Set();
    for (const m of moments) { const k = m.parentId ?? null; if (!kids.has(k)) kids.set(k, []); kids.get(k).push(m); }
    const stack = [...(kids.get(null) || [])].reverse();
    while (stack.length) {
      const m = stack.pop(); if (seen.has(m.id)) continue; seen.add(m.id); out.push(m);
      stack.push(...(kids.get(m.id) || []).slice().reverse());
    }
    for (const m of moments) if (!seen.has(m.id)) out.push(m);
    return out.filter((m) => typeof m.url === 'string' && m.url.includes('youtube')).map((m) => m.id);
  };
  const tree = {
    id: 'ord41', subject: '차례', title: '차례', openView: 'tree', coverMomentId: '', coverDesign: '',
    inbox: false, createdAt: stamp, updatedAt: stamp,
    moments: [row('ord-root', null), row('ord-a', 'ord-root'), row('ord-b', 'ord-root'), row('ord-c', 'ord-a')]
  };
  const plain = {
    id: 'ord41old', subject: '옛차례', title: '옛 차례', openView: 'tree', coverMomentId: '', coverDesign: '',
    inbox: false, createdAt: stamp, updatedAt: stamp,
    moments: [row('old-root', null), row('old-a', 'old-root'), row('old-b', 'old-root')]
  };
  const opened = await b.context.fetch('/api/workspace?features=bound-writes');
  const ws = await opened.json();
  const seeded = await b.context.fetch('/api/workspace', {
    method: 'PUT', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ state: { version: 1, trees: [tree, plain], prefs: {} }, expectedRevision: ws.revision, clientKey: 'v41-ord-3113', expectedSubject: ws.subject })
  });
  assert.equal(seeded.status, 200, await seeded.text());
  await b.call('current');
  assert.deepEqual((await b.call('tree', { treeKey: 'ord41' })).moments.map((m) => m.momentKey), ['ord-root', 'ord-a', 'ord-c', 'ord-b']);
  await b.call('order', { treeKey: 'ord41', keys: ['ord-root', 'ord-c', 'ord-b', 'ord-a'] });
  const ex = await serverExtras(server, 'ord41');
  const saved = (await server.workspace('subject-a')).doc.trees.find((x) => x.id === 'ord41');
  assert.deepEqual(ex.looks.shown, ['ord-root', 'ord-c', 'ord-b', 'ord-a']);
  assert.deepEqual(ex.looks.shownFrom, walkIds(saved.moments), '보는 차례를 적을 때의 4.1 차례');
  assert.deepEqual((await b.call('tree', { treeKey: 'ord41' })).moments.map((m) => m.momentKey), ['ord-root', 'ord-c', 'ord-b', 'ord-a']);

  const fresh = await b.context.fetch('/api/workspace?features=bound-writes');
  const now = await fresh.json();
  const moved = structuredClone(now.state);
  moved.trees.find((x) => x.id === 'ord41').moments.find((m) => m.id === 'ord-c').parentId = 'ord-b';
  const put = await b.context.fetch('/api/workspace', {
    method: 'PUT', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ state: moved, expectedRevision: now.revision, clientKey: 'v41-ord-3113b', expectedSubject: now.subject })
  });
  assert.equal(put.status, 200, await put.text());
  const other = await boot(server.origin);
  await other.login();
  await other.call('current');
  const followed = (await server.workspace('subject-a')).doc.trees.find((x) => x.id === 'ord41');
  const want = walkIds(followed.moments);
  assert.notDeepEqual(want, ex.looks.shown);
  assert.deepEqual((await other.call('tree', { treeKey: 'ord41' })).moments.map((m) => m.momentKey), want, '4.1 이 가지를 바꾸면 옛 보는 차례를 버린다');

  await other.call('order', { treeKey: 'ord41', keys: [...want].reverse() });
  const again = await serverExtras(server, 'ord41');
  const afterSave = (await server.workspace('subject-a')).doc.trees.find((x) => x.id === 'ord41');
  assert.deepEqual(again.looks.shown, [...want].reverse());
  assert.deepEqual(again.looks.shownFrom, walkIds(afterSave.moments));
  assert.deepEqual((await other.call('tree', { treeKey: 'ord41' })).moments.map((m) => m.momentKey), [...want].reverse(), '5 가 다시 바꾸면 그 차례를 따른다');

  const oldPut = await b.context.fetch('/api/v5/tree-extras', {
    method: 'PUT', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ treeId: 'ord41old', extras: { skin: 'mind', looks: { shown: ['old-root', 'old-b', 'old-a'] } } })
  });
  assert.equal(oldPut.status, 200);
  const kept = await boot(server.origin);
  await kept.login();
  await kept.call('current');
  assert.deepEqual((await kept.call('tree', { treeKey: 'ord41old' })).moments.map((m) => m.momentKey), ['old-root', 'old-b', 'old-a'], '차례를 함께 적지 않은 옛 기록은 보는 차례를 유지한다');
});


// #3063: 쓰기 거절 신호 — http 가 제재 코드일 때만 한 번 신호를 보내고, 조용한 놀이 수 요청은 보내지 않는다.
test('#3063 쓰기 거절 신호: http 가 제재 코드에만 신호를 보내고 조용한 놀이 수는 창을 띄우지 않는다', async (t) => {
  let failRule = null;
  const server = await startV5Server({
    root: ROOT + 'public',
    fail: (path, method) => { const rule = failRule && failRule(path, method); return rule || 0; }
  });
  t.after(() => server.close());
  const b = await boot(server.origin);
  await b.login();
  await b.call('current');
  // 보통 실패(500)는 제재 신호가 아니다.
  failRule = (path) => path.startsWith('/api/community/follows/') ? 500 : 0;
  await assert.rejects(() => b.call('follow', { who: 'tester_b', on: true }));
  assert.equal(b.events.length, 0, '500 은 제재 신호를 보내지 않는다');
  // member_write_restricted · account_suspended 는 한 번씩 신호를 보낸다.
  failRule = (path) => path.startsWith('/api/community/follows/') ? { status: 403, code: 'member_write_restricted' } : 0;
  await assert.rejects(() => b.call('follow', { who: 'tester_b', on: true }), (e) => e.code === 'member_write_restricted');
  assert.equal(b.events.length, 1, '한 거절에 신호 한 번');
  assert.equal(b.events[0].type, 'lovetree:sanction');
  assert.deepEqual(JSON.parse(JSON.stringify(b.events[0].detail)), { code: 'member_write_restricted', status: 403 });
  failRule = (path) => path === '/api/v5/rooms' ? { status: 403, code: 'account_suspended' } : 0;
  await assert.rejects(() => b.api.room({ game: 'whothis' }));
  assert.equal(b.events.length, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(b.events[1].detail)), { code: 'account_suspended', status: 403 });
  // 놀이 수 세기처럼 뒤에서 조용히 하는 요청은 거절되어도 신호를 보내지 않는다.
  failRule = (path) => path === '/api/v5/play-counts' ? { status: 403, code: 'member_write_restricted' } : 0;
  await assert.rejects(() => b.api.countPlay('laugh'));
  assert.equal(b.events.length, 2, '조용한 놀이 수는 신호를 보내지 않는다');
  // 직접 요청하는 곳(safe.js 등)이 쓰는 같은 신호 문.
  assert.equal(b.api.notifySanction('member_write_restricted', 403), true);
  assert.equal(b.events.length, 3);
  assert.equal(b.api.notifySanction('other_code', 403), false);
  assert.equal(b.events.length, 3);

  // 목록 읽기 실패를 삼키지 않는다.
  failRule = (path) => path === '/api/public/moments' ? 500 : 0;
  await assert.rejects(() => b.call('browse'), (e) => String(e.message) === '500');
  failRule = (path) => path === '/api/v5/lovees' ? 500 : 0;
  await assert.rejects(() => b.call('lovees'), (e) => String(e.message) === '500');
  failRule = (path) => path === '/api/v5/people' ? 500 : 0;
  await assert.rejects(() => b.call('person', { person: 'karina' }), (e) => String(e.message) === '500');
});

// #3063 날짜 메모지(looks.dayNotes)는 주인만 본다 — 공개 읽기·공유 상태·이야기책·담아 가기·다른 회원·손님.
test('#3063 날짜 메모지는 주인만 본다: 공개 읽기·메모 연 공유·영상만 공유·5 공유 상태·이야기책·담아 가기·다른 회원·손님에 표시 글이 0이다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const a = await boot(server.origin); await a.login(); await a.call('current');
  const b = await boot(server.origin); await b.login('subject-b'); await b.call('current');
  const guest = await boot(server.origin);
  const SECRET = 'DAYNOTE-MARKER-...';
  const key = (await a.call('save', { tree: { name: '날짜 메모지 트리', skin: 'mind', moments: [moment('aaaaaaaaaaa')] } })).key;
  const putExtra = (extras) => a.context.fetch('/api/v5/tree-extras', {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ treeId: key, extras })
  });
  const write = await putExtra({
    memoOpen: false, looks: { memoView: 'letter', fold: { aaaaaaaaaaa: 'o' }, dayNotes: { '2026-12-05': [{ t: SECRET, c: 1 }] } },
    moments: { aaaaaaaaaaa: { memo: '공개 메모' } }
  });
  assert.equal(write.status, 200);
  const owner = await (await a.context.fetch('/api/v5/tree-extras?treeId=' + encodeURIComponent(key))).text();
  assert.ok(owner.includes(SECRET), '주인은 자기 날짜 메모지를 읽는다');
  assert.ok(owner.includes('"dayNotes"'), '주인 응답에는 dayNotes 칸이 있다');
  const memoShare = await a.api.shareTree(key);
  assert.match(memoShare, /^[\w-]{20,64}$/);
  const videoShare = 'videoShare' + 'D'.repeat(20);
  const videoRow = await server.shareRepo.create({
    productId: 'lovetree', shareId: videoShare, subjectId: 'subject-a', treeId: key,
    entryMomentId: 'aaaaaaaaaaa', view: 'book', mode: 'video', momentCount: 1
  });
  assert.equal(videoRow.mode, 'video');
  server.communityRepo.seedShares(await server.shareRepo.list({ productId: 'lovetree', subjectId: 'subject-a' }));
  const getText = async (who, path) => {
    const res = await who.context.fetch(path);
    assert.equal(res.status, 200, 'GET ' + path);
    return res.text();
  };
  const noSecret = (text, who, what) => assert.equal(text.includes(SECRET), false, who + ' ' + what + ' 에 날짜 메모지 표시 글 0');

  for (const open of [false, true]) {
    assert.equal((await putExtra({ memoOpen: open })).status, 200);
    for (const sid of [memoShare, videoShare]) {
      for (const [who, name] of [[b, '다른 회원'], [guest, '손님']]) {
        const extrasText = await getText(who, '/api/v5/tree-extras?shareId=' + encodeURIComponent(sid));
        noSecret(extrasText, name, (open ? '메모 연 ' : '메모 닫은 ') + (sid === videoShare ? '영상만 공유' : '공유') + ' tree-extras');
        const extras = JSON.parse(extrasText).extras;
        assert.equal('dayNotes' in extras.looks, false, name + ': 공개 looks 에 dayNotes 칸이 없다');
        if (open && sid !== videoShare) assert.equal(extras.moments.aaaaaaaaaaa.memo, '공개 메모', '메모를 연 공유에서는 공개한 순간 메모가 보인다');
        else assert.equal(extras.moments.aaaaaaaaaaa.memo, undefined);
        const shareText = await getText(who, '/api/public/shares/' + encodeURIComponent(sid));
        noSecret(shareText, name, '공개 공유 읽기');
      }
    }
  }
  for (const sid of [memoShare, videoShare]) {
    const videoText = await getText(guest, '/api/public/shares/' + encodeURIComponent(videoShare));
    noSecret(videoText, '손님', '영상만 공유 읽기');
  }
  const guestOwn = await guest.context.fetch('/api/v5/tree-extras?treeId=' + encodeURIComponent(key));
  assert.equal(guestOwn.status, 401);
  noSecret(await guestOwn.text(), '손님', '내 트리 번호 읽기');
  const otherOwn = await b.context.fetch('/api/v5/tree-extras?treeId=' + encodeURIComponent(key));
  assert.equal(otherOwn.status, 403);
  noSecret(await otherOwn.text(), '다른 회원', '내 트리 번호 읽기');

  // 5 공유 상태: 보내도 저장하지 않고, 이미 저장된 옛 줄에 들어 있어도 읽을 때 빠진다.
  const putState = (shareId, state) => a.context.fetch('/api/v5/share-state', {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ shareId, state })
  });
  for (const [shareId, bare] of [[memoShare, false], [videoShare, false]]) {
    const res = await putState(shareId, {
      form: 'heart', n: 30, days: 5, template: 'mind', skin: 'mind', bare,
      looks: { memoView: 'letter', fold: { aaaaaaaaaaa: 'o' }, board: { words: ['보드 글'] }, dayNotes: { '2026-12-05': [{ t: SECRET, c: 2 }] } }
    });
    assert.equal(res.status, 200);
    const text = await res.text();
    noSecret(text, '주인', '공유 상태 저장 응답');
    assert.equal('dayNotes' in JSON.parse(text).shareState.looks, false);
  }
  noSecret(JSON.stringify(server.shareStateRepo.all()), '서버', '공유 상태 저장소');
  for (const [who, name] of [[a, '주인'], [b, '다른 회원'], [guest, '손님']]) {
    const text = await getText(who, '/api/v5/share-state?shareId=' + encodeURIComponent(memoShare));
    noSecret(text, name, '공유 상태 읽기');
    assert.equal('dayNotes' in JSON.parse(text).shareState.looks, false);
  }
  const oldRow = await server.shareStateRepo.get({ productId: 'lovetree', shareId: memoShare });
  await server.shareStateRepo.save({
    productId: 'lovetree', shareId: memoShare, subjectId: 'subject-a',
    state: { ...oldRow, looks: { ...oldRow.looks, dayNotes: { '2026-12-05': [{ t: SECRET, c: 0 }] } } }
  });
  for (const [who, name] of [[a, '주인'], [b, '다른 회원'], [guest, '손님']]) {
    const text = await getText(who, '/api/v5/share-state?shareId=' + encodeURIComponent(memoShare));
    noSecret(text, name, '옛 공유 상태 읽기');
  }

  // 이야기책: 보내기 응답·목록·열기에 표시 글이 없다.
  const storyRes = await a.context.fetch('/api/v5/story-books', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ treeId: key, memoIds: ['aaaaaaaaaaa'] })
  });
  assert.equal(storyRes.status, 201);
  const storyText = await storyRes.text();
  noSecret(storyText, '주인', '이야기책 보내기');
  const bookId = JSON.parse(storyText).book.bookId;
  noSecret(await getText(a, '/api/v5/story-books'), '주인', '이야기책 목록');
  noSecret(await getText(guest, '/api/v5/story-books/' + encodeURIComponent(bookId)), '손님', '이야기책 열기');
  noSecret(await getText(b, '/api/v5/story-books/' + encodeURIComponent(bookId)), '다른 회원', '이야기책 열기');

  // 담아 가기: 남의 공개 트리를 담은 응답과 새 트리 전용 값에 표시 글이 없다.
  const wsB = await (await b.context.fetch('/api/workspace?features=bound-writes,delta-writes')).json();
  const takeRes = await b.context.fetch('/api/visits/' + encodeURIComponent(memoShare) + '/tree/save', {
    method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': 'date-note-take-1' },
    body: JSON.stringify({ expectedSubject: wsB.subject, expectedRevision: wsB.revision, allowDuplicate: true })
  });
  assert.equal(takeRes.status, 200);
  const takeText = await takeRes.text();
  noSecret(takeText, '다른 회원', '담아 가기 응답');
  const takenKey = JSON.parse(takeText).treeId;
  assert.match(takenKey, /^visit-/);
  const takenExtras = await getText(b, '/api/v5/tree-extras?treeId=' + encodeURIComponent(takenKey));
  noSecret(takenExtras, '다른 회원', '담은 트리 전용 값');
  noSecret(JSON.stringify(await server.workspace('subject-b')), '담은 트리 작업 기록');
});

// #3063 날짜 메모지 저장: dayNotes 칸만 보내면 다른 꾸미기를 지키고, 꾸미기만 보내면 날짜 메모지를 지킨다. 하루 5장·한 장 200자·트리 400장.
test('#3063 날짜 메모지 저장: 서로 다른 기기의 꾸미기와 날짜 메모지가 덮이지 않고, 하루 5장·한 장 200자·트리 400장을 지킨다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const a = await boot(server.origin); await a.login(); await a.call('current');
  const key = (await a.call('save', { tree: { name: '메모지 저장 트리', skin: 'mind', moments: [moment('aaaaaaaaaaa')] } })).key;
  const put = (extras) => a.context.fetch('/api/v5/tree-extras', {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ treeId: key, extras })
  });
  const read = async () => (await (await a.context.fetch('/api/v5/tree-extras?treeId=' + encodeURIComponent(key))).json()).extras;
  const day1 = { '2026-12-05': [{ t: '첫 메모지', c: 0 }] };
  assert.equal((await put({ looks: { board: { tone: 1, words: ['보드'] }, dayNotes: day1 } })).status, 200);
  // 다른 기기가 날짜 메모지만 바꾼다: 보드 꾸미기는 그대로다.
  assert.equal((await put({ looks: { dayNotes: { '2026-12-05': [{ t: '고친 메모지', c: 2 }] } } })).status, 200);
  let ex = await read();
  assert.deepEqual([ex.looks.board, ex.looks.dayNotes['2026-12-05'][0]], [{ tone: 1, words: ['보드'] }, { t: '고친 메모지', c: 2 }]);
  // 다른 기기가 꾸미기만 바꾼다: 날짜 메모지는 그대로다.
  assert.equal((await put({ looks: { board: { tone: 4, words: ['바뀐 보드'] } } })).status, 200);
  ex = await read();
  assert.deepEqual([ex.looks.board, ex.looks.dayNotes['2026-12-05'][0]], [{ tone: 4, words: ['바뀐 보드'] }, { t: '고친 메모지', c: 2 }]);
  // 다른 기기가 날짜 메모지 없이 통째 looks 를 보내도 날짜 메모지는 남는다.
  assert.equal((await put({ looks: { memoView: 'stick', board: { tone: 5 } } })).status, 200);
  ex = await read();
  assert.deepEqual([ex.looks.memoView, ex.looks.board.tone, ex.looks.dayNotes['2026-12-05'][0].t], ['stick', 5, '고친 메모지']);
  // 하루 5장까지 받고 6장째는 거절한다.
  const five = Array.from({ length: 5 }, (_, i) => ({ t: '메모지 ' + (i + 1), c: i % 4 }));
  assert.equal((await put({ looks: { dayNotes: { '2026-12-05': five } } })).status, 200);
  let bad = await put({ looks: { dayNotes: { '2026-12-05': [...five, { t: '여섯째', c: 0 }] } } });
  assert.equal(bad.status, 400);
  // 한 장 200자까지 받고 201자는 거절한다.
  assert.equal((await put({ looks: { dayNotes: { '2026-12-05': [{ t: '가'.repeat(200), c: 0 }] } } })).status, 200);
  bad = await put({ looks: { dayNotes: { '2026-12-05': [{ t: '가'.repeat(201), c: 0 }] } } });
  assert.equal(bad.status, 400);
  // 트리 전체 400장까지 받고 401장째는 거절한다(80일 × 5장 = 400, 81일째).
  const map = {};
  for (let d = 1; d <= 80; d += 1) {
    const day = '2027-' + String(Math.floor((d - 1) / 28) + 1).padStart(2, '0') + '-' + String(((d - 1) % 28) + 1).padStart(2, '0');
    map[day] = Array.from({ length: 5 }, (_, i) => ({ t: '같이 ' + d + '-' + i, c: i % 4 }));
  }
  assert.equal((await put({ looks: { dayNotes: map } })).status, 200);
  bad = await put({ looks: { dayNotes: { ...map, '2027-04-01': [{ t: '넘는 메모지', c: 0 }] } } });
  assert.equal(bad.status, 400);
  ex = await read();
  assert.equal(Object.values(ex.looks.dayNotes).reduce((n, list) => n + list.length, 0), 400);
});

test('#3115 느낌과 제목: 5·5.1 느낌을 4.1 감정으로 옮기고, 4.1 에서 고른 감정은 느낌을 바꿀 때만 바뀌며, 새 순간 제목에 한마디가 들어가지 않는다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' }); t.after(() => server.close());
  const a = await boot(server.origin, '/v51/space'); await a.login(); await a.call('current');
  const shapes = ['하트', '별', '물방울', '멋짐', '귀여움'], keys = shapes.map((_, i) => 'feel-mom-0' + (i + 1)), note = (i) => '한마디만 ' + i;
  const { key } = await a.call('save', { tree: { name: '느낌 트리', moments: shapes.map((shape, i) => moment(keys[i], 3 + i * 10, 9 + i * 10, { shape, note: note(i), videoTitle: '' })) } });
  const raw = () => server.workspace('subject-a').then((row) => row.doc.trees.find((x) => x.id === key));
  let tree = await raw();
  assert.deepEqual(tree.moments.map((m) => m.emotion), ['설렘', '즐거움', '뭉클', '멋짐', '귀여움'], '다섯 느낌이 4.1 감정으로 남는다');
  assert.deepEqual(tree.moments.map((m) => m.title), Array(5).fill('유튜브 영상'), '새 순간 제목에 한마디가 들어가지 않는다');
  const [seen] = await a.call('list');
  assert.deepEqual(seen.moments.map((m) => m.shape), shapes, '5.1 이 같은 느낌을 읽는다');
  assert.deepEqual(seen.moments.map((m) => m.note), shapes.map((_, i) => note(i)));
  // 4.1 에서 사람이 직접 고른 감정(그리움 · 고마움)은 5.1 의 이름·차례·메모 저장에서 그대로다.
  const ws = await (await a.context.fetch('/api/workspace?features=bound-writes')).json();
  const t41 = ws.state.trees.find((x) => x.id === key);
  t41.moments.find((m) => m.id === keys[0]).emotion = '그리움';
  t41.moments.find((m) => m.id === keys[2]).emotion = '고마움';
  const put = await a.context.fetch('/api/workspace', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ expectedRevision: ws.revision, expectedSubject: ws.subject, clientKey: 'v51-emotion-41-key', trees: { upsert: [t41], remove: [] } }) });
  assert.equal(put.status, 200);
  await a.call('rename', { treeKey: key, name: '이름만 바꾼 트리' });
  await a.call('order', { treeKey: key, keys: keys.slice().reverse() });
  await a.call('change', { treeKey: key, momentKey: keys[0], change: { memo: '메모만' } });
  tree = await raw();
  assert.equal(tree.title, '이름만 바꾼 트리');
  assert.deepEqual(tree.moments.map((m) => m.id), keys.slice().reverse(), '차례만 바뀐다');
  assert.equal(tree.moments.find((m) => m.id === keys[0]).emotion, '그리움', '이름·차례·메모 저장은 4.1 에서 고른 감정을 건드리지 않는다');
  assert.equal(tree.moments.find((m) => m.id === keys[2]).emotion, '고마움');
  // 느낌을 바꾸면 4.1 감정도 바뀐다. 5 와 5.1 이 같은 기록을 쓴다.
  const b = await boot(server.origin, '/v5/space'); await b.login(); await b.call('current');
  const [seen5] = await b.call('list');
  assert.deepEqual(seen5.moments.map((m) => m.momentKey), keys.slice().reverse(), '5 도 같은 기록을 읽는다');
  await b.call('change', { treeKey: key, momentKey: keys[0], change: { shape: '별' } });
  tree = await raw();
  assert.equal(tree.moments.find((m) => m.id === keys[0]).emotion, '즐거움', '5 에서 느낌을 바꾸면 4.1 도 바뀐다');
  const a2 = await boot(server.origin, '/v51/space', a); await a2.call('current');
  const [again51] = await a2.call('list');
  assert.equal(again51.moments.find((m) => m.momentKey === keys[0]).shape, '별', '5.1 도 바뀐 느낌을 읽는다');
  await a2.call('change', { treeKey: key, momentKey: keys[0], change: { shape: '물방울' } });
  tree = await raw();
  assert.equal(tree.moments.find((m) => m.id === keys[0]).emotion, '뭉클', '5.1 에서 느낌을 바꾸면 4.1 도 바뀐다');
  // 새 순간: 한마디만 있으면 제목은 주소 자동 제목, 영상 제목이 있으면 영상 제목이다.
  await a2.call('add', { treeKey: key, moments: [moment('feel-new-01', 60, 70, { shape: '하트', note: '제목이 되면 안 되는 말', videoTitle: '' }), moment('feel-new-02', 70, 80, { shape: '하트', note: '두 번째 말', videoTitle: '진짜 영상 제목' })] });
  tree = await raw();
  assert.equal(tree.moments.find((m) => m.id === 'feel-new-01').title, '유튜브 영상');
  assert.equal(tree.moments.find((m) => m.id === 'feel-new-02').title, '진짜 영상 제목');
  const [afterAdd] = await a2.call('list');
  assert.equal(afterAdd.moments.find((m) => m.momentKey === 'feel-new-01').videoTitle, '', '5.1 도 자동 제목을 영상 제목처럼 보여 주지 않는다');
});

test('#3135 다시 보낸 추가는 한 번이고, 새 번호와 같은 번호의 새 누름은 두 개다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const a = await boot(server.origin);
  await a.login();
  await a.call('current');
  const one = await a.call('save', { tree: { name: '하나', skin: 'mind', moments: [moment('m-a', 1, 5)] } });
  const b = await boot(server.origin, '/v5/space', a);
  await b.call('current');
  await b.call('add', { treeKey: one.key, moments: [moment('m-again', 8, 12, { note: '다시' })] });
  await a.call('add', { treeKey: one.key, moments: [moment('m-again', 8, 12, { note: '다시' })] });
  const notes = (tree) => tree.moments.map((m) => m.note);
  const first = await a.call('tree', { treeKey: one.key });
  assert.deepEqual(notes(first).filter((n) => n === '다시'), ['다시'], '응답을 못 본 뒤 같은 번호를 다시 보내도 하나');
  await a.call('add', { treeKey: one.key, moments: [moment('m-new', 8, 12, { note: '둘' })] });
  await a.call('add', { treeKey: one.key, moments: [moment('m-again', 8, 12, { note: '셋' })] });
  const second = await a.call('tree', { treeKey: one.key });
  assert.equal(notes(second).filter((n) => n === '둘').length, 1, '새 번호는 더해진다');
  assert.equal(notes(second).filter((n) => n === '셋').length, 1, '이미 있는 번호로 새로 누르면 하나 더 생긴다');
  // 트리를 새로 심다 응답을 못 보면, 같은 번호로 다시 심어도 트리는 하나다. 다른 번호는 하나 더 생긴다.
  const c = await boot(server.origin, '/v5/space', a);
  await c.call('current');
  const planted = { name: '새 트리', skin: 'mind', moments: [moment('m-save', 2, 6, { note: '저장하나' })] };
  await c.call('save', { tree: planted });
  await a.call('save', { tree: planted });
  const once = (await a.call('list')).filter((t) => t.moments.some((m) => m.momentKey === 'm-save'));
  assert.equal(once.length, 1, '응답을 못 본 뒤 같은 번호로 트리를 다시 심어도 하나');
  const before = (await a.call('list')).length;
  await a.call('save', { tree: { name: '또 트리', skin: 'mind', moments: [moment('m-save-2', 2, 6, { note: '저장둘' })] } });
  assert.equal((await a.call('list')).length, before + 1, '다른 번호로 새로 심으면 트리가 늘어난다');
});

test('#3213 80-3 세계 첫눈 반한 초: 표에서 묶어 세고(모든 줄을 읽지 않음) 많이 누른 초·동점은 작은 초·나라별 가까운 수를 센다', async () => {
  const repo = createMemoryV5TapsRepo(), service = createV5TapsService({ repo, productId: 'lovetree' });
  const post = (video, visitor, sec, land = '') => service.taps({ body: { video, visitor, sec, ...(land ? { land } : {}) } });
  const video = 'tapvideo001';
  assert.deepEqual(await post(video, 'visitor-0001', 20, 'br'), { n: 1, top: 20, most: 1, lands: [['BR', 1, 0]] }, '혼자일 때는 가까운 수를 세지 않는다');
  assert.deepEqual(await post(video, 'visitor-0002', 20, 'FR'), { n: 2, top: 20, most: 2, lands: [['BR', 1, 1], ['FR', 1, 1]] });
  assert.deepEqual(await post(video, 'visitor-0003', 5, 'BR'), { n: 3, top: 20, most: 2, lands: [['BR', 2, 1], ['FR', 1, 1]] }, '나라별로 모두와 가까운 수를 따로 센다');
  assert.deepEqual(await post(video, 'visitor-0001', 30, 'BR'), { n: 3, top: 5, most: 1, lands: [['BR', 2, 1], ['FR', 1, 0]] }, '같은 손님이 다시 누르면 한 줄만 바꾸고, 동점이면 작은 초가 맨 앞이다');
  // 마지막 줄이 바뀐 뒤: 30, 20, 5 는 모두 하나씩이고 5 가 가장 작아 top, BR 의 5 와 30 중 5 만 가깝다
  const tie = await post('tapvideo002', 'visitor-0009', 12);
  assert.deepEqual(tie, { n: 1, top: 12, most: 1, lands: [] }, '나라 없이 한 줄');
  // PostgreSQL 저장소는 한 번의 묶음 조회로 센다
  const calls = [], pg = createV5TapsRepo({ query: async (sql, params) => { calls.push({ sql, params }); return { rows: [{ n: 3, top: 20, most: 2, lands: [['BR', 2, 1], ['FR', 1, 1]] }] }; } });
  assert.deepEqual(await pg.summary({ productId: 'lovetree', video }), { missing: false, n: 3, top: 20, most: 2, lands: [['BR', 2, 1], ['FR', 1, 1]] });
  assert.equal(calls.length, 1, '한 번만 묻는다');
  assert.match(calls[0].sql, /GROUP BY s/); assert.match(calls[0].sql, /GROUP BY land/); assert.match(calls[0].sql, /floor\(sec \+ 0\.5\)/); assert.doesNotMatch(calls[0].sql, /SELECT land, sec FROM/);
  assert.deepEqual(calls[0].params, ['lovetree', video]);
  const missing = createV5TapsRepo({ query: async () => { const e = new Error('relation "lovetree_v5_taps" does not exist'); e.code = '42P01'; throw e; } });
  assert.deepEqual(await missing.summary({ productId: 'lovetree', video }), { missing: true, n: 0, top: null, most: 0, lands: [] });
});
