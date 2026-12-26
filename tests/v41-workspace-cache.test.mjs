import test from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {SUBJECT_TIMEOUT_MS} from '../public/v41/api.mjs';
import assert from 'node:assert/strict';
import {readCachedWorkspace, writeCachedWorkspace, clearCachedWorkspace, readLoginSubject, rememberLoginSubject, forgetLoginSubject, forgetMemberChoices, MEMBER_CHOICE_KEYS, WORKSPACE_CACHE_MAX_BYTES} from '../public/v41/workspace-cache.mjs';
import {createMemberSession} from '../public/v41/member-session.mjs';
import {createTree, addMoment, removeMoment, undoMomentDelete, EMPTY_STATE} from '../public/v41/domain.mjs';

const CLOCK = '2026-11-11T00:00:00.000Z';
const fields = {subject: '별', title: '처음', note: '기억할 마음', date: '2026-11-11', emotion: '설렘', url: ''};
const stateOf = (...titles) => ({version: 1, trees: titles.map(t => createTree({...fields, title: t}, CLOCK)), prefs: { theme: 'night', titleDisplay: 'both', displayName: '', accentColor: '', dateStyle: 'dot', startPlace: 'resume', shareView: 'book', shareDiscover: false, treeChipOrder: [], bookDisplay: 'book', shelfView: 'shelf', shelfOpenMode: 'preview', homeMoment: { mode: 'last', treeId: '', momentId: '' } }});

function fakeStorage(map = new Map()) {
  return {
    map,
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: k => { map.delete(k); },
  };
}
const LAST = 'lovetree.v41.workspace-cache:last';
const LOGIN = 'lovetree.v41.login-subject';
const entryKey = s => 'lovetree.v41.workspace-cache:' + s;

// ---- 저장 모듈 단위 ----

test('#400 저장본 write→read 왕복은 계정과 상태를 그대로 돌려준다', () => {
  const storage = fakeStorage();
  const state = stateOf('서버 순간');
  assert.equal(writeCachedWorkspace(storage, 'member-A', state), true);
  const cached = readCachedWorkspace(storage, 'member-A');
  assert.equal(cached.subject, 'member-A');
  assert.deepEqual(cached.state, state);
});

test('#400 1MB가 넘으면 저장하지 않고 옛 저장본도 남기지 않는다', () => {
  const storage = fakeStorage();
  writeCachedWorkspace(storage, 'member-A', stateOf('작은 기록'));
  const huge = {version: 1, trees: [], prefs: {}, big: 'x'.repeat(1024 * 1024)};
  assert.equal(writeCachedWorkspace(storage, 'member-A', huge), false);
  assert.equal(storage.getItem(entryKey('member-A')), null);
  assert.equal(readCachedWorkspace(storage, 'member-A'), null);
  assert.equal(storage.getItem(LAST), 'member-A');
});

test('#400 깨진 저장본(JSON·계정 불일치·검증 실패)은 읽지 않고 지운다', () => {
  const bad = [
    '{broken json',
    JSON.stringify({version: 1, subject: 'member-B', state: stateOf('남의 기록')}),
    JSON.stringify({version: 1, subject: 'member-A', state: {version: 2, trees: []}}),
  ];
  for (const raw of bad) {
    const storage = fakeStorage();
    storage.setItem(LAST, 'member-A');
    storage.setItem(entryKey('member-A'), raw);
    assert.equal(readCachedWorkspace(storage, 'member-A'), null);
    assert.equal(storage.getItem(entryKey('member-A')), null, '깨진 저장본이 남아 있으면 안 된다');
  }
});

test('#400 계정별로 따로 저장하고 마지막 계정을 가리킨다', () => {
  const storage = fakeStorage();
  writeCachedWorkspace(storage, 'member-A', stateOf('A 기록'));
  writeCachedWorkspace(storage, 'member-B', stateOf('B 기록'));
  assert.equal(readCachedWorkspace(storage, 'member-B').subject, 'member-B');
  assert.ok(storage.getItem(entryKey('member-A')), 'A 저장본은 남아 있어야 한다');
  clearCachedWorkspace(storage, 'member-B');
  assert.equal(storage.getItem(entryKey('member-B')), null);
  assert.equal(storage.getItem(LAST), null);
  assert.ok(storage.getItem(entryKey('member-A')), '다른 계정 저장본은 지우지 않는다');
});

test('#400 저장소가 없거나 던져도 흐름은 멈추지 않는다', () => {
  const throwing = {getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); }};
  assert.equal(readCachedWorkspace(null), null);
  assert.equal(readCachedWorkspace(throwing, 'member-A'), null);
  assert.equal(readCachedWorkspace(throwing), null);
  assert.equal(writeCachedWorkspace(null, 'member-A', stateOf('기록')), false);
  assert.equal(writeCachedWorkspace(throwing, 'member-A', stateOf('기록')), false);
  clearCachedWorkspace(null);
  clearCachedWorkspace(throwing, 'member-A');
  assert.equal(readLoginSubject(null), null);
  assert.equal(readLoginSubject(throwing), null);
  assert.equal(rememberLoginSubject(null, 'member-A'), false);
  assert.equal(rememberLoginSubject(throwing, 'member-A'), false);
  forgetLoginSubject(null);
  forgetLoginSubject(throwing);
});

// ---- 세션 통합 ----

