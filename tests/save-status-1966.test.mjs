// #1966: 저장 상태 표시가 실제 상태와 맞는지(#1914 뒤).
// 1) 새로 고쳐 되살린 충돌·거부 상태에서도 머리줄이 확인을 마친다 — 확인 중으로 남으면 '저장 안 됨' 단추가 가려진다.
// 2) 답을 못 받은 저장 뒤 고친 탭을 되묻기 전에 닫았다 다시 열면, 같은 키로 먼저 되물어 혼자 쓴 기록을 충돌로 보지 않는다.
// 저장 시험은 실제 서버 처리기(server/http.js + workspace-service + 메모리 저장소)에 회원 세션을 붙여 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemberSession } from '../public/v41/member-session.mjs';
import { createWorkspaceApi } from '../public/v41/api.mjs';
import { hasPendingDraft } from '../public/v41/sync-controller.mjs';
import { createApiHandler } from '../server/http.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createTree } from '../public/v41/domain.mjs';
import { createHeader } from '../public/v41/shell/header.mjs';
import { fakeEl } from './helpers/fake-dom.mjs';

// ---------------------------------------------------------------- 1. 머리줄 확인 마침
// 셸 머리줄(createHeader)을 가짜 문서에 올리고 회원 상태만 바꿔 flowNavigation을 부른다.
// 첫 그림은 index.html이 문서에 '확인 중'(data-lt-auth-phase=pending) 표시를 달고, 그동안 '저장 안 됨'(#write-menu)을 가린다.
function headerAfter({ phase, owned = true, dirty = true }) {
  const els = {
    'tree-views': fakeEl(), 'community-menu': fakeEl({ hidden: true }), 'record-menu': fakeEl(), 'source-label': fakeEl(),
    'write-menu': fakeEl({ textContent: '저장 안 됨' }), 'share-menu': fakeEl(), 'account-entry': fakeEl(),
    'account-avatar': fakeEl({ hidden: true }), 'account-email': fakeEl(), 'account-popover': fakeEl({ hidden: true })
  };
  const root = { dataset: { ltAuthPhase: 'pending', ltAuthHint: 'in' } };
  const names = ['document', 'window', 'sessionStorage', 'localStorage', 'matchMedia', 'LT41', 'addEventListener'];
  const saved = Object.fromEntries(names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  const set = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  const store = { getItem: () => null, setItem() {}, removeItem() {}, key: () => null, length: 0 };
  set('sessionStorage', store); set('localStorage', store);
  set('document', { documentElement: root, querySelector: () => null, querySelectorAll: () => [],
    body: { classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, dataset: {} } });
  set('window', globalThis); set('addEventListener', () => {}); set('matchMedia', () => ({ matches: false }));
  set('LT41', { tree: { id: 't0', title: '시험 트리' } });
  try {
    const member = { snapshot: () => ({ owned, writable: owned, dirty, subject: 'usr_1966', phase }), state: () => ({ prefs: {} }) };
    const header = createHeader({
      $: id => els[id] ?? null, navBar: null, getMember: () => member,
      getModel: () => ({ trees: [{ id: 't0', title: '시험 트리', moments: [{ id: 'm0' }] }] }),
      getSource: () => 'server', getCurrent: () => 'track59-sketchbook.html',
      accountApi: { account: async () => ({ ok: false }) }, delegate: { syncTreeTips() {} }
    });
    header.flowNavigation();
    return { auth: root.dataset.ltAuthPhase, hint: root.dataset.ltAuthHint, write: els['write-menu'].textContent, writeHidden: els['write-menu'].hidden };
  } finally {
    for (const name of names) {
      if (saved[name]) Object.defineProperty(globalThis, name, saved[name]);
      else delete globalThis[name];
    }
  }
}

test('#1966 머리줄: 새로 고쳐 되살린 충돌·거부 상태에서도 확인을 마쳐 \'저장 안 됨\'을 가리지 않는다', () => {
  // 로그인이 확인된 뒤의 저장 상태는 모두 확인이 끝난 상태다. 새로 고친 탭은 'synced'를 거치지 않고 곧바로 이 상태가 된다.
  // #2949: 저장 중에는 '저장 중', 실패(충돌·거부·오프라인)에만 '저장 안 됨', 줄을 기다리는 중은 '저장 대기'다.
  for (const [phase, expected] of [['conflict', '저장 안 됨'], ['rejected', '저장 안 됨'], ['offline', '저장 안 됨'], ['throttled', '저장 대기'], ['syncing', '저장 중']]) {
    const got = headerAfter({ phase });
    assert.equal(got.auth, 'ready', phase + ': 머리줄이 확인 중으로 남지 않는다(남으면 저장 상태 단추가 가려진다)');
    assert.equal(got.hint, 'in', phase + ': 로그인한 머리줄로 그린다');
    assert.equal(got.write, expected, phase + ': 머리줄 단추 글이 상태와 맞다');
    assert.equal(got.writeHidden, false, phase + ': 머리줄 단추가 숨지 않는다');
  }
  // 그대로 둘 것: 동기화됨·로그인 필요는 지금처럼 확인을 마치고, 확인 중과 첫 읽기 실패(로그인 모름)는 확인 중으로 둔다.
  assert.equal(headerAfter({ phase: 'synced', dirty: false }).auth, 'ready');
  assert.deepEqual([headerAfter({ phase: 'login', owned: false, dirty: false })].map(got => [got.auth, got.hint]), [['ready', 'out']]);
  assert.equal(headerAfter({ phase: 'checking' }).auth, 'pending', '확인 중에는 그대로 확인 중이다');
  assert.equal(headerAfter({ phase: 'offline', owned: false, dirty: false }).auth, 'pending', '첫 읽기 실패는 지금처럼 확인 중으로 둔다(#1940)');
});

// ---------------------------------------------------------------- 2. 다시 연 탭의 되묻기
const PRODUCT = 'lovetree-1966-test';
const SUBJECT = 'usr_1966';
const CLOCK = '2026-12-03T00:00:00.000Z';
const fields = { subject: '별', note: '기억', emotion: '설렘', date: '2026-12-03', url: '' };
// 한 탭의 sessionStorage 흉내 — 새로 고치거나 닫은 탭을 다시 열면 같은 보관소가 돌아온다.
function tabStorage() {
  const map = new Map();
  return { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k),
    key: i => [...map.keys()][i] ?? null, get length() { return map.size; } };
}
const settle = () => new Promise(resolve => setImmediate(resolve));
async function until(done, rounds = 400) {
  for (let i = 0; i < rounds && !done(); i += 1) await settle();
  return done();
}
async function account() {
  const repo = createMemoryWorkspaceRepo();
  const service = createWorkspaceService({ repo, productId: PRODUCT });
  const handle = createApiHandler({ authenticate: async () => ({ productId: PRODUCT, subjectId: SUBJECT }), service, productId: PRODUCT });
  const x = createTree({ ...fields, title: '엑스' }, CLOCK), y = createTree({ ...fields, title: '와이' }, CLOCK);
  await repo.commit({ productId: PRODUCT, subjectId: SUBJECT, doc: { version: 1, trees: [x, y], prefs: { theme: 'garden' } }, expectedRevision: 0, clientKey: 'seed', requestHash: 'seed' });
  const stored = () => repo.load({ productId: PRODUCT, subjectId: SUBJECT });
  // 기기(탭) 하나: 저장 요청 기록과, 응답을 못 받게 하거나(서버는 처리함) 요청이 닿지 못하게 하는 손잡이.
  function device(name, { draftStorage = null } = {}) {
    const writes = [], hooks = { loseResponse: 0, loseRequest: 0 };
    let keys = 0;
    const fetchImpl = async (url, init = {}) => {
      const target = new URL(url, 'http://local');
      const method = init.method || 'GET';
      if (method === 'GET' && target.pathname === '/api/workspace' && !target.search) target.search = '?features=bound-writes,delta-writes';
      const body = typeof init.body === 'string' ? init.body : '';
      const sent = method === 'GET' ? null : JSON.parse(body);
      if (sent && hooks.loseRequest > 0) {
        hooks.loseRequest -= 1;
        writes.push({ method, key: sent.clientKey, expected: sent.expectedRevision, body, status: 0 });
        throw new TypeError('연결 끊김');
      }
      const result = await handle({ method, path: target.pathname, query: target.searchParams,
        headers: Object.fromEntries(Object.entries(init.headers || {}).map(([key, value]) => [key.toLowerCase(), value])), body });
      if (sent) writes.push({ method, key: sent.clientKey, expected: sent.expectedRevision, body, status: result.status });
      if (sent && hooks.loseResponse > 0) { hooks.loseResponse -= 1; throw new TypeError('응답 끊김'); }
      return new Response(JSON.stringify(result.body), { status: result.status, headers: { 'content-type': 'application/json' } });
    };
    // 저장 대기(900ms)는 끝나지 않는 약속 — 저장은 session.act('retry')로만 밀어 넣는다.
    const session = createMemberSession({ api: createWorkspaceApi({ fetchImpl }), delay: () => new Promise(() => {}), schedule: () => 0, cancelSchedule: () => {},
      draftStorage, cacheStorage: null, themeStorage: null, makeClientKey: () => name + '-' + (++keys) });
    return { session, writes, hooks, save: () => session.act('retry') };
  }
  return { x, y, stored, device };
}
const shape = trees => trees.map(tree => tree.moments.map(moment => moment.title));
const add = (device, tree, title) => device.session.apply('add', { ...fields, title }, { treeId: tree.id, momentId: tree.moments[0].id });
// 탭이 닫힌다: 숨김 보관(pagehide)이 돌고, 닫히는 순간의 keepalive 되묻기는 서버에 닿지 못한 채 화면이 사라진다.
function closeTab(device) {
  device.hooks.loseRequest = 1;
  device.session.flushOnHide();
  device.session.dispose();
}

