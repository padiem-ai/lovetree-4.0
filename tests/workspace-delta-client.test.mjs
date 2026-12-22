import test from 'node:test';
import assert from 'node:assert/strict';
import { diffWorkspaceDelta, createSyncController } from '../public/v41/sync-controller.mjs';
import { createMemberSession, memberPrefs } from '../public/v41/member-session.mjs';
import { createPreviewGate, PREVIEW_WAIT_MS } from '../public/v41/shell/preview-gate.mjs';
import { createBootRuntime } from '../public/v41/shell/boot-runtime.mjs';
// #2022: 기본은 올리기 꺼짐이다. 이 파일의 보관 파일 시험은 올리기를 켰을 때의 동작을 본다.
globalThis.LT41_UPLOADS_ENABLED = true;
import { shelfBook, bookMeta, COVER_PALETTE } from '../public/v41/views/shelf/shelf-model.mjs';
import { buildOpenPreview } from '../public/v41/workspace-preview.mjs';
import { createWorkspaceApi } from '../public/v41/api.mjs';
import { createApiHandler } from '../server/http.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createTree, addMoment, validateState, EMPTY_STATE, MAX_TREES } from '../public/v41/domain.mjs';
import { guardWorkspaceState, repairTreeForRead, workspaceSkeletonOk } from '../public/v41/workspace-guard.mjs';
import { serializeState, diffStateByTree, treeJson } from '../public/v41/state-serial.mjs';
import { readCachedWorkspace } from '../public/v41/workspace-cache.mjs';
import { timingRatio, countRatio } from './helpers/timing-ratio.mjs';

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

// ---------------------------------------------------------------- #1871 클라이언트: 중복 검증 제거

// 예전 구현(트리를 더할 때마다 앞선 트리까지 다시 검증 — 트리 수의 제곱)을 그대로 옮긴 기준이다.
// 새 가드가 같은 결과(읽은 트리·뺀 트리와 이유·고친 칸)를 내는지 견주는 데만 쓴다.
function oldGuard(value, now) {
  const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const skipped = [], repaired = [];
  const unreadable = !isObject(value) || value.version !== 1 || !Array.isArray(value.trees) ? '지원하지 않는 러브트리 파일이에요.' : null;
  let state = { version: 1, trees: [], prefs: isObject(value) ? value.prefs : undefined };
  for (const raw of (unreadable ? [] : value.trees)) {
    const { tree, fields } = repairTreeForRead(raw, now);
    let next;
    try { next = validateState({ version: 1, trees: [...state.trees, tree], prefs: isObject(value) ? value.prefs : undefined }); }
    catch (error) { skipped.push({ id: /^[a-zA-Z0-9_-]{1,80}$/.test(raw?.id) ? raw.id : null, reason: error?.message || '트리 데이터가 올바르지 않아요.' }); continue; }
    state = next;
    if (fields.length && /^[a-zA-Z0-9_-]{1,80}$/.test(tree?.id)) repaired.push({ id: tree.id, fields });
  }
  return { state, skipped, repaired, unreadable };
}
// #2049: 상한(MAX_TREES)을 넘는 문서에서 예전 가드가 내는 결과. 예전 가드를 그대로 돌리면 트리마다 앞선 트리까지 다시 검증해
// (#1964로 상한이 10,000이 된 뒤) 트리 1만 개의 제곱 — 이 시험 하나에 3~4분이 들었다. 그 경우 예전 가드의 결과는 정해져 있다:
// 서로 다른 정상 트리는 상한까지 모두 읽고, 그 뒤 트리는 상한을 넘었다는 같은 이유로 뺀다. 같은 값을 검증 두 번으로 만든다.
function oldGuardPastCap(value) {
  const state = validateState({ version: 1, trees: value.trees.slice(0, MAX_TREES), prefs: value.prefs });
  let reason = null;
  try { validateState({ version: 1, trees: value.trees.slice(0, MAX_TREES + 1), prefs: value.prefs }); }
  catch (error) { reason = error?.message || '트리 데이터가 올바르지 않아요.'; }
  return { state, skipped: value.trees.slice(MAX_TREES).map(tree => ({ id: tree.id, reason })), repaired: [], unreadable: null };
}

test('#1871 가드: 트리마다 한 번만 검증해도 예전 가드와 결과가 같다(같은 id·inbox·어긋난 트리·상한)', () => {
  const now = '2026-12-01T00:00:00.000Z';
  const make = title => createTree({ ...baseFields, title }, CLOCK);
  const good = Array.from({ length: 3 }, (_, i) => make(`트리 ${i}`));
  const duplicate = { ...make('같은 id'), id: good[0].id };
  const broken = { ...make('어긋남'), moments: [{ ...make('x').moments[0], parentId: 'nowhere' }, { ...make('y').moments[0], id: 'y1', parentId: 'nowhere' }] };
  const fixable = { ...make('고쳐 읽기'), updatedAt: '지난주', subject: '' };
  const inboxA = { ...make('모음 A'), inbox: true }, inboxB = { ...make('모음 B'), inbox: true };
  const many = Array.from({ length: MAX_TREES + 2 }, (_, i) => make(`많은 트리 ${i}`));
  const cases = {
    '정상': { version: 1, trees: good, prefs: { theme: 'garden' } },
    '같은 id': { version: 1, trees: [good[0], duplicate, good[1]], prefs: {} },
    '어긋난 트리 섞임': { version: 1, trees: [good[0], broken, good[1]], prefs: {} },
    '고쳐 읽기': { version: 1, trees: [fixable, good[0]], prefs: {} },
    'inbox 둘': { version: 1, trees: [good[0], inboxA, inboxB], prefs: {} },
    '한도 넘는 트리': { version: 1, trees: many, prefs: {} },
    '읽을 수 있는 트리 없음': { version: 1, trees: [broken], prefs: { theme: '모르는 테마' } },
    '뼈대 어긋남': { version: 2, trees: [] },
    '객체 아님': null
  };
  for (const [name, input] of Object.entries(cases)) {
    // 상한을 넘는 경우는 예전 가드의 결과를 바로 만든다(같은 값임을 예전 가드로 한 번 확인했다 — PR #2049 본문).
    const wanted = name === '한도 넘는 트리' ? oldGuardPastCap(structuredClone(input)) : oldGuard(structuredClone(input), now);
    const got = guardWorkspaceState(structuredClone(input), { now });
    assert.deepEqual(got.state.trees, wanted.state.trees, `${name}: 트리`);
    assert.deepEqual(got.skipped, wanted.skipped, `${name}: 뺀 트리`);
    assert.deepEqual(got.repaired, wanted.repaired, `${name}: 고친 칸`);
    assert.equal(got.unreadable, wanted.unreadable, `${name}: 읽기 불가`);
    // 가드를 거친 설정은 뒤의 검증이 정리한 값과 같다.
    assert.deepEqual(validateState(got.state).prefs, validateState(wanted.state).prefs, `${name}: 설정`);
  }
  assert.equal(guardWorkspaceState(cases['한도 넘는 트리']).state.trees.length, MAX_TREES, '트리 상한에서 멈춘다');
  assert.deepEqual(guardWorkspaceState(cases['inbox 둘']).state.trees.map(t => t.inbox), [false, true, false]);
});

test('#1871 가드: 트리 수가 늘어도 검증 횟수가 트리 수에 비례한다(제곱이 아니다)', () => {
  const trees = Array.from({ length: 50 }, (_, i) => {
    let tree = createTree({ ...baseFields, title: `트리 ${i}` }, CLOCK);
    for (let n = 0; n < 40; n += 1) tree = addMoment(tree, { ...baseFields, title: `순간 ${n}`, relation: '이어서' }, tree.moments[0].id, CLOCK);
    return tree;
  });
  const guardOf = list => guardWorkspaceState({ version: 1, trees: list, prefs: {} });
  const ten = trees.slice(0, 10);
  // 검증 횟수는 시간과 무관하게 센다: 트리 목록을 읽은 횟수의 비율(선형이면 5배, 제곱이면 25배). 기준 12배 밑이면 선형이다.
  const counted = countRatio({ small: { fn: guardOf, list: ten }, big: { fn: guardOf, list: trees } });
  assert.ok(counted.ratio < 12, '트리 10개 ' + counted.smallCount + '회, 50개 ' + counted.bigCount + '회');
  // 시간은 절대 ms 기준 없이, 같은 실행 안에서 번갈아 잰 중앙값 비율만 본다(기준 12배는 그대로).
  const timed = timingRatio({ small: () => guardOf(ten), big: () => guardOf(trees) });
  assert.ok(timed.ratio < 12, '트리 10개 ' + timed.smallMs.toFixed(3) + 'ms, 50개 ' + timed.bigMs.toFixed(3) + 'ms, 비율 ' + timed.ratio.toFixed(2));
});

test('#1871 델타·직렬화: 트리별 캐시 방식은 기존 JSON 방식과 같은 결과를 낸다', () => {
  const base = { version: 1, trees: [createTree({ ...baseFields, title: '가' }, CLOCK), createTree({ ...baseFields, title: '나' }, CLOCK)], prefs: { ...EMPTY_STATE().prefs } };
  const [first, second] = base.trees;
  const third = createTree({ ...baseFields, title: '다' }, CLOCK);
  const nexts = [
    base,
    { ...base, trees: [{ ...first, title: '고침' }, second] },
    { ...base, trees: [...base.trees, third] },
    { ...base, trees: [first] },
    { ...base, trees: [second, first] },
    { ...base, trees: [second, { ...first, title: '고침' }, third], prefs: { ...base.prefs, titleDisplay: 'video' } },
    { ...base, prefs: { ...base.prefs, theme: 'garden' } }
  ];
  for (const next of nexts) {
    assert.equal(serializeState(next), JSON.stringify(next));
    assert.deepEqual(diffStateByTree(base, next), diffWorkspaceDelta(structuredClone(base), structuredClone(next)));
  }
  assert.equal(diffStateByTree(null, base), null);
  // 문서 모양이 아닌 값은 기존 방식으로 만든다.
  const odd = { trees: [first], prefs: {}, version: 1, extra: true };
  assert.equal(serializeState(odd), JSON.stringify(odd));
  // 트리 객체가 같으면 문자열을 다시 만들지 않는다 — 같은 결과가 같은 문자열 객체로 이어진다.
  assert.equal(treeJson(first), treeJson(first));
});