function sessionWith({storage, get, onState = () => {}, put, logout, draftStorage, subject}) {
  const api = {
    get: get ?? (async () => ({ok: true, revision: 1, state: stateOf('서버 기록'), subject: 'member-A', writeSubjectBound: true})),
    put: put ?? (async () => ({ok: true, revision: 2})),
    logout: logout ?? (async () => ({ok: true})),
    // #2001: 계정 확인 요청. 주지 않으면 api 에 이 요청이 없는 것과 같다(예전 시험 환경 그대로).
    ...(subject ? {subject} : {}),
  };
  const session = createMemberSession({api, cacheStorage: storage, onState, delay: () => new Promise(() => {}), makeClientKey: (() => { let i = 0; return () => `key-${++i}`; })(), draftStorage});
  return {session, api};
}
// A-18: 저장본과 로그인 표식을 한 번에 심는다 — 같은 계정이 서버에서 확인된 뒤의 기기 상태.
function seedCache(storage, subject, state) {
  writeCachedWorkspace(storage, subject, state);
  rememberLoginSubject(storage, subject);
}

test('#400 서버 응답 전에 저장본을 그리고, 그 동안 편집은 잠긴다', async () => {
  const storage = fakeStorage();
  const cached = stateOf('저장본 순간');
  seedCache(storage, 'member-A', cached);
  let resolveGet;
  const events = [];
  const {session} = sessionWith({storage, get: () => new Promise(r => { resolveGet = r; }), onState: s => events.push(s)});
  const starting = session.start();
  // start()의 동기 구간이 저장본을 이미 그렸다.
  assert.equal(events.length, 1);
  assert.deepEqual(events[0], cached);
  assert.equal(session.snapshot().phase, 'checking');
  assert.equal(session.snapshot().owned, false);
  assert.equal(session.snapshot().writable, false);
  assert.throws(() => session.apply('new', fields), /불러오고/);
  resolveGet({ok: true, revision: 3, state: stateOf('서버 순간'), subject: 'member-A', writeSubjectBound: true});
  await starting;
  assert.equal(session.state().trees[0].moments[0].title, '서버 순간');
});

test('#400 서버본이 항상 이긴다 — 저장본과 다르면 서버본으로 교체하고 저장본도 갱신', async () => {
  const storage = fakeStorage();
  seedCache(storage, 'member-A', stateOf('옛 저장본'));
  const server = stateOf('새 서버본');
  const {session} = sessionWith({storage, get: async () => ({ok: true, revision: 5, state: server, subject: 'member-A', writeSubjectBound: true})});
  await session.start();
  assert.deepEqual(session.state(), server);
  assert.deepEqual(readCachedWorkspace(storage, 'member-A').state, server);
  assert.equal(session.snapshot().phase, 'synced');
});

test('#1870 기기 보관 한도를 넘는 계정은 저장본을 건너뛰고, 다음 열기·저장은 서버 기록으로 정상이다', async () => {
  let tree = createTree({...fields, note: '가'.repeat(500)}, CLOCK);
  while (tree.moments.length < 200) tree = addMoment(tree, {...fields, title: `순간 ${tree.moments.length}`, note: '가'.repeat(500)}, tree.moments.at(-1).id, CLOCK);
  const trees = [tree, ...[2, 3, 4, 5].map(n => ({...structuredClone(tree), id: `big-tree-${n}`}))];
  let server = {...EMPTY_STATE, version: 1, trees}, revision = 4;
  assert.ok(new TextEncoder().encode(JSON.stringify(server)).length > 1024 * 1024, '시험 기록이 기기 보관 한도보다 크다');
  const storage = fakeStorage();
  rememberLoginSubject(storage, 'member-A');
  const get = async () => ({ok: true, revision, state: server, subject: 'member-A', writeSubjectBound: true});
  const put = async body => { server = body.state; revision += 1; return {ok: true, revision}; };
  const first = sessionWith({storage, get, put});
  await first.session.start();
  assert.equal(readCachedWorkspace(storage, 'member-A'), null, '한도를 넘는 기록은 기기에 보관하지 않는다');
  first.session.apply('add', {...fields, title: '첫 세션 순간'}, {treeId: tree.id, momentId: tree.moments.at(-1).id});
  assert.equal((await first.session.act('retry')).phase, 'synced');
  first.session.dispose();
  const events = [];
  const next = sessionWith({storage, get, put, onState: s => events.push(s)});
  await next.session.start();
  assert.equal(events.length, 1, '저장본 없이 서버 응답 한 번으로 그린다');
  assert.equal(next.session.state().trees[0].moments.at(-1).title, '첫 세션 순간', '앞 세션 저장이 빠짐없이 열린다');
  next.session.apply('add', {...fields, title: '둘째 세션 순간'}, {treeId: tree.id, momentId: next.session.state().trees[0].moments.at(-1).id});
  assert.equal((await next.session.act('retry')).phase, 'synced');
  assert.deepEqual(server.trees[0].moments.slice(-2).map(m => m.title), ['첫 세션 순간', '둘째 세션 순간']);
  next.session.dispose();
});

test('#400 저장본이 없으면 추가 그리기 없이 기존 흐름 그대로', async () => {
  const storage = fakeStorage();
  const events = [];
  const {session} = sessionWith({storage, onState: s => events.push(s)});
  await session.start();
  assert.equal(events.length, 1);
  assert.equal(session.state().trees[0].moments[0].title, '서버 기록');
  assert.ok(readCachedWorkspace(storage, 'member-A'), '서버 성공 뒤 저장본이 생긴다');
  assert.equal(readLoginSubject(storage), 'member-A', '서버가 확인한 계정이 로그인 표식이 된다');
});

