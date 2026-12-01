import test from 'node:test';
import assert from 'node:assert/strict';
import { diffWorkspaceDelta, createSyncController } from '../public/v41/sync-controller.mjs';
import { createMemberSession } from '../public/v41/member-session.mjs';
import { createTree, validateState, EMPTY_STATE } from '../public/v41/domain.mjs';

/**
 * 보유 저장 클라이언트 규칙(#1815 1차) 시험.
 * 서버 판은 tests/workspace-delta.test.mjs, PostgreSQL 판은 tests/workspace-delta-postgres.test.mjs를 본다.
 */
const CLOCK = '2026-10-27T00:00:00.000Z';
const baseFields = { subject: '별', note: '기억', emotion: '설렘', date: '2026-10-27', url: '' };
function stateWith(...titles) {
  return { version: 1, trees: titles.map(title => createTree({ ...baseFields, title }, CLOCK)), prefs: { ...EMPTY_STATE().prefs } };
}

test('#1815 델타: 단일 트리 편집은 그 트리만, 새 트리·삭제·순서·설정을 나눠 낸다', () => {
  const base = stateWith('첫 트리', '둘째 트리');
  const [first, second] = base.trees;
  // 단일 트리 편집
  let next = structuredClone(base);
  next.trees[0] = { ...first, title: '고친 첫 트리' };
  let delta = diffWorkspaceDelta(base, next);
  assert.deepEqual(delta.trees.upsert.map(t => t.id), [first.id]);
  assert.deepEqual(delta.trees.remove, []);
  assert.equal(delta.treeOrder, null);
  assert.equal(delta.prefs, null);
  // 새 트리
  const third = createTree({ ...baseFields, title: '셋째 트리' }, CLOCK);
  next = { ...base, trees: [...base.trees, third] };
  delta = diffWorkspaceDelta(base, next);
  assert.deepEqual(delta.trees.upsert.map(t => t.id), [third.id]);
  // 삭제
  next = { ...base, trees: [first] };
  delta = diffWorkspaceDelta(base, next);
  assert.deepEqual(delta.trees.remove, [second.id]);
  assert.deepEqual(delta.trees.upsert, []);
  // 순서만
  next = { ...base, trees: [second, first] };
  delta = diffWorkspaceDelta(base, next);
  assert.deepEqual(delta.treeOrder, [second.id, first.id]);
  assert.deepEqual(delta.trees.upsert, []);
  // 설정만
  next = { ...base, prefs: { ...base.prefs, titleDisplay: 'mine' } };
  delta = diffWorkspaceDelta(base, next);
  assert.equal(delta.prefs.titleDisplay, 'mine');
  assert.deepEqual(delta.trees.upsert, []);
  // 다중 트리 변경(옮기기처럼): 바뀐 두 트리만
  next = structuredClone(base);
  next.trees[0] = { ...first, title: 'A' };
  next.trees[1] = { ...second, title: 'B' };
  delta = diffWorkspaceDelta(base, next);
  assert.deepEqual(delta.trees.upsert.map(t => t.id).sort(), [first.id, second.id].sort());
});

function memStorage() {
  const map = new Map();
  return { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k),
    key: i => [...map.keys()][i] ?? null, get length() { return map.size; } };
}
function settle() { return new Promise(resolve => setImmediate(resolve)); }

// 동기 컨트롤러를 직접 돌리는 시험용 하네스. 실제 사용은 회원 세션이 wrap하더라도 규칙은 여기에서 고정한다.
function syncHarness(api, initial) {
  let state = initial;
  const controller = createSyncController({
    getState: () => state,
    replaceState: next => { state = next; },
    api,
    draftStorage: null,
    cacheStorage: null,
    delay: () => Promise.resolve(),
    makeClientKey: (() => { let i = 0; return () => `key-${++i}`; })(),
    navigate: () => {},
  });
  return { controller, get: () => state, set: next => { state = next; } };
}

test('#1815 동기화: PATCH가 있으면 바뀐 트리만 보내고 전체 PUT은 하지 않는다', async () => {
  const server = stateWith('첫 트리', '둘째 트리');
  const calls = [];
  const api = {
    get: async () => ({ ok: true, revision: 3, state: structuredClone(server), subject: 'member-A' }),
    patch: async delta => { calls.push(['patch', delta]); return { ok: true, revision: 4 }; },
    put: async body => { calls.push(['put', body]); return { ok: true, revision: 4 }; },
    logout: async () => ({ ok: true }),
  };
  const h = syncHarness(api, structuredClone(server));
  await h.controller.start();
  const edited = structuredClone(server);
  edited.trees[0] = { ...edited.trees[0], title: '고친 첫 트리' };
  h.set(edited);
  h.controller.markLocalSave();
  await settle(); await settle();
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'patch');
  const delta = calls[0][1];
  assert.deepEqual(delta.trees.upsert.map(t => t.id), [server.trees[0].id]);
  assert.deepEqual(delta.trees.remove, []);
  assert.equal(delta.expectedRevision, 3);
  assert.equal(delta.state, undefined, '전체 문서(state)는 보내지 않는다');
  assert.equal(h.controller.status().phase, 'synced');
});