test('#1871 세션: 읽은 큰 기록에서 한 순간만 고치면 바뀐 트리 하나만 델타로 가고 다른 트리는 그대로다', async () => {
  const trees = Array.from({ length: 6 }, (_, i) => {
    let tree = createTree({ ...baseFields, title: `트리 ${i}` }, CLOCK);
    for (let n = 0; n < 5; n += 1) tree = addMoment(tree, { ...baseFields, title: `순간 ${n}`, relation: '이어서' }, tree.moments[0].id, CLOCK);
    return tree;
  });
  const server = validateState({ version: 1, trees, prefs: {} });
  const patches = [];
  const api = {
    get: async () => ({ ok: true, status: 200, revision: 1, subject: 'usr_x', writeSubjectBound: true, deltaWrites: true, state: structuredClone(server) }),
    patch: async delta => { patches.push(delta); return { ok: true, status: 200, revision: 1 + patches.length }; },
    put: async () => { throw new Error('PUT은 쓰지 않는다'); },
    logout: async () => ({ ok: true })
  };
  const session = createMemberSession({ api, delay: () => Promise.resolve(), onState: () => {}, draftStorage: null, cacheStorage: null });
  await session.start();
  const target = server.trees[2];
  session.apply('edit', { ...baseFields, title: '고친 순간', relation: '이어서' }, { treeId: target.id, momentId: target.moments[1].id });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(patches.length, 1);
  assert.deepEqual(patches[0].trees.upsert.map(t => t.id), [target.id]);
  assert.deepEqual(patches[0].trees.remove, []);
  assert.equal(patches[0].treeOrder, undefined);
  assert.equal(session.state().trees.find(t => t.id === target.id).moments[1].title, '고친 순간');
  assert.deepEqual(session.state().trees.filter(t => t.id !== target.id), server.trees.filter(t => t.id !== target.id), '다른 트리는 그대로다');
  // 두 번째 편집도 같은 방식이고, 뒤이은 요청의 기준은 방금 저장한 본문이다.
  session.apply('edit', { ...baseFields, title: '또 고침', relation: '이어서' }, { treeId: target.id, momentId: target.moments[1].id });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(patches.length, 2);
  assert.deepEqual(patches[1].trees.upsert.map(t => t.id), [target.id]);
});

test('#1871 세션: 빠른 추가로 생기는 inbox 트리는 하나뿐이고, 설정만 바꾸면 설정만 보낸다', async () => {
  const patches = [];
  const api = {
    get: async () => ({ ok: true, status: 200, revision: 1, subject: 'usr_x', writeSubjectBound: true, deltaWrites: true, state: { version: 1, trees: [], prefs: {} } }),
    patch: async delta => { patches.push(delta); return { ok: true, status: 200, revision: 1 + patches.length }; },
    put: async () => ({ ok: true, status: 200, revision: 1 }),
    logout: async () => ({ ok: true })
  };
  const session = createMemberSession({ api, delay: () => Promise.resolve(), onState: () => {}, draftStorage: null, cacheStorage: null });
  await session.start();
  session.apply('quickAdd', { url: 'https://youtu.be/dQw4w9WgXcQ' });
  session.apply('quickAdd', { url: 'https://youtu.be/9bZkp7q19f0' });
  const trees = session.state().trees;
  assert.equal(trees.filter(t => t.inbox).length, 1);
  assert.equal(trees.length, 1);
  assert.equal(trees[0].moments.length, 2);
  await new Promise(resolve => setTimeout(resolve, 20));
  const before = patches.length;
  session.apply('setPrefs', { titleDisplay: 'video' });
  await new Promise(resolve => setTimeout(resolve, 20));
  const last = patches.at(-1);
  assert.ok(patches.length > before);
  assert.deepEqual(last.trees.upsert, [], '설정만 바꾸면 트리는 보내지 않는다');
  assert.equal(last.prefs.titleDisplay, 'video');
});

test('#1871 조용한 확인: 개정만 요약으로 확인하고, 바뀌었을 때만 전체를 받는다(옛 서버는 전체 읽기로 돌아간다)', async () => {
  const empty = { version: 1, trees: [], prefs: { ...EMPTY_STATE().prefs } };
  const calls = [];
  let serverRevision = 3;
  let summaryAnswers = true;
  const api = {
    get: async () => { calls.push('get'); return { ok: true, status: 200, revision: serverRevision, subject: 'usr_x', writeSubjectBound: true, state: structuredClone(empty) }; },
    peekRevision: async () => { calls.push('peek'); return summaryAnswers ? { ok: true, status: 200, revision: serverRevision, subject: 'usr_x', summary: true, state: null } : { ok: true, status: 200, revision: serverRevision, subject: 'usr_x', summary: false, state: structuredClone(empty) }; },
    put: async () => ({ ok: true, status: 200, revision: serverRevision + 1 }),
    logout: async () => ({ ok: true })
  };
  let state = empty;
  const controller = createSyncController({ getState: () => state, replaceState: next => { state = next; }, api, draftStorage: null, cacheStorage: null, delay: () => Promise.resolve() });
  await controller.start();
  calls.length = 0;
  await controller.check();
  assert.deepEqual(calls, ['peek'], '개정이 같으면 전체를 받지 않는다');
  serverRevision = 4;
  await controller.check();
  assert.deepEqual(calls, ['peek', 'peek', 'get'], '개정이 바뀌면 전체를 받아 그대로 불러온다');
  assert.equal(controller.snapshot().revision, 4);
  calls.length = 0;
  await controller.check();
  assert.deepEqual(calls, ['peek'], '다시 같은 개정');
  // 요약을 모르는 서버: 전체로 되돌아가고, 이 세션에서는 다시 요약을 묻지 않는다.
  summaryAnswers = false;
  serverRevision = 5;
  calls.length = 0;
  await controller.check();
  assert.deepEqual(calls, ['peek', 'get']);
  calls.length = 0;
  await controller.check();
  assert.deepEqual(calls, ['get'], '요약을 모르는 서버에는 다시 묻지 않는다');
});

test('#1871 조용한 확인: 고친 것이 있으면 아무것도 묻지 않고, 요약이 없는 api는 기존 그대로 전체를 받는다', async () => {
  const empty = { version: 1, trees: [], prefs: { ...EMPTY_STATE().prefs } };
  const calls = [];
  const plain = {
    get: async () => { calls.push('get'); return { ok: true, status: 200, revision: 1, subject: 'usr_x', writeSubjectBound: true, state: structuredClone(empty) }; },
    put: async () => ({ ok: true, status: 200, revision: 2 }), logout: async () => ({ ok: true })
  };
  let state = empty;
  const controller = createSyncController({ getState: () => state, replaceState: next => { state = next; }, api: plain, draftStorage: null, cacheStorage: null, delay: () => new Promise(() => {}) });
  await controller.start();
  calls.length = 0;
  await controller.check();
  assert.deepEqual(calls, ['get'], 'peekRevision이 없으면 기존처럼 전체 읽기다');
  state = { ...empty, prefs: { ...empty.prefs, titleDisplay: 'video' } };
  controller.markLocalSave();
  calls.length = 0;
  await controller.check();
  assert.deepEqual(calls, [], '고친 것이 있으면 확인하지 않는다');
});

test('#1871 api: peekRevision은 요약 주소를 GET으로 묻고, 요약 표시와 개정만 읽는다', async () => {
  const seen = [];
  const fetchImpl = async (url, init) => { seen.push([url, init.method]); return new Response(JSON.stringify({ revision: 7, savedAt: null, subject: 'usr_x', summary: true, prefs: {}, trees: [] }), { status: 200, headers: { 'content-type': 'application/json' } }); };
  const api = createWorkspaceApi({ fetchImpl });
  const peek = await api.peekRevision();
  assert.deepEqual(seen, [['/api/workspace?view=summary', 'GET']]);
  assert.equal(peek.ok, true);
  assert.equal(peek.revision, 7);
  assert.equal(peek.summary, true);
  assert.equal(peek.subject, 'usr_x');
  // 전체 문서로 답하는 옛 서버는 요약이 아니다.
  const old = createWorkspaceApi({ fetchImpl: async () => new Response(JSON.stringify({ revision: 7, subject: 'usr_x', state: { version: 1, trees: [], prefs: {} } }), { status: 200, headers: { 'content-type': 'application/json' } }) });
  assert.equal((await old.peekRevision()).summary, false);
  // 문서가 아닌 응답(정적 호스트 폴백)은 성공으로 읽지 않는다.
  const html = createWorkspaceApi({ fetchImpl: async () => new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } }) });
  assert.equal((await html.peekRevision()).ok, false);
});

// ---- #1871 읽기 응답 확인을 문서 뼈대 확인으로 바꾼 근거와, 깨진 응답에서 저장이 막히는 시험

test('#1871 근거: 뼈대 확인(workspaceSkeletonOk)은 가드의 "읽을 수 없음" 판정과 모든 모양에서 같다', () => {
  const tree = createTree({ ...baseFields, title: '정상' }, CLOCK);
  const shapes = [
    null, undefined, 0, 'text', [], {}, { version: 1 }, { version: 2, trees: [] }, { version: '1', trees: [] },
    { version: 1, trees: null }, { version: 1, trees: 'x' }, { version: 1, trees: {} },
    { version: 1, trees: [] }, { version: 1, trees: [tree] }, { version: 1, trees: [null, 3, 'x', {}, [], tree] },
    { version: 1, trees: [{ id: 'x', moments: 'broken' }] }, { version: 1, trees: [tree], prefs: 'broken' }
  ];
  for (const shape of shapes) {
    assert.equal(workspaceSkeletonOk(shape), guardWorkspaceState(shape).unreadable === null, JSON.stringify(shape)?.slice(0, 80));
  }
});

test('#1871 깨진 읽기 응답: 문서 뼈대가 어긋나면 읽기를 실패로 다루고, 세션은 저장 연결을 열지 않는다', async () => {
  for (const state of [{ version: 2, trees: [] }, { version: 1, trees: 'x' }, null, 'broken']) {
    const sent = [];
    const fetchImpl = async (url, init) => {
      if (init?.method === 'GET') return new Response(JSON.stringify({ revision: 1, savedAt: null, subject: 'usr_x', writeSubjectBound: true, deltaWrites: true, state }), { status: 200, headers: { 'content-type': 'application/json' } });
      sent.push([init?.method, url]);
      return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
    };
    const api = createWorkspaceApi({ fetchImpl });
    const answer = await api.get();
    assert.equal(answer.ok, false, JSON.stringify(state));
    assert.equal(answer.code, 'storage_unavailable');
    assert.equal(answer.state, null);
    const session = createMemberSession({ api, delay: () => Promise.resolve(), onState: () => {}, draftStorage: null, cacheStorage: null });
    await session.start();
    assert.equal(session.snapshot().owned, false, '읽지 못한 기록 위에는 저장 권한이 없다');
    assert.equal(session.snapshot().writable, false);
    assert.throws(() => session.apply('new', { ...baseFields, title: '새 트리' }), /먼저 내 기록을 불러오고/);
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual(sent, [], '저장 요청은 한 번도 나가지 않는다');
  }
});