test('#400 재시도는 화면을 옛 저장본으로 되돌리지 않는다', async () => {
  const storage = fakeStorage();
  seedCache(storage, 'member-A', stateOf('옛 저장본'));
  let resolveGet;
  const {session} = sessionWith({storage, get: () => new Promise(r => { resolveGet = r; })});
  const first = session.start();
  resolveGet({ok: true, revision: 1, state: stateOf('서버본'), subject: 'member-A', writeSubjectBound: true});
  await first;
  const retry = session.act('retry');
  // 재시도 중에는 저장본이 아니라 현재 서버본이 그대로 보여야 한다.
  assert.equal(session.state().trees[0].moments[0].title, '서버본');
  resolveGet({ok: true, revision: 2, state: stateOf('서버본'), subject: 'member-A', writeSubjectBound: true});
  await retry;
});

test('#400 로그아웃하면 저장본을 지운다', async () => {
  const storage = fakeStorage();
  const {session} = sessionWith({storage});
  await session.start();
  assert.ok(readCachedWorkspace(storage, 'member-A'));
  assert.equal(readLoginSubject(storage), 'member-A');
  await session.act('logout');
  assert.equal(readCachedWorkspace(storage, 'member-A'), null);
  assert.equal(storage.getItem(LAST), null);
  assert.equal(readLoginSubject(storage), null, '로그아웃하면 로그인 표식도 비운다');
});

test('#400 인증 만료(401)면 저장본을 지우고 빈 화면으로 돌린다', async () => {
  const storage = fakeStorage();
  seedCache(storage, 'member-A', stateOf('옛 저장본'));
  const {session} = sessionWith({storage, get: async () => ({ok: false, status: 401, code: 'unauthenticated'})});
  await session.start();
  assert.equal(session.snapshot().phase, 'login');
  assert.deepEqual(session.state(), EMPTY_STATE());
  assert.equal(readCachedWorkspace(storage, 'member-A'), null);
  assert.equal(readLoginSubject(storage), null);
});

test('#400 pull(서버 기록 열기)도 저장본을 갱신한다', async () => {
  const storage = fakeStorage();
  let call = 0;
  const {session} = sessionWith({
    storage,
    get: async () => (++call === 1
      ? {ok: true, revision: 1, state: stateOf('처음'), subject: 'member-A', writeSubjectBound: true}
      : {ok: true, revision: 9, state: stateOf('충돌 뒤 서버본'), subject: 'member-A', writeSubjectBound: true}),
    put: async () => ({ok: false, status: 409, code: 'revision_conflict', currentRevision: 9}),
  });
  await session.start();
  session.apply('new', fields);
  await session.act('retry');
  assert.equal(session.snapshot().phase, 'conflict');
  await session.act('pull');
  assert.equal(session.state().trees[0].moments[0].title, '충돌 뒤 서버본');
  assert.deepEqual(readCachedWorkspace(storage, 'member-A').state, session.state());
});

test('#400 cacheStorage가 없으면 저장소를 건드리지 않는다(기존 시험 환경 그대로)', async () => {
  const events = [];
  const session = createMemberSession({
    api: {get: async () => ({ok: true, revision: 1, state: stateOf('서버'), subject: 'member-A', writeSubjectBound: true}), put: async () => ({ok: true, revision: 2}), logout: async () => ({ok: true})},
    onState: s => events.push(s), delay: () => new Promise(() => {}),
  });
  await session.start();
  assert.equal(events.length, 1);
  assert.equal(session.state().trees[0].moments[0].title, '서버');
});
// #986: 옛 버전이 남긴 저장본에 어긋난 트리가 섞여 있어도 저장본 통째를 버리지 않고
// 그 트리만 빼서 읽는다(안내는 서버 응답의 quarantined 개수가 알려 준다).
test('#986 저장본에 어긋난 트리가 섞여 있으면 그 트리만 빼고 읽는다', () => {
  const storage = fakeStorage();
  writeCachedWorkspace(storage, 'member-A', stateOf('정상 기록'));
  const entry = JSON.parse(storage.getItem(entryKey('member-A')));
  entry.state.trees.push({ id: 't-broken', title: '어긋난 트리', moments: [{ id: 'm-broken' }] });
  storage.setItem(entryKey('member-A'), JSON.stringify(entry));
  const cached = readCachedWorkspace(storage, 'member-A');
  assert.equal(cached.subject, 'member-A');
  assert.deepEqual(cached.state.trees.map(tree => tree.subject), ['별'], '어긋난 트리만 빠진다');
  assert.ok(storage.getItem(entryKey('member-A')), '저장본을 지우지 않는다');
});