test('#1815 동기화: PATCH가 405면 같은 번호·키로 전체 PUT으로 한 번 다시 보낸다', async () => {
  const server = stateWith('첫 트리');
  const calls = [];
  const api = {
    get: async () => ({ ok: true, revision: 1, state: structuredClone(server), subject: 'member-A' }),
    patch: async delta => { calls.push(['patch', delta]); return { ok: false, status: 405, code: 'method_not_allowed' }; },
    put: async body => { calls.push(['put', body]); return { ok: true, revision: 2 }; },
    logout: async () => ({ ok: true }),
  };
  const h = syncHarness(api, structuredClone(server));
  await h.controller.start();
  const edited = structuredClone(server);
  edited.trees[0] = { ...edited.trees[0], title: '고친 트리' };
  h.set(edited);
  h.controller.markLocalSave();
  await settle(); await settle(); await settle();
  assert.deepEqual(calls.map(c => c[0]), ['patch', 'put']);
  assert.equal(calls[0][1].clientKey, calls[1][1].clientKey, '같은 요청 키로 다시 보낸다');
  assert.equal(calls[0][1].expectedRevision, calls[1][1].expectedRevision);
  assert.deepEqual(calls[1][1].state.trees[0].title, '고친 트리');
  assert.equal(h.controller.status().phase, 'synced');
  // 다음 편집은 PATCH를 다시 시도하지 않는다(이 세션은 PUT만).
  const again = structuredClone(edited);
  again.trees[0] = { ...again.trees[0], title: '또 고친 트리' };
  h.set(again);
  h.controller.markLocalSave();
  await settle(); await settle();
  assert.equal(calls.at(-1)[0], 'put');
});

test('#1815 동기화: PATCH가 없으면(기존 시험·구 API) 전체 PUT을 그대로 쓴다', async () => {
  const server = stateWith('첫 트리');
  const calls = [];
  const api = {
    get: async () => ({ ok: true, revision: 1, state: structuredClone(server), subject: 'member-A' }),
    put: async body => { calls.push(body); return { ok: true, revision: 2 }; },
    logout: async () => ({ ok: true }),
  };
  const h = syncHarness(api, structuredClone(server));
  await h.controller.start();
  const edited = structuredClone(server);
  edited.trees[0] = { ...edited.trees[0], title: '고친 트리' };
  h.set(edited);
  h.controller.markLocalSave();
  await settle(); await settle();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].state.trees[0].title, '고친 트리');
  assert.equal(h.controller.status().phase, 'synced');
});

test('#1815 회원 세션: delta-writes를 알린 서버에는 PATCH로, 알리지 않으면 PUT으로 간다', async () => {
  // 알린 서버
  {
    let server = { version: 1, trees: [], prefs: { ...EMPTY_STATE().prefs } };
    let revision = 0;
    const patches = [], puts = [];
    const api = {
      get: async () => ({ ok: true, revision, state: structuredClone(server), subject: 'member-A', writeSubjectBound: true, deltaWrites: true }),
      put: async body => { puts.push(body); server = structuredClone(body.state); return { ok: true, revision: ++revision }; },
      patch: async delta => {
        patches.push(delta);
        const removed = new Set(delta.trees.remove ?? []);
        const byId = new Map((delta.trees.upsert ?? []).map(t => [t.id, t]));
        const remaining = server.trees.filter(t => !removed.has(t.id)).map(t => byId.get(t.id) ?? t);
        for (const t of byId.values()) if (!remaining.some(x => x.id === t.id)) remaining.push(t);
        server = validateState({ version: 1, trees: remaining, prefs: delta.prefs ?? server.prefs });
        return { ok: true, revision: ++revision };
      },
      logout: async () => ({ ok: true }),
    };
    const session = createMemberSession({ api, delay: () => new Promise(() => {}), draftStorage: null, cacheStorage: null });
    await session.start();
    session.apply('new', { subject: '별', title: '처음', note: '기억', date: '2026-10-31', emotion: '설렘', url: '' });
    await session.act('retry');
    assert.equal(patches.length, 1, '알린 서버에는 PATCH로 간다');
    assert.equal(puts.length, 0);
    assert.equal(patches[0].expectedSubject, 'member-A');
    assert.equal(patches[0].trees.upsert.length, 1);
    session.dispose();
  }
  // 알리지 않은 서버(기존 시험 모형)
  {
    let server = { version: 1, trees: [], prefs: { ...EMPTY_STATE().prefs } };
    let revision = 0;
    const puts = [];
    const api = {
      get: async () => ({ ok: true, revision, state: structuredClone(server), subject: 'member-A', writeSubjectBound: true }),
      put: async body => { puts.push(body); server = structuredClone(body.state); return { ok: true, revision: ++revision }; },
      logout: async () => ({ ok: true }),
    };
    const session = createMemberSession({ api, delay: () => new Promise(() => {}), draftStorage: null, cacheStorage: null });
    await session.start();
    session.apply('new', { subject: '별', title: '처음', note: '기억', date: '2026-10-31', emotion: '설렘', url: '' });
    await session.act('retry');
    assert.equal(puts.length, 1, '알리지 않으면 PUT으로 간다');
    session.dispose();
  }
});