test('#1966 다시 열기: 답을 못 받은 저장 뒤 고친 탭을 되묻기 전에 닫았다 열어도, 서버가 이미 받은 요청이면 충돌 띠 없이 이어서 저장한다', async () => {
  const h = await account();
  const tab = tabStorage();
  const a = h.device('a', { draftStorage: tab });
  await a.session.start();
  a.hooks.loseResponse = 1;
  add(a, h.x, '첫 편집'); await a.save();
  assert.equal(a.session.status().phase, 'offline', '응답을 못 받았다');
  assert.equal((await h.stored()).revision, 2, '서버는 이미 저장했다');
  add(a, h.x, '둘째 편집');
  closeTab(a);
  const again = h.device('a2', { draftStorage: tab });
  await again.session.start();
  assert.ok(await until(() => again.session.status().phase === 'synced'), '혼자 쓴 기록인데 충돌 띠가 뜨지 않는다 — 지금 상태: ' + again.session.status().phase);
  const [asked, next] = again.writes;
  assert.equal(asked.key, a.writes[0].key, '다시 연 탭은 답을 못 받은 요청을 같은 키로 먼저 되묻는다');
  assert.deepEqual(JSON.parse(asked.body), JSON.parse(a.writes[0].body), '되묻는 본문은 처음 보낸 것과 같다');
  assert.equal(asked.status, 200, '서버는 이미 받은 요청으로 답한다');
  assert.notEqual(next.key, asked.key, '이어서 고친 내용은 새 요청이다');
  assert.equal(next.expected, 2, '고친 내용은 지금 서버 개정 위에서 보낸다');
  assert.equal(again.writes.length, 2);
  const saved = await h.stored();
  assert.equal(saved.revision, 3, '되묻기는 새 개정을 만들지 않는다 — 편집 두 번만큼만 오른다');
  assert.deepEqual(shape(saved.doc.trees), [['엑스', '첫 편집', '둘째 편집'], ['와이']]);
  assert.deepEqual(shape(again.session.state().trees), shape(saved.doc.trees), '화면과 서버가 같다');
  assert.equal(hasPendingDraft(tab, SUBJECT), false, '저장이 끝나면 이 탭의 보관본을 거둔다');
  again.session.dispose();
});