test('#1434 저장본은 순간 0개와 끊어진 부모를 읽을 때 보정하고 원본은 바꾸지 않는다', () => {
  const storage = fakeStorage();
  const root = createTree({ ...fields, title: '정상 트리' }, CLOCK);
  const grown = addMoment(root, { ...fields, title: '끊어진 순간', relation: '남은 이유' }, root.moments[0].id, CLOCK);
  const broken = structuredClone(grown);
  broken.id = 't-broken';
  broken.moments[1].parentId = 'missing-parent';
  broken.moments.push({ ...broken.moments[1], id: 'valid-child', parentId: broken.moments[0].id, relation: '남길 이유' });
  const empty = { ...structuredClone(root), id: 't-empty', title: '빈 트리', moments: [], edges: [] };
  const malformed = { ...structuredClone(root), id: 't-malformed', moments: [structuredClone(root.moments[0]), { ...structuredClone(root.moments[0]), id: 'bad-parent', parentId: 42 }] };
  const raw = { version: 1, subject: 'member-A', state: { version: 1, prefs: {}, trees: [empty, broken, malformed, root] } };
  storage.setItem(entryKey('member-A'), JSON.stringify(raw));
  const cached = readCachedWorkspace(storage, 'member-A');
  assert.deepEqual(cached.state.trees.map(tree => tree.id), ['t-empty', 't-broken', root.id], '형식이 잘못된 parentId는 격리한다');
  assert.deepEqual(cached.state.trees[0].moments, [], '순간 0개 트리를 트리 없음으로 버리지 않는다');
  assert.equal(cached.state.trees[1].moments[1].parentId, root.moments[0].id, '끊어진 부모는 시작 순간으로 붙여 읽는다');
  assert.equal(cached.state.trees[1].moments[1].relation, '', '부모가 바뀌면 남은 연결 이유는 비운다');
  assert.equal(cached.state.trees[1].moments.find(moment => moment.id === 'valid-child').parentId, root.moments[0].id, '정상 부모 참조는 그대로 읽는다');
  assert.equal(cached.state.trees[1].moments.find(moment => moment.id === 'valid-child').relation, '남길 이유', '정상 연결 이유는 지우지 않는다');
  assert.equal(cached.state.trees[2].moments[0].parentId, null, '정상 시작 순간은 그대로다');
  assert.equal(storage.getItem(entryKey('member-A')), JSON.stringify(raw), '저장된 원본은 읽기 보정으로 덮어쓰지 않는다');
});

test('#1434 삭제 되돌리기는 그사이 기록이 바뀌면 덮어쓰지 않는다', () => {
  const root = createTree({ ...fields, title: '삭제 전 트리' }, CLOCK);
  const grown = addMoment(root, { ...fields, title: '둘째 순간' }, root.moments[0].id, CLOCK);
  const removed = removeMoment(grown, grown.moments[1].id, CLOCK);
  const record = { treeId: grown.id, before: structuredClone(grown), after: structuredClone(removed) };
  assert.deepEqual(undoMomentDelete(removed, record, CLOCK), grown, '바뀐 것이 없으면 원래 순간·부모·연결을 복원한다');
  const changed = structuredClone(removed);
  changed.moments[0].title = '그사이 고친 제목';
  assert.throws(() => undoMomentDelete(changed, record, CLOCK), /되돌릴 작업을 찾을 수 없어요/);
  assert.equal(changed.moments[0].title, '그사이 고친 제목', '실패한 되돌리기가 뒤의 변경을 지우지 않는다');
});

// ---- A-18: 기기 저장본을 먼저 그리기 전에 계정을 확인한다 ----

test('A-18 ① 저장본 읽기는 마지막 계정 표식을 따라가지 않고 정해준 계정만 읽는다', () => {
  const storage = fakeStorage();
  writeCachedWorkspace(storage, 'member-A', stateOf('A 기록'));
  assert.equal(readCachedWorkspace(storage), null, '계정을 모르면 읽지 않는다');
  assert.equal(readCachedWorkspace(storage, 'member-B'), null, 'LAST 표식이 member-A를 가리켜도 다른 계정은 읽지 않는다');
  assert.equal(readCachedWorkspace(storage, 'bad subject!'), null, '형식이 어긋난 계정은 읽지 않는다');
  assert.equal(readCachedWorkspace(storage, 'member-A').subject, 'member-A', '정해준 계정의 저장본만 읽는다');
  assert.ok(storage.getItem(entryKey('member-A')), '읽지 않았어도 저장본은 남아 있다');
});

test('A-18 로그인 표식은 서버가 확인한 계정만 남긴다', () => {
  const storage = fakeStorage();
  assert.equal(readLoginSubject(storage), null);
  assert.equal(rememberLoginSubject(storage, 'member-A'), true);
  assert.equal(storage.getItem(LOGIN), 'member-A');
  assert.equal(rememberLoginSubject(storage, 'bad subject!'), false, '형식이 어긋난 계정은 남기지 않는다');
  assert.equal(rememberLoginSubject(storage, null), false);
  assert.equal(readLoginSubject(storage), 'member-A');
  forgetLoginSubject(storage);
  assert.equal(readLoginSubject(storage), null);
  assert.equal(storage.getItem(LOGIN), null);
});

test('A-18 ① 다른 계정 표식으로 시작하면 저장본을 그리지 않고 서버 응답을 기다린다', async () => {
  const storage = fakeStorage();
  writeCachedWorkspace(storage, 'member-A', stateOf('남의 저장본'));
  rememberLoginSubject(storage, 'member-B');
  let resolveGet;
  const events = [];
  const {session} = sessionWith({storage, get: () => new Promise(r => { resolveGet = r; }), onState: s => events.push(s)});
  const starting = session.start();
  assert.equal(events.length, 0, '서버 응답 전에 아무것도 그리지 않는다');
  assert.equal(session.snapshot().phase, 'checking');
  resolveGet({ok: true, revision: 1, state: stateOf('서버 기록'), subject: 'member-B', writeSubjectBound: true});
  await starting;
  assert.equal(session.state().trees[0].moments[0].title, '서버 기록');
  assert.equal(readLoginSubject(storage), 'member-B', '확인 뒤 표식이 새 계정으로 남는다');
  assert.deepEqual(readCachedWorkspace(storage, 'member-B').state, session.state());
});