test('#1871 깨진 트리가 섞인 읽기 응답: 읽을 수 있는 트리로 열고 안내하며, 저장에는 깨진 트리를 싣지 않는다', async () => {
  const good = createTree({ ...baseFields, title: '정상 트리' }, CLOCK);
  const bad = { ...createTree({ ...baseFields, title: '깨진 트리' }, CLOCK), moments: [{ id: 'broken', parentId: 'nowhere' }] };
  const guards = [];
  const bodies = [];
  const fetchImpl = async (url, init) => {
    if (init?.method === 'GET') return new Response(JSON.stringify({ revision: 1, savedAt: null, subject: 'usr_x', writeSubjectBound: true, deltaWrites: true, state: { version: 1, trees: [bad, good], prefs: {} } }), { status: 200, headers: { 'content-type': 'application/json' } });
    bodies.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ revision: 2, savedAt: null }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const api = createWorkspaceApi({ fetchImpl });
  assert.equal((await api.get()).ok, true, '트리 하나가 깨졌다고 읽기 전체를 버리지 않는다');
  const session = createMemberSession({ api, onGuard: read => guards.push(read), delay: () => Promise.resolve(), onState: () => {}, draftStorage: null, cacheStorage: null });
  await session.start();
  assert.equal(session.snapshot().owned, true);
  assert.deepEqual(session.state().trees.map(tree => tree.id), [good.id], '깨진 트리는 뺀다');
  assert.equal(guards.length, 1);
  assert.deepEqual(guards[0].skipped.map(item => item.id), [bad.id], '뺀 트리를 안내한다');
  session.apply('edit', { ...baseFields, title: '고침' }, { treeId: good.id, momentId: good.moments[0].id });
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(bodies.length, 1);
  assert.equal(JSON.stringify(bodies[0]).includes(bad.id), false, '저장 요청에 깨진 트리는 없다(서버가 원본을 보관한다)');
  assert.deepEqual((bodies[0].trees?.upsert ?? bodies[0].state.trees).map(tree => tree.id), [good.id]);
});

// ---- #1871 깨진 트리가 섞인 계정: 화면 쪽에서 저장해도 서버의 깨진 트리 원본이 남는다(실제 서버 핸들러까지 이어 붙인 시험)
const BROKEN_PRODUCT = 'lovetree-broken-test';
function bridgeFetch(handle) {
  return async (url, init = {}) => {
    const target = new URL(url, 'http://local');
    const method = init.method || 'GET';
    // 셸이 첫 읽기에 붙이는 기능 표시를 그대로 붙인다.
    if (method === 'GET' && target.pathname === '/api/workspace' && !target.search) target.search = '?features=bound-writes,delta-writes';
    const result = await handle({ method, path: target.pathname, query: target.searchParams, headers: Object.fromEntries(Object.entries(init.headers || {}).map(([key, value]) => [key.toLowerCase(), value])), body: typeof init.body === 'string' ? init.body : '' });
    return new Response(JSON.stringify(result.body), { status: result.status, headers: { 'content-type': 'application/json' } });
  };
}
async function brokenAccount({ withPatch = true } = {}) {
  const repo = createMemoryWorkspaceRepo();
  const service = createWorkspaceService({ repo, productId: BROKEN_PRODUCT });
  const served = withPatch ? service : { read: service.read.bind(service), write: service.write.bind(service) };
  const handle = createApiHandler({ authenticate: async () => ({ productId: BROKEN_PRODUCT, subjectId: 'usr_x' }), service: served, productId: BROKEN_PRODUCT });
  const make = title => { const tree = createTree({ ...baseFields, title }, CLOCK); return addMoment(tree, { ...baseFields, title: `${title} 둘째`, relation: '이어서' }, tree.moments[0].id, CLOCK); };
  const [a, b, c] = ['가', '나', '다'].map(make);
  const broken = { ...make('깨짐'), moments: make('깨짐').moments.map((moment, index) => index === 1 ? { ...moment, parentId: null } : moment) };
  await repo.commit({ productId: BROKEN_PRODUCT, subjectId: 'usr_x', doc: { version: 1, trees: [a, broken, b, c], prefs: { theme: 'garden' } }, expectedRevision: 0, clientKey: 'seed', requestHash: 'seed' });
  const storedTrees = async () => (await repo.load({ productId: BROKEN_PRODUCT, subjectId: 'usr_x' })).doc.trees;
  const originalBytes = Buffer.from(JSON.stringify((await storedTrees())[1]), 'utf8');
  const bytesNow = async () => Buffer.from(JSON.stringify((await storedTrees()).find(tree => tree.id === broken.id)), 'utf8');
  const api = createWorkspaceApi({ fetchImpl: bridgeFetch(handle) });
  return { repo, api, a, b, c, broken, originalBytes, bytesNow, storedTrees };
}

test('#1871 깨진 트리 1개 + 화면에서 다른 트리 수정(PATCH) → 서버의 깨진 트리는 바이트 그대로이고, 고객에게는 안내가 간다', async () => {
  const h = await brokenAccount();
  const guards = [];
  const session = createMemberSession({ api: h.api, onGuard: read => guards.push(read), delay: () => Promise.resolve(), onState: () => {}, draftStorage: null, cacheStorage: null });
  await session.start();
  assert.equal(guards.length, 1, '깨진 트리를 뺀 채 열면 안내 신호(onGuard)가 한 번 간다');
  assert.equal(guards[0].quarantined, 1, '서버가 개수를 알렸다');
  assert.deepEqual(session.state().trees.map(tree => tree.id), [h.a.id, h.b.id, h.c.id], '화면에는 읽을 수 있는 세 트리만 있다');
  session.apply('edit', { ...baseFields, title: '고침' }, { treeId: h.b.id, momentId: h.b.moments[0].id });
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(session.status().phase, 'synced');
  assert.equal(Buffer.compare(await h.bytesNow(), h.originalBytes), 0, '깨진 트리 바이트가 그대로다');
  assert.equal((await h.storedTrees())[1].id, h.broken.id, '제자리에 남는다(부분 검증 PATCH)');
  // 백업 내보내기는 화면이 가진 상태를 내려받는다 — 열 수 없는 트리는 파일에 들어 있지 않다(서버에는 남아 있다).
  assert.equal(session.state().trees.some(tree => tree.id === h.broken.id), false);
});

test('#1871 깨진 트리 1개 + 전체 저장(PUT)으로 돌아가는 화면 → 서버의 깨진 트리는 바이트 그대로 남는다', async () => {
  const h = await brokenAccount({ withPatch: false });
  const session = createMemberSession({ api: h.api, delay: () => Promise.resolve(), onState: () => {}, draftStorage: null, cacheStorage: null });
  await session.start();
  session.apply('edit', { ...baseFields, title: '고침' }, { treeId: h.a.id, momentId: h.a.moments[0].id });
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(session.status().phase, 'synced', 'PATCH를 모르는 서버(405)에서는 전체 저장으로 돌아가 저장된다');
  assert.equal(Buffer.compare(await h.bytesNow(), h.originalBytes), 0, '전체 저장 뒤에도 깨진 트리 바이트가 그대로다');
  assert.equal((await h.storedTrees()).length, 4);
});

test('#1871 깨진 트리 1개 + 화면의 트리 순서 변경(전체 검증 PATCH) → 서버의 깨진 트리는 바이트 그대로 남는다', async () => {
  const h = await brokenAccount();
  let state = null;
  const real = h.api;
  const api = {
    get: () => real.get(), logout: () => real.logout(),
    patch: (delta, options) => real.patch({ ...delta, expectedSubject: 'usr_x' }, options),
    put: (body, options) => real.put({ ...body, expectedSubject: 'usr_x' }, options)
  };
  const bodies = [];
  const spy = { ...api, patch: (delta, options) => { bodies.push(delta); return api.patch(delta, options); } };
  const controller = createSyncController({ getState: () => state, replaceState: next => { state = next; }, api: spy, draftStorage: null, cacheStorage: null, delay: () => Promise.resolve() });
  await controller.start();
  assert.deepEqual(state.trees.map(tree => tree.id), [h.a.id, h.b.id, h.c.id]);
  state = { ...state, trees: [state.trees[2], state.trees[0], state.trees[1]] };
  controller.markLocalSave();
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(controller.status().phase, 'synced');
  assert.deepEqual(bodies[0].treeOrder, [h.c.id, h.a.id, h.b.id], '순서 변경은 treeOrder로 간다(서버는 전체 검증 경로)');
  assert.equal(Buffer.compare(await h.bytesNow(), h.originalBytes), 0, '순서 변경 뒤에도 깨진 트리 바이트가 그대로다');
  assert.deepEqual((await h.storedTrees()).filter(tree => tree.id !== h.broken.id).map(tree => tree.id), [h.c.id, h.a.id, h.b.id]);
});

// ---- #1871 첫 열기: 큰 계정은 '트리 요약 + 고른 트리 하나'로 먼저 그리고, 전체 문서를 확인한 뒤에 고칠 수 있다(실제 서버 핸들러까지 이어 붙인 시험)
const OPEN_PRODUCT = 'lovetree-open-test';
function bulkClientTree(title, count) {
  const tree = createTree({ ...baseFields, title }, CLOCK);
  const root = tree.moments[0];
  const moments = [root];
  for (let i = 1; i < count; i += 1) moments.push({ ...root, id: `${tree.id.slice(0, 20)}-b${i}`, parentId: moments[i - 1].id, relation: '이어서', title: `${title} ${i}`, links: [] });
  return validateState({ version: 1, trees: [{ ...tree, moments }] }).trees[0];
}
// beforeFull: 전체 문서 읽기(GET /api/workspace)가 서버에 닿기 직전에 불린다. 붙잡아 두거나, 다른 기기의 저장을 끼워 넣거나,
// { status } 를 돌려 서버 오류를, { reject: true } 를 돌려 연결 끊김을 만든다.
async function bigAccount({ treeCount = 4, perTree = 600, withOpen = true, beforeFull = null } = {}) {
  const repo = createMemoryWorkspaceRepo();
  const service = createWorkspaceService({ repo, productId: OPEN_PRODUCT });
  const served = withOpen ? service : { read: service.read.bind(service), write: service.write.bind(service), patch: service.patch.bind(service),
    readSummary: service.readSummary.bind(service), readTree: service.readTree.bind(service) };
  const handle = createApiHandler({ authenticate: async () => ({ productId: OPEN_PRODUCT, subjectId: 'usr_x' }), service: served, productId: OPEN_PRODUCT });
  const trees = Array.from({ length: treeCount }, (_, i) => bulkClientTree(`트리 ${i + 1}`, perTree));
  await repo.commit({ productId: OPEN_PRODUCT, subjectId: 'usr_x', doc: { version: 1, trees, prefs: { theme: 'garden' } }, expectedRevision: 0, clientKey: 'seed', requestHash: 'seed' });
  const requests = [];
  const bridge = bridgeFetch(handle);
  // 셸(member-runtime)이 첫 열기 읽기에도 기능 표시를 붙이는 것과 같게 한다.
  const api = createWorkspaceApi({ fetchImpl: async (url, init = {}) => {
    requests.push(`${init.method || 'GET'} ${url}`);
    if (beforeFull && (init.method || 'GET') === 'GET' && url === '/api/workspace') {
      const verdict = await beforeFull({ repo });
      if (verdict?.reject) throw new Error('연결이 끊겼어요');
      if (verdict?.status) return new Response(JSON.stringify({ error: { code: verdict.code || 'unavailable', message: '시험용 오류' } }), { status: verdict.status, headers: { 'content-type': 'application/json' } });
    }
    return bridge(url.startsWith('/api/workspace?view=open') ? `${url}&features=bound-writes,delta-writes` : url, init);
  } });
  const storedTrees = async () => (await repo.load({ productId: OPEN_PRODUCT, subjectId: 'usr_x' })).doc.trees;
  return { repo, api, trees, requests, storedTrees };
}
async function until(check, label) {
  for (let i = 0; i < 400; i += 1) { if (check()) return; await new Promise(resolve => setTimeout(resolve, 5)); }
  assert.fail(`기다리던 일이 일어나지 않았어요: ${label}`);
}