test('#1966 다시 열기: 정말 다른 기기가 바꿨으면 지금처럼 충돌 띠가 뜨고, 고친 내용은 남고 서버에 보내지 않는다', async () => {
  // (가) 앞 요청이 서버에 닿지 못했고 그 사이 다른 기기가 저장했다. (나) 앞 요청은 저장됐지만 그 뒤에 다른 기기가 또 저장했다.
  for (const lost of ['request', 'response']) {
    const h = await account();
    const tab = tabStorage();
    const a = h.device('a', { draftStorage: tab }), other = h.device('b');
    await a.session.start(); await other.session.start();
    if (lost === 'request') a.hooks.loseRequest = 1; else a.hooks.loseResponse = 1;
    add(a, h.x, '첫 편집'); await a.save();
    assert.equal(a.session.status().phase, 'offline', lost);
    if (lost === 'response') await other.session.act('check');
    add(other, h.y, '다른 기기가 와이에 더함'); await other.save();
    assert.equal(other.session.status().phase, 'synced', lost + ': 다른 기기는 저장했다');
    const before = await h.stored();
    add(a, h.x, '둘째 편집');
    closeTab(a);
    const again = h.device('a2', { draftStorage: tab });
    await again.session.start();
    await until(() => !['checking', 'syncing'].includes(again.session.status().phase));
    assert.equal(again.session.status().phase, 'conflict', lost + ': 다른 곳에서 바뀌었으니 충돌 띠다');
    assert.match(again.session.status().detail, /다른 곳에서 기록이 바뀌었어요/, lost);
    assert.equal(again.writes[0].key, a.writes[0].key, lost + ': 충돌로 보기 전에 같은 키로 되물었다');
    assert.equal(again.writes.length, 1, lost + ': 되묻기 말고는 서버에 보내지 않는다');
    assert.deepEqual(shape(again.session.state().trees)[0], ['엑스', '첫 편집', '둘째 편집'], lost + ': 이 화면에서 고친 내용이 남는다');
    const after = await h.stored();
    assert.equal(after.revision, before.revision, lost + ': 서버 개정은 그대로다');
    assert.deepEqual(after.doc, before.doc, lost + ': 사용자가 고르기 전에는 서버 기록을 바꾸지 않는다');
    // 고른 뒤에는 지금처럼 동작한다: 덮어쓰면 서버와 이 화면이 같아진다.
    await again.session.act('force');
    assert.ok(await until(() => again.session.status().phase === 'synced'), lost + ': 덮어쓰기 뒤 저장된다');
    assert.deepEqual(shape((await h.stored()).doc.trees), shape(again.session.state().trees), lost + ': 덮어쓴 뒤 서버와 화면이 같다');
    again.session.dispose(); other.session.dispose();
  }
});