test('A-18 ② 같은 계정 표식이면 지금처럼 저장본을 먼저 그린다', async () => {
  const storage = fakeStorage();
  const cached = stateOf('저장본 순간');
  seedCache(storage, 'member-A', cached);
  let resolveGet;
  const events = [];
  const {session} = sessionWith({storage, get: () => new Promise(r => { resolveGet = r; }), onState: s => events.push(s)});
  const starting = session.start();
  assert.equal(events.length, 1);
  assert.deepEqual(events[0], cached);
  assert.equal(session.snapshot().phase, 'checking');
  resolveGet({ok: true, revision: 3, state: stateOf('서버 순간'), subject: 'member-A', writeSubjectBound: true});
  await starting;
  assert.equal(session.state().trees[0].moments[0].title, '서버 순간');
});

test('A-18 ③ 표식 없이(로그아웃 상태로) 시작하면 저장본이 있어도 그리지 않는다', async () => {
  const storage = fakeStorage();
  writeCachedWorkspace(storage, 'member-A', stateOf('옛 저장본'));
  const events = [];
  const {session} = sessionWith({storage, onState: s => events.push(s)});
  await session.start();
  assert.equal(events.length, 1, '저장본 없이 서버 응답 한 번만 그린다');
  assert.equal(session.state().trees[0].moments[0].title, '서버 기록');
  assert.equal(readLoginSubject(storage), 'member-A', '서버가 확인한 뒤에 표식이 생긴다');
});

test('A-18 저장하다 만난 401은 표식과 저장본을 그대로 둔다(다시 확인은 #1165의 몫)', async () => {
  const storage = fakeStorage();
  seedCache(storage, 'member-A', stateOf('서버 기록'));
  const {session} = sessionWith({storage, draftStorage: null, put: async () => ({ok: false, status: 401, code: 'unauthenticated'})});
  await session.start();
  session.apply('new', fields);
  await session.act('retry');
  assert.equal(session.snapshot().phase, 'login');
  assert.equal(readLoginSubject(storage), 'member-A', '일시적인 401 뒤에도 표식은 남는다');
  assert.ok(readCachedWorkspace(storage, 'member-A'), '저장본도 남는다');
});

test('A-18 로그인 시작으로 표식을 비운 뒤에는 다른 계정으로 확인되기 전까지 저장본을 그리지 않는다', async () => {
  const storage = fakeStorage();
  seedCache(storage, 'member-A', stateOf('옛 저장본'));
  // shell/auth.mjs startLogin·상태 띄 로그인 단추·act('login')이 로그인 시작 때 하는 일과 같다.
  forgetLoginSubject(storage);
  let resolveGet;
  const events = [];
  const {session} = sessionWith({storage, get: () => new Promise(r => { resolveGet = r; }), onState: s => events.push(s)});
  const starting = session.start();
  assert.equal(events.length, 0, '표식이 비었으니 저장본이 그려지지 않는다');
  assert.equal(session.snapshot().phase, 'checking');
  resolveGet({ok: true, revision: 1, state: stateOf('새 계정 기록'), subject: 'member-B', writeSubjectBound: true});
  await starting;
  assert.equal(session.state().trees[0].moments[0].title, '새 계정 기록');
  assert.equal(readLoginSubject(storage), 'member-B', '새 계정이 확인된 뒤 표식이 다시 생긴다');
});

test('A-18 세션의 로그인 시작(act)도 표식을 비운다', async () => {
  const storage = fakeStorage();
  seedCache(storage, 'member-A', stateOf('기록'));
  const {session} = sessionWith({storage});
  await session.start();
  assert.equal(readLoginSubject(storage), 'member-A');
  await session.act('login');
  assert.equal(readLoginSubject(storage), null, '로그인 화면으로 보내기 전에 표식을 비운다');
});

// #1871: 글자 수만으로 한도를 넘는 큰 기록은 다시 문자열로 만들지 않고 보관하지 않는다(옛 저장본은 함께 지운다).
test('#1871 큰 기록은 글자 수를 알면 문자열로 만들지 않고 보관을 건너뛴다', () => {
  const values = new Map();
  const storage = { getItem: key => values.has(key) ? values.get(key) : null, setItem: (key, value) => { values.set(key, String(value)); }, removeItem: key => { values.delete(key); } };
  const state = { version: 1, trees: [], prefs: {} };
  assert.equal(writeCachedWorkspace(storage, 'usr_a', state), true);
  assert.ok(values.has('lovetree.v41.workspace-cache:usr_a'));
  let stringified = 0;
  const watched = { version: 1, get trees() { stringified += 1; return []; }, prefs: {} };
  assert.equal(writeCachedWorkspace(storage, 'usr_a', watched, WORKSPACE_CACHE_MAX_BYTES + 1), false);
  assert.equal(stringified, 0, '한도를 넘는 것을 알면 본문을 만들지 않는다');
  assert.equal(values.has('lovetree.v41.workspace-cache:usr_a'), false, '옛 저장본은 지운다');
  assert.equal(values.get('lovetree.v41.workspace-cache:last'), 'usr_a');
  assert.equal(writeCachedWorkspace(storage, 'usr_a', state, 100), true, '작은 기록은 그대로 보관한다');
});