test('#1871 첫 열기 미리보기: 트리 요약과 고른 트리로 보기 전용 상태를 만든다', async () => {
  const h = await bigAccount();
  const opened = await h.api.open(h.trees[2].id);
  assert.deepEqual(h.requests, [`GET /api/workspace?view=open&tree=${h.trees[2].id}`]);
  assert.equal(opened.ok, true);
  assert.equal(opened.open, true);
  assert.equal(opened.summary, true);
  assert.equal(opened.state, null, '전체 문서는 오지 않는다');
  const preview = buildOpenPreview({ trees: opened.trees, tree: opened.tree, prefs: opened.prefs });
  assert.deepEqual(preview.trees.map(tree => tree.id), h.trees.map(tree => tree.id), '트리 순서는 요약 순서 그대로다');
  const full = preview.trees[2];
  assert.equal(full.previewStub, undefined);
  assert.deepEqual(full, guardWorkspaceState({ version: 1, trees: [h.trees[2]] }).state.trees[0], '고른 트리는 전체 읽기와 같은 가드를 거친 온전한 트리다');
  for (const stub of preview.trees.filter(tree => tree.id !== full.id)) {
    assert.equal(stub.previewStub, true);
    assert.equal(stub.momentCount, 600, '실제 순간 수를 달아 둔다');
    assert.ok(stub.moments.length >= 1 && stub.moments.length <= 2, '겉만 있는 트리는 표지·시작 순간만 담는다');
    assert.equal(stub.moments.filter(moment => moment.parentId === null).length, 1);
  }
  // 화면 모델과 도메인이 읽을 수 있는 모양이다.
  validateState({ version: 1, trees: preview.trees.map(({ previewStub, momentCount, ...tree }) => tree), prefs: preview.prefs });
  // 믿을 수 없는 응답은 그리지 않는다.
  assert.equal(buildOpenPreview({ trees: opened.trees.filter(tree => tree.id !== opened.tree.id), tree: opened.tree, prefs: opened.prefs }), null, '요약에 없는 트리');
  assert.equal(buildOpenPreview({ trees: null, tree: opened.tree }), null);
  assert.equal(buildOpenPreview({ trees: opened.trees, tree: null }), null);
  assert.equal(buildOpenPreview({ trees: opened.trees, tree: { ...opened.tree, moments: 'broken' }, prefs: opened.prefs }), null);
  assert.equal(buildOpenPreview(), null);
  // inbox는 미리보기에서도 하나만 참이다.
  const twoInbox = buildOpenPreview({ trees: opened.trees.map(tree => ({ ...tree, inbox: true })), tree: { ...opened.tree, inbox: true }, prefs: opened.prefs });
  assert.deepEqual(twoInbox.trees.map(tree => tree.inbox), [true, false, false, false]);
});

test('#1871 첫 열기(세션): 미리보기로 먼저 그리고, 전체 문서가 확인된 뒤에야 고칠 수 있다. 겉만 있는 트리는 서버·기기 저장본으로 나가지 않는다', async () => {
  const h = await bigAccount();
  const cache = memStorage();
  const states = [];
  let release, gateAsked = 0;
  const gate = new Promise(resolve => { release = resolve; });
  const session = createMemberSession({ api: h.api, openTreeId: () => h.trees[2].id, afterPreview: () => { gateAsked += 1; return gate; },
    delay: () => Promise.resolve(), onState: state => states.push(state), draftStorage: null, cacheStorage: cache });
  const started = session.start();
  await until(() => states.length === 1 && h.requests.length === 2, '미리보기 그리기와 전체 읽기 요청');
  await new Promise(resolve => setTimeout(resolve, 40));
  // ① 미리보기만 그려진 상태: 전체 문서 응답이 와 있어도 화면이 그려졌다는 신호 전에는 적용하지 않는다.
  assert.deepEqual(h.requests, [`GET /api/workspace?view=open&tree=${h.trees[2].id}`, 'GET /api/workspace']);
  assert.equal(states.length, 1);
  assert.equal(gateAsked, 1);
  assert.deepEqual(states[0].trees.map(tree => tree.previewStub === true), [true, true, false, true]);
  assert.equal(states[0].trees[2].moments.length, 600);
  assert.equal(session.snapshot().owned, false);
  assert.equal(session.snapshot().writable, false);
  assert.equal(session.status().phase, 'checking');
  assert.throws(() => session.apply('edit', { ...baseFields, title: '고침' }, { treeId: h.trees[2].id, momentId: h.trees[2].moments[0].id }), '서버 확인 전에는 고칠 수 없다');
  assert.equal(session.flushOnHide(), false);
  const cached = () => Object.fromEntries(Array.from({ length: cache.length }, (_, i) => [cache.key(i), cache.getItem(cache.key(i))]));
  assert.equal(Object.keys(cached()).some(key => key.includes('workspace-cache')), false, '미리보기는 기기 저장본으로 남기지 않는다');
  assert.equal(JSON.stringify(cached()).includes('previewStub'), false);
  // ② 화면이 그려진 뒤 전체 문서를 적용한다.
  release();
  await started;
  assert.equal(states.length, 2);
  assert.equal(states[1].trees.some(tree => tree.previewStub), false);
  assert.deepEqual(states[1].trees.map(tree => tree.moments.length), [600, 600, 600, 600]);
  assert.equal(session.status().phase, 'synced');
  assert.equal(session.snapshot().owned, true);
  assert.equal(session.snapshot().writable, true);
  assert.equal(Object.keys(cached()).some(key => key.includes('workspace-cache')), true, '전체 문서를 확인한 뒤에 기기 저장본을 쓴다');
  assert.equal(JSON.stringify(cached()).includes('previewStub'), false, '기기 저장본에는 전체 문서만 들어간다');
  // ③ 고치면 바뀐 트리 하나만 가고, 서버의 다른 트리는 바이트 그대로다.
  const before = await h.storedTrees();
  session.apply('edit', { ...baseFields, title: '고침' }, { treeId: h.trees[2].id, momentId: h.trees[2].moments[0].id });
  await until(() => session.status().phase === 'synced' && h.requests.at(-1) === 'PATCH /api/workspace', '바뀐 트리 저장');
  const stored = await h.storedTrees();
  assert.deepEqual(stored.map(tree => tree.moments.length), [600, 600, 600, 600]);
  assert.equal(JSON.stringify(stored).includes('previewStub'), false);
  for (const at of [0, 1, 3]) assert.equal(JSON.stringify(stored[at]), JSON.stringify(before[at]), '고치지 않은 트리는 그대로다');
  assert.equal(stored[2].moments[0].title, '고침');
});

test('#1871 첫 열기(세션): 작은 계정은 요청 한 번, 미리보기를 쓰지 않는 화면·옛 서버·기기 저장본·로그아웃은 예전 길 그대로다', async () => {
  const open = options => createMemberSession({ delay: () => Promise.resolve(), onState: () => {}, draftStorage: null, cacheStorage: null, ...options });
  // 작은 계정: 열기 읽기가 전체 문서로 답한다 — 요청 한 번, 전체 읽기로 연 것과 같은 상태다.
  const small = await bigAccount({ treeCount: 2, perTree: 5 });
  const a = open({ api: small.api, openTreeId: () => null, afterPreview: () => assert.fail('미리보기가 없으면 기다리지 않는다') });
  await a.start();
  assert.deepEqual(small.requests, ['GET /api/workspace?view=open']);
  assert.equal(a.status().phase, 'synced');
  assert.equal(a.snapshot().writable, true);
  const classic = open({ api: small.api });
  await classic.start();
  assert.deepEqual(small.requests.slice(1), ['GET /api/workspace'], '미리보기를 쓰지 않는 화면(openTreeId 없음)은 전체 읽기 한 번이다');
  assert.deepEqual(a.state(), classic.state());
  // 옛 서버(첫 열기 읽기를 모른다): 400 → 전체 읽기로 돌아가 그대로 열린다.
  const old = await bigAccount({ withOpen: false });
  const b = open({ api: old.api, openTreeId: () => old.trees[1].id });
  await b.start();
  assert.deepEqual(old.requests, [`GET /api/workspace?view=open&tree=${old.trees[1].id}`, 'GET /api/workspace']);
  assert.equal(b.status().phase, 'synced');
  assert.equal(b.state().trees.some(tree => tree.previewStub), false);
  // 기기 저장본으로 이미 그렸으면 열기 읽기를 쓰지 않는다.
  const cache = memStorage();
  const first = open({ api: small.api, cacheStorage: cache });
  await first.start();
  small.requests.length = 0;
  const painted = [];
  const second = open({ api: small.api, cacheStorage: cache, openTreeId: () => null, onState: state => painted.push(state) });
  await second.start();
  // #2001: 저장본을 그리기 전에 "지금 세션이 그 계정이다"를 확인하는 요청이 한 번 앞선다(진짜 서버 길로 /api/subject 가 usr_x 를 답한다).
  assert.deepEqual(small.requests, ['GET /api/subject', 'GET /api/workspace'], '저장본으로 그리기 전에 계정 확인 한 번, 그 뒤에는 전체 읽기만 한다');
  assert.equal(painted.length, 2, '저장본 한 번, 서버본 한 번');
  // 로그아웃(401): 한 번만 묻고 로그인 안내로 간다.
  const asked = [];
  const guest = open({ api: { open: async () => { asked.push('open'); return { ok: false, status: 401, code: 'unauthenticated' }; }, get: async () => { asked.push('get'); return { ok: false, status: 401 }; }, put: async () => ({ ok: false, status: 401 }), logout: async () => ({ ok: true }) }, openTreeId: () => null });
  await guest.start();
  assert.deepEqual(asked, ['open']);
  assert.equal(guest.status().phase, 'login');
});

test('#1871 설정 읽기: 설정만 읽을 때는 문서 전체를 복제하지 않는다', async () => {
  const h = await bigAccount({ treeCount: 2, perTree: 5 });
  const session = createMemberSession({ api: h.api, delay: () => Promise.resolve(), onState: () => {}, draftStorage: null, cacheStorage: null });
  await session.start();
  assert.deepEqual(session.prefs(), session.state().prefs);
  const copy = session.prefs();
  copy.theme = '바뀜';
  assert.notEqual(session.prefs().theme, '바뀜', '돌려준 설정을 고쳐도 세션 문서는 그대로다');
  const counted = { stateCalls: 0, state() { this.stateCalls += 1; return { prefs: { titleDisplay: 'mine' } }; }, prefs() { return { titleDisplay: 'mine' }; } };
  assert.deepEqual(memberPrefs(counted), { titleDisplay: 'mine' });
  assert.equal(counted.stateCalls, 0, 'prefs()가 있으면 state()를 부르지 않는다');
  assert.deepEqual(memberPrefs({ state: () => ({ prefs: { titleDisplay: 'video' } }) }), { titleDisplay: 'video' }, 'prefs()가 없는 모양은 예전처럼 읽는다');
  assert.equal(memberPrefs(null), undefined);
});