test('#1914 이미 만든 상태 글자를 받으면 다시 만들지 않고, 저장본은 같은 것이 된다', () => {
  const state = stateOf('서버 순간', '둘째');
  const plain = fakeStorage(), given = fakeStorage();
  assert.equal(writeCachedWorkspace(plain, 'member-A', state), true);
  let stringified = 0;
  const watched = { version: 1, get trees() { stringified += 1; return state.trees; }, prefs: state.prefs };
  const json = JSON.stringify(state);
  assert.equal(writeCachedWorkspace(given, 'member-A', watched, json.length, json), true);
  assert.equal(stringified, 0, '받은 글자를 그대로 쓴다');
  assert.equal(given.map.get(entryKey('member-A')), plain.map.get(entryKey('member-A')), '저장본 글자가 같다');
  assert.deepEqual(readCachedWorkspace(given, 'member-A').state, state);
  // 한도를 넘는 글자 수는 받은 글자가 있어도 보관하지 않는다.
  assert.equal(writeCachedWorkspace(given, 'member-A', watched, WORKSPACE_CACHE_MAX_BYTES + 1, json), false);
  assert.equal(given.map.has(entryKey('member-A')), false);
});


// ---- #2001 저장본은 "지금 세션이 그 계정이다"가 확인된 뒤에만 그린다 ----
// 같은 기기에서 표식(지난 계정)과 서버가 답하는 계정이 다를 수 있다(다른 창에서 다른 계정으로 로그인했거나 로그인이 풀린 경우).
// 서버가 작업공간을 답하기 전에 계정 식별만 답하는 가벼운 요청 하나를 먼저 보내고, 같을 때만 저장본을 바로 그린다.
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return {promise, resolve}; };
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

test('#2001 같은 계정이 확인되면 서버가 작업공간을 답하기 전에 저장본을 바로 그린다', async () => {
  const storage = fakeStorage();
  const cached = stateOf('A 저장본');
  seedCache(storage, 'member-A', cached);
  const who = deferred(), workspace = deferred();
  const events = [];
  const {session} = sessionWith({storage, subject: () => who.promise, get: () => workspace.promise, onState: s => events.push(s)});
  const starting = session.start();
  await flush();
  assert.equal(events.length, 0, '계정이 확인되기 전에는 저장본을 그리지 않는다');
  who.resolve({ok: true, status: 200, subject: 'member-A'});
  await flush();
  assert.equal(events.length, 1, '확인 직후 저장본이 그려진다');
  assert.deepEqual(events[0], cached);
  assert.equal(session.snapshot().phase, 'checking');
  assert.equal(session.snapshot().writable, false, '저장본을 보는 동안 편집은 잠긴 채다');
  workspace.resolve({ok: true, revision: 3, state: stateOf('A 서버본'), subject: 'member-A', writeSubjectBound: true});
  await starting;
  assert.equal(session.state().trees[0].moments[0].title, 'A 서버본');
});

test('#2001 다른 계정(B)이 확인되면 A 저장본을 서버 답 전·후 모두 그리지 않고, A 저장본은 그대로 둔다', async () => {
  const storage = fakeStorage();
  seedCache(storage, 'member-A', stateOf('A 저장본 순간'));
  const who = deferred(), workspace = deferred();
  const events = [];
  const {session} = sessionWith({storage, subject: () => who.promise, get: () => workspace.promise, onState: s => events.push(s)});
  const starting = session.start();
  who.resolve({ok: true, status: 200, subject: 'member-B'});
  await flush();
  assert.equal(events.length, 0, '서버 답 전: A 의 기록을 그리지 않는다');
  assert.equal(session.snapshot().phase, 'checking');
  workspace.resolve({ok: true, revision: 1, state: stateOf('B 서버본 순간'), subject: 'member-B', writeSubjectBound: true});
  await starting;
  assert.equal(events.length, 1, '서버 답 뒤: B 의 기록 한 번만 그린다');
  assert.equal(JSON.stringify(events), JSON.stringify([session.state()]));
  assert.equal(JSON.stringify(events).includes('A 저장본 순간'), false, 'A 의 내용이 한 번도 나오지 않는다');
  assert.ok(readCachedWorkspace(storage, 'member-A'), 'A 의 저장본은 계정별로 묶어 둔 채 없애지 않는다');
  assert.equal(readCachedWorkspace(storage, 'member-A').state.trees[0].moments[0].title, 'A 저장본 순간');
  assert.equal(readLoginSubject(storage), 'member-B', '확인된 새 계정이 표식으로 남는다');
  assert.equal(readCachedWorkspace(storage, 'member-B').state.trees[0].moments[0].title, 'B 서버본 순간');
});

test('#2001 로그인이 풀려 있으면(401) 저장본을 그리지 않는다', async () => {
  const storage = fakeStorage();
  seedCache(storage, 'member-A', stateOf('A 저장본 순간'));
  const workspace = deferred();
  const events = [];
  const {session} = sessionWith({storage, subject: async () => ({ok: false, status: 401, code: 'unauthenticated'}), get: () => workspace.promise, onState: s => events.push(s)});
  const starting = session.start();
  await flush();
  assert.equal(events.length, 0, '손님으로 돌아온 경우 서버 답 전에 A 의 기록을 그리지 않는다');
  workspace.resolve({ok: false, status: 401, code: 'unauthenticated'});
  await starting;
  assert.equal(session.snapshot().phase, 'login');
  assert.equal(JSON.stringify(events).includes('A 저장본 순간'), false);
});