// ---- #1871 미리보기 상태: 막아 둔 길, 전체 문서가 끝내 오지 않을 때, 미리보기와 어긋날 때, 문
const APPLY_ACTIONS = ['setPrefs', 'backfillTitles', 'boardSync', 'quickAdd', 'moveMoment', 'treeFromMoments', 'organizeMoments', 'undoOrganize',
  'new', 'add', 'editTree', 'edit', 'cacheMediaMetadata', 'reparent', 'delete', 'undoDelete', 'link', 'unlink', 'deleteTree'];

test('#1871 미리보기 상태: 쓰기·보관·되받기 길이 모두 막혀 있고 서버·기기에 아무것도 나가지 않는다', async () => {
  let release;
  const held = new Promise(resolve => { release = resolve; });
  const h = await bigAccount({ beforeFull: () => held });
  const draft = memStorage(), cache = memStorage(), snaps = [], states = [];
  let session;
  session = createMemberSession({ api: h.api, openTreeId: () => h.trees[1].id, afterPreview: async () => {}, delay: () => Promise.resolve(),
    onState: state => { states.push(state); snaps.push(session.snapshot()); }, draftStorage: draft, cacheStorage: cache });
  const started = session.start();
  await until(() => states.length === 1 && h.requests.length === 2, '미리보기 그리기와 전체 읽기 요청');
  // ① 상태: 셸이 읽는 표지. 그릴 때 이미 preview가 참이다(셸이 ownerVerified를 정하는 근거).
  assert.equal(snaps[0].preview, true);
  assert.equal(snaps[0].owned, false);
  assert.equal(session.snapshot().writable, false);
  assert.equal(session.status().phase, 'checking');
  const before = h.requests.length;
  // ② 모든 쓰기 동작은 던진다(member-session.mjs의 apply 첫 줄: owned·bound·phase 검사).
  for (const name of APPLY_ACTIONS) {
    assert.throws(() => session.apply(name, {}, { treeId: h.trees[1].id, momentId: h.trees[1].moments[0].id }), /먼저 내 기록을 불러오고/, name);
  }
  // ③ 숨김·닫힘 때의 마지막 저장은 owned가 아니면 아무것도 하지 않는다(sync-controller.mjs flushOnHide).
  assert.equal(session.flushOnHide(), false);
  // ④ 받아 오기·덮어쓰기·다시 시도·조용한 확인은 미리보기 동안 아무것도 보내지 않는다(sync-controller.mjs act의 previewing 검사).
  for (const name of ['pull', 'force', 'retry', 'check']) await session.act(name);
  assert.equal(h.requests.length, before, '새 요청이 없다');
  assert.equal(h.requests.some(line => /^(PUT|PATCH) /.test(line)), false, '저장 요청이 없다');
  assert.equal(draft.length, 0, '숨김 보관이 없다');
  assert.equal(cache.length, 0, '기기 저장본이 없다');
  assert.equal(session.status().phase, 'checking');
  // ⑤ 전체 문서가 와서 확인되면 표지가 내려가고 고칠 수 있다.
  release();
  await started;
  assert.equal(session.snapshot().preview, false);
  assert.equal(snaps.at(-1).preview, false, '전체 문서를 그릴 때는 이미 거짓이다');
  assert.equal(session.snapshot().writable, true);
  assert.equal(Array.from({ length: cache.length }, (_, i) => cache.key(i)).some(key => key.includes('workspace-cache')), true, '확인된 뒤에야 기기 저장본을 쓴다');
});

test('#1871 미리보기 상태: 로그아웃하면 늦게 온 전체 문서를 적용하지 않고 표지를 내린다', async () => {
  let release;
  const held = new Promise(resolve => { release = resolve; });
  const h = await bigAccount({ beforeFull: () => held });
  const cache = memStorage(), states = [];
  const session = createMemberSession({ api: { ...h.api, logout: async () => ({ ok: true }) }, openTreeId: () => null, afterPreview: async () => {}, delay: () => Promise.resolve(),
    onState: state => states.push(state), draftStorage: null, cacheStorage: cache, navigate: () => {} });
  const started = session.start();
  await until(() => states.length === 1 && h.requests.length === 2, '미리보기 그리기');
  assert.equal(session.snapshot().preview, true);
  await session.act('logout');
  assert.equal(session.snapshot().preview, false);
  release();
  await started;
  assert.equal(states.at(-1).trees.length, 0, '로그아웃한 뒤에는 기록이 비어 있다');
  assert.equal(states.some(state => state.trees.length && !state.trees.some(tree => tree.previewStub) && state.trees[0].moments.length === 600), false, '전체 문서를 적용하지 않았다');
  assert.equal(session.snapshot().owned, false);
  // 늦게 온 응답의 테마 표식(themeStorage)은 문서 저장본이 아니다 — 문서 저장본 키만 본다.
  assert.equal(Array.from({ length: cache.length }, (_, i) => cache.key(i)).some(key => key.includes('workspace-cache')), false, '기기 저장본이 없다');
});

test('#1871 미리보기 상태: 세션을 버리면(백업 파일 열기·다른 기록으로 이동) 늦게 온 전체 문서를 적용하지 않고 표지를 내린다', async () => {
  let release;
  const held = new Promise(resolve => { release = resolve; });
  const h = await bigAccount({ beforeFull: () => held });
  const cache = memStorage(), states = [];
  const session = createMemberSession({ api: h.api, openTreeId: () => null, afterPreview: async () => {}, delay: () => Promise.resolve(),
    onState: state => states.push(state), draftStorage: null, cacheStorage: cache });
  const started = session.start();
  await until(() => states.length === 1 && h.requests.length === 2, '미리보기 그리기');
  assert.equal(session.snapshot().preview, true);
  session.dispose();
  assert.equal(session.snapshot().preview, false);
  release();
  await started;
  assert.equal(states.length, 1, '세션을 버린 뒤에는 전체 문서를 화면에 내보내지 않는다');
  assert.equal(session.snapshot().owned, false);
  assert.equal(Array.from({ length: cache.length }, (_, i) => cache.key(i)).some(key => key.includes('workspace-cache')), false, '기기 저장본이 없다');
  assert.equal(h.requests.some(line => /^(PUT|PATCH) /.test(line)), false);
});

test('#1871 미리보기 뒤 전체 문서가 끝내 오지 않으면: 연결 끊김·서버 오류·로그인 만료 모두 기록을 비우고 안내하며 아무것도 저장하지 않는다', async () => {
  for (const [label, verdict, phase] of [['연결 끊김', { reject: true }, 'offline'], ['서버 오류', { status: 503 }, 'offline'], ['로그인 만료', { status: 401, code: 'unauthenticated' }, 'login']]) {
    let broken = true;
    const h = await bigAccount({ beforeFull: () => (broken ? verdict : null) });
    const cache = memStorage(), draft = memStorage(), states = [];
    const session = createMemberSession({ api: h.api, openTreeId: () => null, afterPreview: async () => {}, delay: () => Promise.resolve(),
      onState: state => states.push(state), draftStorage: draft, cacheStorage: cache });
    await session.start();
    assert.equal(states[0].trees.some(tree => tree.previewStub), true, label + ': 미리보기는 그려졌다');
    assert.equal(session.status().phase, phase, label);
    assert.equal(states.at(-1).trees.length, 0, label + ': 미리보기를 기록처럼 남겨 두지 않고 비운다(기기 저장본으로 먼저 그린 뒤 실패했을 때와 같다)');
    assert.equal(session.snapshot().preview, false, label);
    assert.equal(session.snapshot().owned, false, label);
    assert.throws(() => session.apply('edit', {}, {}), label);
    assert.equal(h.requests.some(line => /^(PUT|PATCH) /.test(line)), false, label + ': 저장 요청이 없다');
    assert.equal(cache.length, 0, label + ': 기기 저장본이 없다');
    assert.equal(draft.length, 0, label);
    if (phase === 'offline') {
      // 연결이 돌아오면 다시 시도로 열린다.
      broken = false;
      await session.act('retry');
      assert.equal(session.status().phase, 'synced', label + ': 다시 시도');
      assert.equal(session.snapshot().writable, true);
      assert.equal(states.at(-1).trees.every(tree => !tree.previewStub && tree.moments.length === 600), true);
    }
  }
});

test('#1871 미리보기와 전체 문서가 어긋나면(그 사이 다른 기기가 저장): 전체 문서와 그 개정을 따르고 충돌 없이 이어서 저장한다', async () => {
  const h = await bigAccount({ beforeFull: async ({ repo }) => {
    // 미리보기를 받은 뒤, 전체 문서를 받기 전에 다른 기기가 둘째 트리 제목을 고쳐 저장한다.
    const current = await repo.load({ productId: OPEN_PRODUCT, subjectId: 'usr_x' });
    const doc = structuredClone(current.doc);
    doc.trees[1].title = '다른 기기에서 고침';
    await repo.commit({ productId: OPEN_PRODUCT, subjectId: 'usr_x', doc, expectedRevision: current.revision, clientKey: 'other-device', requestHash: 'other-device' });
  } });
  const states = [];
  const session = createMemberSession({ api: h.api, openTreeId: () => h.trees[1].id, afterPreview: async () => {}, delay: () => Promise.resolve(),
    onState: state => states.push(state), draftStorage: null, cacheStorage: memStorage() });
  await session.start();
  assert.equal(states[0].trees[1].title, h.trees[1].title, '미리보기는 옛 제목이다');
  assert.equal(states.at(-1).trees[1].title, '다른 기기에서 고침', '전체 문서가 이긴다');
  assert.equal(session.snapshot().revision, 2, '저장 기준 개정은 전체 문서의 것이다');
  assert.equal(session.status().phase, 'synced');
  session.apply('edit', { ...baseFields, title: '내가 고침' }, { treeId: h.trees[0].id, momentId: h.trees[0].moments[0].id });
  await until(() => session.status().phase === 'synced' && h.requests.at(-1) === 'PATCH /api/workspace', '이어서 저장');
  const stored = await h.repo.load({ productId: OPEN_PRODUCT, subjectId: 'usr_x' });
  assert.equal(stored.revision, 3, '충돌(409) 없이 다음 개정으로 저장됐다');
  assert.equal(stored.doc.trees[1].title, '다른 기기에서 고침', '다른 기기의 저장이 지워지지 않았다');
  assert.equal(stored.doc.trees[0].moments[0].title, '내가 고침');
});

test('#1871 미리보기 문: 화면이 그려졌다는 신호가 오면 풀리고, 신호가 없어도 4초 상한에 풀리며, 화면이 없으면 기다리지 않는다', async () => {
  const listeners = new Set();
  const target = { addEventListener: (name, fn) => listeners.add(fn), removeEventListener: (name, fn) => listeners.delete(fn) };
  const timers = [];
  const make = extra => createPreviewGate({ target, eventName: 'lt41-view-ready', setTimer: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimer: () => {}, ...extra });
  assert.equal(PREVIEW_WAIT_MS, 4000);
  let waiting = make()();
  assert.equal(listeners.size, 1);
  assert.equal(timers.at(-1).ms, 4000);
  [...listeners][0]();
  assert.equal(await waiting, 'painted');
  assert.equal(listeners.size, 0, '신호 뒤 듣기를 거둔다');
  timers.at(-1).fn(); // 늦게 온 타이머는 아무 일도 하지 않는다
  waiting = make()();
  timers.at(-1).fn();
  assert.equal(await waiting, 'timeout');
  assert.equal(listeners.size, 0, '상한 뒤 듣기를 거둔다');
  assert.equal(await make({ hasScreen: () => false })(), 'no-screen');
  assert.equal(listeners.size, 0);
  // 문이 거절돼도 전체 문서 적용은 이어진다(sync-controller의 afterPreview 처리).
  const h = await bigAccount();
  const session = createMemberSession({ api: h.api, openTreeId: () => null, afterPreview: () => Promise.reject(new Error('시험')), delay: () => Promise.resolve(), onState: () => {}, draftStorage: null, cacheStorage: null });
  await session.start();
  assert.equal(session.status().phase, 'synced');
});

test('#1871 미리보기 동안 백업 내려받기와 내 사진·영상 목록은 거절한다(트리 요약만 가진 상태를 기록 전체로 내보내거나, 쓰는 순간을 못 보고 지우지 않게)', async () => {
  const notes = [];
  let clicks = 0, opened = 0;
  const makeCtx = member => {
    const ctx = { member, notify: text => notes.push(text), quarantinedTreeCount: 0, shellDialogs: { rememberOpener() {} }, panel() {}, uploads: { openAssets: () => { opened += 1; } } };
    createBootRuntime(ctx);
    return ctx;
  };
  const savedDocument = globalThis.document;
  globalThis.document = { createElement: () => ({ click() { clicks += 1; } }), getElementById: () => null, activeElement: null };
  try {
    // 미리보기: 문서를 읽지도 않고(state가 던진다) 거절한다. member-session 표지 snapshot().preview를 그대로 읽는다.
    const preview = makeCtx({ snapshot: () => ({ preview: true, owned: false }), state: () => { throw new Error('미리보기 문서를 내보내면 안 된다'); } });
    assert.equal(preview.backup(), false);
    assert.deepEqual(notes, ['내 기록을 확인하는 중이에요. 잠시 뒤 다시 눌러 주세요.']);
    assert.equal(clicks, 0);
    preview.openAssets();
    assert.equal(notes.at(-1), '로그인한 뒤 내가 올린 사진·영상을 확인할 수 있어요.', '사진·영상 목록은 owned가 아니면 열지 않는다');
    assert.equal(opened, 0);
    // 서버 확인 뒤에는 예전처럼 내려받고 목록도 연다.
    const confirmed = makeCtx({ snapshot: () => ({ preview: false, owned: true }), state: () => ({ version: 1, trees: [] }) });
    assert.equal(await confirmed.backup(), true);
    assert.equal(clicks, 1);
    confirmed.openAssets();
    assert.equal(opened, 1);
  } finally { globalThis.document = savedDocument; }
});

test('#1871 미리보기 서재: 겉만 있는 트리의 책 아래 줄(순간 수·마지막 날짜)이 확인 뒤와 같다', async () => {
  const h = await bigAccount();
  // 다른 기기가 둘째·셋째 트리에 더 늦은 날짜의 순간을 남긴 상태로 만든다.
  const current = await h.repo.load({ productId: OPEN_PRODUCT, subjectId: 'usr_x' });
  const doc = structuredClone(current.doc);
  doc.trees[1].moments[3].date = '2026-11-20';
  doc.trees[2].moments[599].date = '2026-12-02';
  await h.repo.commit({ productId: OPEN_PRODUCT, subjectId: 'usr_x', doc, expectedRevision: current.revision, clientKey: 'later-dates', requestHash: 'later-dates' });
  const opened = await h.api.open(h.trees[0].id);
  const preview = buildOpenPreview({ trees: opened.trees, tree: opened.tree, prefs: opened.prefs });
  const full = (await h.api.get()).state;
  const now = new Date(2026, 11, 5);
  const metaOf = tree => bookMeta(shelfBook(tree, 0, COVER_PALETTE, value => value), now);
  assert.equal(preview.trees.filter(tree => tree.previewStub).length, 3);
  full.trees.forEach((tree, at) => assert.equal(metaOf(preview.trees[at]), metaOf(tree), `트리 ${at}`));
  assert.match(metaOf(preview.trees[2]), /^600개 순간 · 3일 전 추가$/, '마지막 날짜가 큰 쪽(12월 2일)을 센다');
});

// ---------------------------------------------------------------- #1914 저장 충돌 처리
// 실제 서버 처리기(server/http.js + workspace-service + 메모리 저장소)에 회원 세션 여러 개를 붙여 본다.
// 저장은 대기 시간에 기대지 않고 session.act('retry')로 끝까지 밀어 넣는다(저장 대기는 끝나지 않는 약속).
const PRODUCT_1914 = 'lovetree-1914-test';
const SUBJECT_1914 = 'usr_1914';
async function account1914({ prefs = { theme: 'garden' } } = {}) {
  const repo = createMemoryWorkspaceRepo();
  const service = createWorkspaceService({ repo, productId: PRODUCT_1914 });
  const handle = createApiHandler({ authenticate: async () => ({ productId: PRODUCT_1914, subjectId: SUBJECT_1914 }), service, productId: PRODUCT_1914 });
  const x = createTree({ ...baseFields, title: '엑스' }, CLOCK), y = createTree({ ...baseFields, title: '와이' }, CLOCK);
  await repo.commit({ productId: PRODUCT_1914, subjectId: SUBJECT_1914, doc: { version: 1, trees: [x, y], prefs }, expectedRevision: 0, clientKey: 'seed', requestHash: 'seed' });
  const stored = () => repo.load({ productId: PRODUCT_1914, subjectId: SUBJECT_1914 });
  // 기기 하나: 요청 기록과, 응답을 못 받게 하거나(서버는 처리함) 요청이 닿지 못하게 하는 손잡이를 둔다.
  function device(name, { draftStorage = null, cacheStorage = null, onState = () => {} } = {}) {
    const requests = [], hooks = { loseResponse: 0, loseRequest: 0, failSummary: 0, answer429: 0, answer500: 0 };
    let keys = 0;
    const fetchImpl = async (url, init = {}) => {
      const target = new URL(url, 'http://local');
      const method = init.method || 'GET';
      const summary = target.searchParams.get('view') === 'summary';
      if (method === 'GET' && target.pathname === '/api/workspace' && !target.search) target.search = '?features=bound-writes,delta-writes';
      if (summary && hooks.failSummary > 0) { hooks.failSummary -= 1; requests.push({ method: 'GET', summary, status: 0 }); throw new TypeError('연결 끊김'); }
      const body = typeof init.body === 'string' ? init.body : '';
      const sent = method === 'GET' ? null : JSON.parse(body);
      if (sent && hooks.loseRequest > 0) { hooks.loseRequest -= 1; requests.push({ method, key: sent.clientKey, expected: sent.expectedRevision, body, status: 0, reached: false }); throw new TypeError('연결 끊김'); }
      if (sent && hooks.answer429 > 0) {
        hooks.answer429 -= 1; requests.push({ method, key: sent.clientKey, expected: sent.expectedRevision, body, status: 429, reached: false });
        return new Response(JSON.stringify({ error: { code: 'rate_limited', message: '잠시 뒤 다시 시도해 주세요.', retryAfterSeconds: 2 } }), { status: 429, headers: { 'content-type': 'application/json' } });
      }
      if (sent && hooks.answer500 > 0) {
        hooks.answer500 -= 1; requests.push({ method, key: sent.clientKey, expected: sent.expectedRevision, body, status: 500, reached: false });
        return new Response(JSON.stringify({ error: { code: 'internal_error', message: '서버에서 처리하지 못했어요.' } }), { status: 500, headers: { 'content-type': 'application/json' } });
      }
      const result = await handle({ method, path: target.pathname, query: target.searchParams, headers: Object.fromEntries(Object.entries(init.headers || {}).map(([key, value]) => [key.toLowerCase(), value])), body });
      if (!sent) requests.push({ method, summary, status: result.status });
      else requests.push({ method, key: sent.clientKey, expected: sent.expectedRevision, body, status: result.status, reached: true });
      // 서버는 이미 처리했고, 답만 붙잡아 둔다(답을 기다리는 동안 화면에서 일어나는 일을 보려고).
      if (sent && hooks.heldAnswer) { const held = hooks.heldAnswer; hooks.heldAnswer = null; held.arrive(); await held.gate; }
      if (sent && hooks.loseResponse > 0) { hooks.loseResponse -= 1; requests.at(-1).answerLost = true; throw new TypeError('응답 끊김'); }
      return new Response(JSON.stringify(result.body), { status: result.status, headers: { 'content-type': 'application/json' } });
    };
    const session = createMemberSession({ api: createWorkspaceApi({ fetchImpl }), delay: () => new Promise(() => {}), schedule: () => 0, cancelSchedule: () => {},
      draftStorage, cacheStorage, themeStorage: null, onState, makeClientKey: () => name + '-' + (++keys) });
    const writes = () => requests.filter(item => item.method !== 'GET');
    // 다음 저장 요청의 답을 붙잡는다. arrived: 서버가 처리를 마친 때, release(): 붙잡은 답을 놓아 준다.
    const holdNextAnswer = () => {
      let release, arrive;
      const gate = new Promise(resolve => { release = resolve; });
      const arrived = new Promise(resolve => { arrive = resolve; });
      hooks.heldAnswer = { gate, arrive };
      return { arrived, release };
    };
    return { session, requests, hooks, writes, holdNextAnswer, save: () => session.act('retry') };
  }
  return { repo, x, y, stored, device };
}
// 트리마다 순간 제목을 차례로 — 화면과 서버가 같은 기록인지 견주는 모양.
const shape1914 = trees => trees.map(tree => tree.moments.map(moment => moment.title));
const add1914 = (device, tree, title) => device.session.apply('add', { ...baseFields, title }, { treeId: tree.id, momentId: tree.moments[0].id });