test('#2001 계정 확인 요청이 실패하면(끊김·시간 초과·서버 오류·식별자 없는 답·던짐) 지금처럼 저장본을 그린다', async () => {
  for (const [label, answer] of [
    ['끊김', async () => ({ok: false, status: 0, code: 'network'})],
    ['시간 초과', async () => ({ok: false, status: 0, code: 'timeout'})],
    ['서버 오류', async () => ({ok: false, status: 503, code: 'auth_unavailable'})],
    ['옛 서버(경로 없음)', async () => ({ok: false, status: 404, code: 'not_found'})],
    ['식별자 없는 답', async () => ({ok: true, status: 200, subject: null})],
    ['던짐', async () => { throw new Error('boom'); }]
  ]) {
    const storage = fakeStorage();
    const cached = stateOf('A 저장본');
    seedCache(storage, 'member-A', cached);
    const events = [];
    const {session} = sessionWith({storage, subject: answer, get: () => new Promise(() => {}), onState: s => events.push(s)});
    void session.start();
    await flush();
    assert.equal(events.length, 1, label + ': 확인할 길이 없으면 저장본을 그린다');
    assert.deepEqual(events[0], cached, label);
  }
});

test('#2001 저장본이 없거나 표식이 없으면 계정 확인 요청을 보내지 않는다', async () => {
  for (const seed of [s => rememberLoginSubject(s, 'member-A'), s => writeCachedWorkspace(s, 'member-A', stateOf('A'))]) {
    const storage = fakeStorage();
    seed(storage);
    let asked = 0;
    const {session} = sessionWith({storage, subject: async () => { asked += 1; return {ok: true, subject: 'member-A'}; }});
    await session.start();
    assert.equal(asked, 0);
  }
});

test('#2001 못 보낸 기록은 계정별로 묶여 B 에게 읽히지 않고, A 가 다시 들어오면 서버로 간다', async () => {
  const storage = fakeStorage(), draftStore = new Map();
  const draftStorage = {getItem: k => (draftStore.has(k) ? draftStore.get(k) : null), setItem: (k, v) => { draftStore.set(k, String(v)); }, removeItem: k => { draftStore.delete(k); }};
  seedCache(storage, 'member-A', stateOf('A 저장본'));
  // A 가 쓴 뒤 로그인이 풀려 서버에 못 보낸 기록이 기기에 남는다.
  const aSession = sessionWith({storage, draftStorage, subject: async () => ({ok: true, subject: 'member-A'}),
    get: async () => ({ok: true, revision: 1, state: stateOf('A 저장본'), subject: 'member-A', writeSubjectBound: true}),
    put: async () => ({ok: false, status: 401, code: 'unauthenticated'})}).session;
  await aSession.start();
  aSession.apply('new', fields);
  const unsent = aSession.state();
  await aSession.act('retry');
  assert.equal(aSession.snapshot().phase, 'login');
  const pendingKey = [...draftStore.keys()].find(k => k.endsWith(':member-A'));
  assert.ok(pendingKey, 'A 의 못 보낸 기록이 기기에 남았다');
  // 같은 기기에 B 가 들어온다 — 표식은 A, 서버는 B.
  const bEvents = [];
  const bPuts = [];
  const bSession = sessionWith({storage, draftStorage, subject: async () => ({ok: true, subject: 'member-B'}),
    get: async () => ({ok: true, revision: 1, state: stateOf('B 서버본'), subject: 'member-B', writeSubjectBound: true}),
    put: async body => { bPuts.push(body); return {ok: true, revision: 2}; }, onState: s => bEvents.push(s)}).session;
  await bSession.start();
  assert.equal(JSON.stringify(bEvents).includes('A 저장본'), false, 'B 화면에 A 의 저장본이 없다');
  assert.equal(bSession.snapshot().dirty, false, 'A 의 못 보낸 기록을 B 에게 올리지 않는다');
  assert.deepEqual(bPuts, []);
  assert.ok(draftStore.get(pendingKey), 'A 의 못 보낸 기록은 없애지 않는다');
  // A 가 다시 들어온다 — 이어서 서버로 보낸다.
  const aPuts = [];
  const again = sessionWith({storage, draftStorage, subject: async () => ({ok: true, subject: 'member-A'}),
    get: async () => ({ok: true, revision: 1, state: stateOf('A 서버본'), subject: 'member-A', writeSubjectBound: true}),
    put: async body => { aPuts.push(body); return {ok: true, revision: 2}; }}).session;
  await again.start();
  assert.deepEqual(again.state(), unsent, 'A 의 못 보낸 기록이 되살아난다');
  await again.act('retry');
  assert.equal(aPuts.length, 1, 'A 의 못 보낸 기록이 서버로 간다');
  assert.equal(draftStore.get(pendingKey) ?? null, null);
});