test('#1914 덮어쓰기: 두 기기가 충돌한 뒤 이 화면 것으로 덮어쓰면 서버·이 화면·다른 기기가 같아진다', async () => {
  const h = await account1914();
  const a = h.device('a'), b = h.device('b');
  await a.session.start(); await b.session.start();
  add1914(a, h.y, '다른 기기가 와이에 더함'); await a.save();
  add1914(b, h.x, '이 화면이 엑스에 더함'); await b.save();
  assert.equal(b.session.status().phase, 'conflict', '서로 다른 트리를 고쳐도 개정이 어긋나면 충돌이다');
  await b.session.act('force');
  assert.equal(b.session.status().phase, 'synced');
  const screen = shape1914(b.session.state().trees);
  assert.deepEqual(screen, [['엑스', '이 화면이 엑스에 더함'], ['와이']], '이 화면의 기록');
  assert.deepEqual(shape1914((await h.stored()).doc.trees), screen, '서버는 이 화면과 같다 — 다른 곳에서 바뀐 트리가 서버에만 남지 않는다');
  assert.equal(b.session.snapshot().revision, (await h.stored()).revision);
  // 다른 기기가 조용히 확인하면 같은 기록을 받는다.
  await a.session.act('check');
  assert.deepEqual(shape1914(a.session.state().trees), screen, '다른 기기도 같은 기록이 된다');
  // 그 뒤 이 화면에서 다른 트리를 고쳐도 서버와 계속 같다(경고 없이 사라지는 기록이 없다).
  add1914(b, h.y, '이 화면이 와이에 더함'); await b.save();
  assert.equal(b.session.status().phase, 'synced');
  assert.deepEqual(shape1914((await h.stored()).doc.trees), shape1914(b.session.state().trees));
  a.session.dispose(); b.session.dispose();
});

test('#1914 덮어쓰기: 두 기기가 같은 트리를 지웠어도 404를 되풀이하지 않고 저장된다', async () => {
  const h = await account1914();
  const a = h.device('a'), b = h.device('b');
  await a.session.start(); await b.session.start();
  a.session.apply('deleteTree', {}, { treeId: h.y.id }); await a.save();
  b.session.apply('deleteTree', {}, { treeId: h.y.id }); await b.save();
  assert.equal(b.session.status().phase, 'conflict');
  await b.session.act('force');
  assert.equal(b.session.status().phase, 'synced', '서버에 이미 없는 트리를 또 지우라고 보내지 않는다');
  assert.equal(b.writes().some(item => item.status === 404), false, '404 없음');
  add1914(b, h.x, '지운 뒤 더함'); await b.save();
  assert.equal(b.session.status().phase, 'synced', '그 뒤 저장도 된다');
  assert.deepEqual(shape1914((await h.stored()).doc.trees), [['엑스', '지운 뒤 더함']]);
  assert.deepEqual(shape1914(b.session.state().trees), [['엑스', '지운 뒤 더함']]);
  a.session.dispose(); b.session.dispose();
});

test('#1914 덮어쓰기: 서버 기록에 테마가 없어 기준을 세울 수 없으면 전체 저장으로 덮어쓴다', async () => {
  const h = await account1914({ prefs: {} });
  const b = h.device('b');
  await b.session.start();
  // 다른 곳(테마를 모르는 옛 화면)이 먼저 저장했다.
  const other = createTree({ ...baseFields, title: '다른 곳의 새 트리' }, CLOCK);
  await h.repo.commit({ productId: PRODUCT_1914, subjectId: SUBJECT_1914, doc: { version: 1, trees: [h.x, h.y, other], prefs: {} }, expectedRevision: 1, clientKey: 'other-device', requestHash: 'other-device' });
  add1914(b, h.x, '이 화면이 엑스에 더함'); await b.save();
  assert.equal(b.session.status().phase, 'conflict');
  await b.session.act('force');
  assert.equal(b.session.status().phase, 'synced');
  assert.equal(b.writes().at(-1).method, 'PUT', '기준이 없으면 전체 저장이다');
  assert.deepEqual(shape1914((await h.stored()).doc.trees), shape1914(b.session.state().trees));
  assert.deepEqual(shape1914(b.session.state().trees), [['엑스', '이 화면이 엑스에 더함'], ['와이']]);
  b.session.dispose();
});

test('#1914 덮어쓰기: 서버에서 읽을 수 없는 트리는 덮어쓴 뒤에도 빈 것으로 덮이거나 지워지지 않고 바이트 그대로 남는다(테마 있음·없음)', async () => {
  for (const prefs of [{ theme: 'garden' }, {}]) {
    // 테마가 없는 기록도 읽을 수 없는 트리가 섞이면 서버가 설정을 정리해 돌려주므로 차이 저장 길로 간다.
    // 전체 저장(PUT) 길에서 서버가 격리한 트리를 지키는 것은 위 #1871 전체 저장 시험이 본다.
    const label = prefs.theme ? '테마 있음' : '테마 없음';
    const h = await account1914({ prefs });
    const make = title => { const tree = createTree({ ...baseFields, title }, CLOCK); return addMoment(tree, { ...baseFields, title: title + ' 둘째', relation: '이어서' }, tree.moments[0].id, CLOCK); };
    // 뿌리가 둘인 트리 — 서버의 전체 읽기에서 격리되고(quarantined) 화면에는 오지 않는다.
    const raw = make('깨짐');
    const broken = { ...raw, moments: raw.moments.map((moment, index) => index === 1 ? { ...moment, parentId: null } : moment) };
    await h.repo.commit({ productId: PRODUCT_1914, subjectId: SUBJECT_1914, doc: { version: 1, trees: [h.x, broken, h.y], prefs }, expectedRevision: 1, clientKey: 'with-broken', requestHash: 'with-broken' });
    const brokenBytes = async () => JSON.stringify((await h.stored()).doc.trees.find(tree => tree.id === broken.id) ?? null);
    const before = await brokenBytes();
    const a = h.device('a'), b = h.device('b');
    await a.session.start(); await b.session.start();
    assert.equal(b.session.state().trees.some(tree => tree.id === broken.id), false, label + ': 화면에는 읽을 수 없는 트리가 없다');
    add1914(a, h.y, '다른 기기가 와이에 더함'); await a.save();
    add1914(b, h.x, '이 화면이 엑스에 더함'); await b.save();
    assert.equal(b.session.status().phase, 'conflict', label);
    await b.session.act('force');
    assert.equal(b.session.status().phase, 'synced', label);
    assert.equal(b.writes().at(-1).method, 'PATCH', label + ': 방금 읽은 서버 기록을 기준으로 차이만 보낸다');
    assert.equal(await brokenBytes(), before, label + ': 읽을 수 없는 트리는 빈 것으로 덮이거나 지워지지 않고 바이트 그대로다');
    assert.deepEqual(shape1914((await h.stored()).doc.trees.filter(tree => tree.id !== broken.id)), shape1914(b.session.state().trees), label + ': 나머지는 이 화면과 같다');
    a.session.dispose(); b.session.dispose();
  }
});

test('#1914 응답 끊김: 저장은 됐는데 응답만 못 받은 뒤 이어서 고쳐도 자기 저장과 충돌하지 않는다', async () => {
  const h = await account1914();
  const a = h.device('a');
  await a.session.start();
  a.hooks.loseResponse = 1;
  add1914(a, h.x, '첫 편집'); await a.save();
  assert.equal(a.session.status().phase, 'offline', '응답을 못 받았다');
  assert.equal((await h.stored()).revision, 2, '서버는 이미 저장했다');
  add1914(a, h.x, '둘째 편집'); await a.save();
  assert.equal(a.session.status().phase, 'synced', '기기 하나로 쓰는데 충돌 띠가 뜨지 않는다');
  const writes = a.writes();
  assert.deepEqual(writes.map(item => item.status), [200, 200, 200]);
  assert.equal(writes[1].key, writes[0].key, '답을 못 받은 요청을 같은 키로 먼저 되묻는다');
  assert.equal(writes[1].body, writes[0].body, '되묻는 본문은 처음 보낸 것과 같다');
  assert.notEqual(writes[2].key, writes[0].key, '이어서 고친 내용은 새 요청이다');
  assert.deepEqual(writes.map(item => item.expected), [1, 1, 2]);
  const saved = await h.stored();
  assert.equal(saved.revision, 3, '개정은 편집 두 번만큼만 오른다(되묻기는 새 개정을 만들지 않는다)');
  assert.deepEqual(shape1914(saved.doc.trees), [['엑스', '첫 편집', '둘째 편집'], ['와이']]);
  assert.deepEqual(shape1914(a.session.state().trees), shape1914(saved.doc.trees));
  a.session.dispose();
});

test('#1914 응답 끊김: 요청이 서버에 닿지 못했던 경우에도 앞 편집부터 차례로 저장된다', async () => {
  const h = await account1914();
  const a = h.device('a');
  await a.session.start();
  a.hooks.loseRequest = 1;
  add1914(a, h.x, '첫 편집'); await a.save();
  assert.equal(a.session.status().phase, 'offline');
  assert.equal((await h.stored()).revision, 1, '서버는 받지 못했다');
  add1914(a, h.x, '둘째 편집'); await a.save();
  assert.equal(a.session.status().phase, 'synced');
  const saved = await h.stored();
  assert.deepEqual(shape1914(saved.doc.trees), [['엑스', '첫 편집', '둘째 편집'], ['와이']]);
  assert.deepEqual(shape1914(a.session.state().trees), shape1914(saved.doc.trees));
  a.session.dispose();
});

test('#1914 응답 끊김: 답을 못 받은 뒤 고친 것을 되돌려도 서버와 어긋난 채 끝나지 않는다', async () => {
  const h = await account1914();
  const a = h.device('a');
  await a.session.start();
  a.hooks.loseResponse = 1;
  const made = add1914(a, h.x, '첫 편집'); await a.save();
  assert.equal(a.session.status().phase, 'offline');
  // 방금 더한 순간을 지워 마지막 확인본과 같은 모습으로 돌아간다 — 서버는 이미 첫 편집을 저장했다.
  a.session.apply('delete', {}, { treeId: h.x.id, momentId: made.momentId }); await a.save();
  assert.equal(a.session.status().phase, 'synced');
  const saved = await h.stored();
  assert.deepEqual(shape1914(saved.doc.trees), [['엑스'], ['와이']], '서버도 되돌린 모습이다');
  assert.deepEqual(shape1914(a.session.state().trees), shape1914(saved.doc.trees));
  assert.equal(a.session.snapshot().revision, saved.revision);
  a.session.dispose();
});

test('#1914 응답 끊김: 이어서 고친 뒤 탭이 숨거나 저장 대기(429)를 만나도 앞 요청을 같은 키로 먼저 되묻는다', async () => {
  const h = await account1914();
  const draftStorage = memStorage();
  const a = h.device('a', { draftStorage });
  await a.session.start();
  a.hooks.loseResponse = 1;
  add1914(a, h.x, '첫 편집'); await a.save();
  add1914(a, h.x, '둘째 편집');
  // 되묻기가 저장 대기(429)를 만난다 — 답을 못 받은 앞 요청을 버리지 않는다.
  a.hooks.answer429 = 1;
  await a.save();
  assert.equal(a.session.status().phase, 'throttled');
  assert.equal(a.writes().at(-1).key, a.writes()[0].key, '429를 받은 것도 앞 요청의 되묻기다');
  // 탭이 숨는다 — 지금 화면의 내용은 기기에 남기고, 보내는 것은 여전히 앞 요청부터다.
  a.session.flushOnHide();
  assert.equal(draftStorage.length, 1, '지금 화면의 내용을 기기에 남긴다');
  await a.save();
  assert.equal(a.session.status().phase, 'synced');
  const ok = a.writes().filter(item => item.status === 200);
  assert.equal(ok[1].key, ok[0].key, '성공한 되묻기는 처음과 같은 키다');
  const saved = await h.stored();
  assert.equal(saved.revision, 3);
  assert.deepEqual(shape1914(saved.doc.trees), [['엑스', '첫 편집', '둘째 편집'], ['와이']]);
  assert.equal(draftStorage.length, 0, '다 저장되면 기기에 남긴 것을 치운다');
  a.session.dispose();
});

test('#1914 응답 끊김: 답을 기다리는 중에 고치고 탭이 숨었어도, 그 답이 끝내 오지 않으면 같은 키로 되묻는다', async () => {
  const h = await account1914();
  const draftStorage = memStorage();
  const a = h.device('a', { draftStorage });
  await a.session.start();
  a.hooks.loseResponse = 1;
  const held = a.holdNextAnswer();
  add1914(a, h.x, '첫 편집');
  const saving = a.save();
  await held.arrived;
  assert.equal((await h.stored()).revision, 2, '서버는 저장했고 답은 아직 오는 중이다');
  // 답을 기다리는 동안 더 고치고, 탭이 숨는다 — 지금 화면의 내용은 기기에 남긴다.
  add1914(a, h.x, '둘째 편집');
  assert.equal(a.session.flushOnHide(), false, '요청이 나가 있는 동안에는 겹쳐 보내지 않는다');
  assert.equal(draftStorage.length, 1);
  held.release();
  await saving;
  assert.equal(a.writes()[0].answerLost, true, '그 답은 끝내 오지 않았다');
  // #2028: 답을 기다리는 동안 고친 내용이 있으면 그 요청이 끝난 뒤 한 번 더 보낸다 — 답을 못 받은 요청이라 같은 키로 먼저 되묻고, 이어서 고친 내용을 보낸다.
  assert.equal(a.session.status().phase, 'synced', '다시 시도를 누르지 않아도 되묻고 이어 보낸다');
  await a.save();
  assert.equal(a.session.status().phase, 'synced', '자기 저장과 충돌하지 않는다');
  const writes = a.writes();
  assert.deepEqual(writes.map(item => item.status), [200, 200, 200]);
  assert.equal(writes[1].key, writes[0].key, '답을 못 받은 요청을 같은 키로 되묻는다');
  assert.equal(writes[1].body, writes[0].body);
  const saved = await h.stored();
  assert.equal(saved.revision, 3);
  assert.deepEqual(shape1914(saved.doc.trees), [['엑스', '첫 편집', '둘째 편집'], ['와이']]);
  assert.equal(draftStorage.length, 0);
  a.session.dispose();
});

test('#1914 응답 끊김: 되묻기까지 서버 오류면 더 붙잡지 않고, 고친 내용을 새 요청으로 보낸다', async () => {
  const h = await account1914();
  const a = h.device('a');
  await a.session.start();
  // 이 본문은 서버에서 매번 실패한다고 치자(처음 보낼 때도, 되물을 때도 500).
  a.hooks.answer500 = 2;
  add1914(a, h.x, '서버가 못 받는 편집'); await a.save();
  assert.equal(a.session.status().phase, 'rejected');
  add1914(a, h.x, '고친 편집'); await a.save();
  assert.equal(a.writes()[1].status, 500, '되묻기도 실패했다');
  assert.equal(a.writes()[1].key, a.writes()[0].key, '한 번은 같은 키로 되묻는다');
  // #2028: 되묻느라 싣지 못한 고친 내용은 그 되묻기가 끝난 뒤 한 번 더 보낸다(다시 시도를 기다리지 않는다).
  assert.equal(a.session.status().phase, 'synced', '되묻기가 실패하면 고친 내용을 새 요청으로 곧바로 한 번 보낸다');
  await a.save();
  assert.equal(a.session.status().phase, 'synced', '그 뒤에는 지금 화면의 내용을 보낸다');
  assert.notEqual(a.writes()[2].key, a.writes()[0].key);
  assert.equal(a.writes().length, 3, '같은 본문을 다시 보내지 않는다');
  const saved = await h.stored();
  assert.deepEqual(shape1914(saved.doc.trees), [['엑스', '서버가 못 받는 편집', '고친 편집'], ['와이']]);
  assert.deepEqual(shape1914(a.session.state().trees), shape1914(saved.doc.trees));
  a.session.dispose();
});

test('#1914 응답 끊김: 저장 대기(429) 중 확인본과 똑같은 모습으로 되돌려도 답을 못 받은 요청을 잊지 않는다', async () => {
  const h = await account1914();
  const a = h.device('a');
  await a.session.start();
  const original = a.session.state().prefs.titleDisplay;
  a.hooks.loseResponse = 1;
  a.session.apply('setPrefs', { titleDisplay: 'video' }); await a.save();
  assert.equal(a.session.status().phase, 'offline');
  assert.equal((await h.stored()).doc.prefs.titleDisplay, 'video', '서버는 첫 변경을 이미 저장했다');
  a.session.apply('setPrefs', { titleDisplay: 'mine' });
  a.hooks.answer429 = 1;
  await a.save();
  assert.equal(a.session.status().phase, 'throttled');
  // 대기 중에 설정을 처음 값으로 되돌린다 — 화면은 마지막 확인본과 글자까지 같아진다. 서버는 그렇지 않다.
  a.session.apply('setPrefs', { titleDisplay: original });
  await a.save();
  assert.equal(a.session.status().phase, 'synced');
  const saved = await h.stored();
  assert.equal(a.session.state().prefs.titleDisplay, original, '화면은 되돌린 값 그대로다');
  assert.equal(saved.doc.prefs.titleDisplay, original, '서버도 되돌린 값이다 — 답을 못 받은 변경이 서버에만 남지 않는다');
  assert.equal(a.session.snapshot().revision, saved.revision);
  a.session.dispose();
});

test('#1914 충돌 중 숨김: 고친 내용을 기기에 남기고, 다시 열면 충돌 띠와 함께 되살린다(묻지 않고 덮어쓰지 않는다)', async () => {
  const h = await account1914();
  const draftStorage = memStorage();
  const a = h.device('a'), b = h.device('b', { draftStorage });
  await a.session.start(); await b.session.start();
  add1914(a, h.y, '다른 기기가 와이에 더함'); await a.save();
  add1914(b, h.x, '이 화면이 엑스에 더함'); await b.save();
  assert.equal(b.session.status().phase, 'conflict');
  assert.match(b.session.status().detail, /이 화면에서 고친 1개는 따로 보관해 둘게요\./);
  const sentBefore = b.writes().length;
  assert.equal(b.session.flushOnHide(), false, '충돌 중에는 보내지 않는다');
  assert.equal(b.writes().length, sentBefore);
  assert.equal(draftStorage.length, 1, '고친 내용은 기기에 남긴다');
  b.session.dispose();
  // 같은 탭을 새로 고친다.
  const serverBefore = shape1914((await h.stored()).doc.trees);
  const b2 = h.device('b2', { draftStorage });
  await b2.session.start();
  assert.equal(b2.session.status().phase, 'conflict', '다시 열어도 충돌 띠다');
  assert.ok(b2.session.status().actions.some(item => item.name === 'pull') && b2.session.status().actions.some(item => item.name === 'force'));
  assert.deepEqual(shape1914(b2.session.state().trees), [['엑스', '이 화면이 엑스에 더함'], ['와이']], '고친 내용이 남아 있다');
  assert.equal(b2.writes().length, 0, '묻지 않고 보내지 않는다');
  // 되살린 충돌 상태에서 또 숨었다 열려도 마찬가지다 — 보관본의 개정을 서버 개정으로 바꿔 적으면 여기서 조용히 덮어쓴다.
  assert.equal(b2.session.flushOnHide(), false);
  b2.session.dispose();
  const b3 = h.device('b3', { draftStorage });
  await b3.session.start();
  assert.equal(b3.session.status().phase, 'conflict');
  assert.equal(b3.writes().length, 0);
  assert.deepEqual(shape1914((await h.stored()).doc.trees), serverBefore, '사용자가 고르기 전에는 서버가 그대로다');
  // 사용자가 덮어쓰기를 고르면 그때 서버가 이 화면과 같아지고, 기기에 남긴 것은 치운다.
  await b3.session.act('force');
  assert.equal(b3.session.status().phase, 'synced');
  assert.deepEqual(shape1914((await h.stored()).doc.trees), [['엑스', '이 화면이 엑스에 더함'], ['와이']]);
  assert.equal(draftStorage.length, 0);
  a.session.dispose(); b3.session.dispose();
});

test('#1914 저장본: 저장이 성공하면 기기 저장본도 갱신해, 다시 열 때 옛 기록을 먼저 그리지 않는다', async () => {
  const h = await account1914();
  const cacheStorage = memStorage();
  const cachedShape = () => shape1914(readCachedWorkspace(cacheStorage, SUBJECT_1914).state.trees);
  const a = h.device('a', { cacheStorage });
  await a.session.start();
  assert.deepEqual(cachedShape(), [['엑스'], ['와이']]);
  // 서버가 받지 못한 기록은 저장본에 적지 않는다.
  a.hooks.loseRequest = 1;
  add1914(a, h.x, '방금 더한 순간'); await a.save();
  assert.equal(a.session.status().phase, 'offline');
  assert.deepEqual(cachedShape(), [['엑스'], ['와이']], '저장본은 서버가 받은 기록까지만 담는다');
  await a.save();
  assert.equal(a.session.status().phase, 'synced');
  assert.deepEqual(cachedShape(), [['엑스', '방금 더한 순간'], ['와이']], '저장이 성공하면 저장본도 새 기록이다');
  a.session.dispose();
  // 새로 고침: 서버 응답 전에 먼저 그려지는 것이 방금 저장한 기록이다.
  const paints = [];
  const again = h.device('again', { cacheStorage, onState: state => paints.push(shape1914(state.trees)) });
  await again.session.start();
  assert.deepEqual(paints[0], [['엑스', '방금 더한 순간'], ['와이']], '첫 그림에 옛 기록이 보이지 않는다');
  assert.deepEqual(paints.at(-1), [['엑스', '방금 더한 순간'], ['와이']]);
  again.session.dispose();
});

test('#1914 조용한 확인: 요약 확인이 한 번 실패해도 다음부터 다시 요약으로 묻는다', async () => {
  const h = await account1914();
  const a = h.device('a');
  await a.session.start();
  const reads = () => a.requests.filter(item => item.method === 'GET').map(item => item.summary ? '요약' : '전체');
  a.requests.length = 0;
  await a.session.act('check');
  assert.deepEqual(reads(), ['요약']);
  a.hooks.failSummary = 1; a.requests.length = 0;
  await a.session.act('check');
  assert.deepEqual(reads(), ['요약', '전체'], '이번 한 번은 전체를 읽어 확인한다');
  a.requests.length = 0;
  await a.session.act('check'); await a.session.act('check');
  assert.deepEqual(reads(), ['요약', '요약'], '연결이 잠깐 끊긴 것으로 요약 확인을 접지 않는다');
  a.session.dispose();
});