// #2001: index.html 맨 위의 작은 스크립트는 화면 모듈이 뜨기 전에 계정 확인 요청을 미리 보낸다(저장본과 로그인 표식이 있을 때만).
// 키 글자는 workspace-cache.mjs 와, 시간 제한은 api.mjs 와 같아야 한다 — 실제 스크립트를 가짜 저장소·가짜 fetch 위에서 돌려 맞춘다.
test('#2001 index.html 의 미리 보내기 스크립트: 저장본·표식이 있을 때만 /api/subject 를 한 번 보내고 답을 남긴다', async () => {
  const html = readFileSync(new URL('../public/v41/index.html', import.meta.url), 'utf8');
  const script = html.match(/<script>\/\* #2001:[\s\S]*?<\/script>/)?.[0].replace(/^<script>/, '').replace(/<\/script>$/, '');
  assert.ok(script, 'index.html 에 #2001 미리 보내기 스크립트가 있다');
  assert.ok(html.indexOf('/* #2001:') < html.indexOf('type="module"'), '화면 모듈 스크립트보다 먼저 실행된다');
  assert.match(script, new RegExp('},' + SUBJECT_TIMEOUT_MS + '\\)'), '시간 제한이 api.mjs 의 SUBJECT_TIMEOUT_MS 와 같다');
  // 스크립트는 따로 만든 실행 영역(vm)에서 돌아 객체의 원형이 다르다 — 값만 견주도록 JSON 으로 옮긴다.
  const plainOf = value => JSON.parse(JSON.stringify(value));
  const run = async ({seed, answer}) => {
    const storage = fakeStorage();
    seed(storage);
    const asked = [];
    const sandbox = {localStorage: storage, AbortController, setTimeout, clearTimeout, Date,
      fetch: async (url, init) => { asked.push([url, init?.credentials]); return answer(); }};
    sandbox.window = sandbox;
    vm.runInNewContext(script, sandbox);
    return {asked, early: sandbox.__lt41EarlySubject};
  };
  const both = s => { writeCachedWorkspace(s, 'member-A', stateOf('A')); rememberLoginSubject(s, 'member-A'); };
  const sent = await run({seed: both, answer: async () => new Response(JSON.stringify({subject: 'member-A'}), {status: 200})});
  assert.deepEqual(plainOf(sent.asked), [['/api/subject', 'same-origin']]);
  assert.deepEqual(plainOf(await sent.early.done), {ok: true, status: 200, subject: 'member-A'});
  const gone = await run({seed: both, answer: async () => new Response(JSON.stringify({error: {code: 'unauthenticated'}}), {status: 401})});
  assert.deepEqual(plainOf(await gone.early.done), {ok: false, status: 401, subject: null});
  const down = await run({seed: both, answer: async () => { throw new TypeError('offline'); }});
  assert.deepEqual(plainOf(await down.early.done), {ok: false, status: 0, code: 'network', subject: null});
  const plain = await run({seed: both, answer: async () => new Response('<html></html>', {status: 200})});
  assert.deepEqual(plainOf(await plain.early.done), {ok: true, status: 200, subject: null}, '식별자가 없는 답은 식별자 없음으로 남긴다');
  assert.equal((await run({seed: s => rememberLoginSubject(s, 'member-A'), answer: async () => new Response('{}')})).asked.length, 0, '저장본이 없으면 보내지 않는다');
  assert.equal((await run({seed: s => writeCachedWorkspace(s, 'member-A', stateOf('A')), answer: async () => new Response('{}')})).asked.length, 0, '표식이 없으면 보내지 않는다');
});

test('로그아웃하면 관심 아티스트 · 마지막 아티스트 · 늘 열릴 트리 · 마지막 보기 범위 · 마지막 담은 자리도 비우고, 화면 설정은 남긴다', async () => {
  const storage = fakeStorage(), choices = {'lt41.myArtists': '["가수"]', 'lt41.momentArtist': '{"artist":"가수"}', 'lt41.quickAddTarget': 'fixed', 'lt41.quickAddTreeId': 'tree-a',
    'lt41.momentScope': '{"scope":"tree","shareId":"share-a"}', 'lt41.lastAddPlace': 'tree-a', 'lt41.lastAddPlaceOrigin': 'tree-b', 'lt41.detailedAddTreeId': 'tree-c'};
  const fill = () => { for (const [k, v] of Object.entries({...choices, 'lt41.theme': 'night'})) storage.setItem(k, v); };
  assert.deepEqual([...MEMBER_CHOICE_KEYS].sort(), Object.keys(choices).sort());
  fill(); forgetMemberChoices(storage); assert.deepEqual([...storage.map.keys()], ['lt41.theme']); forgetMemberChoices(null);
  let ok = false;
  const api = {get: async () => ({ok: true, revision: 0, state: {version: 1, trees: []}, subject: 'member-A', writeSubjectBound: true}), put: async () => ({ok: true, revision: 1}), logout: async () => ({ok})};
  const session = createMemberSession({api, delay: () => new Promise(() => {}), navigate: () => {}, draftStorage: null, cacheStorage: storage});
  await session.start(); fill();
  await session.act('logout'); assert.equal(storage.getItem('lt41.myArtists'), '["가수"]', '로그아웃하지 못했으면 그대로 둔다');
  ok = true; await session.act('logout');
  assert.deepEqual(MEMBER_CHOICE_KEYS.filter(k => storage.getItem(k) !== null), []); assert.equal(storage.getItem('lt41.theme'), 'night');
  session.dispose();
});

test('5 · 5.1 의 나가기도 4.1 과 같은 목록을 비운다', () => {
  const list = /const CHOICES = \[([^\]]+)\]/.exec(readFileSync(new URL('../public/v51/keep.js', import.meta.url), 'utf8'))[1];
  assert.deepEqual([...list.matchAll(/'([^']+)'/g)].map(m => m[1]), [...MEMBER_CHOICE_KEYS]);
});
