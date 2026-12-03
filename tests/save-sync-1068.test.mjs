import test from 'node:test';
import assert from 'node:assert/strict';
// #1068 B-12: 저장 응답이 공유 동기화·무대 색인을 기다리지 않게 한다 — 1단계(바뀐 트리만 갱신).
// 동기화는 바뀐 트리에만 갱신 질의를 내야 한다: 질의 수가 바뀐 트리 수에 비례한다(질의 수 단정).
// '숨겨야 하는' 변경(트리를 빼는 저장)은 저장 응답 시점에 이미 반영돼야 한다 — 응답 뒤의
// 다음 공개 조회에서 바로 막힌다. 회수·소개 정리·무대 색인 재조정은 좁히지 않고 응답 전에 끝낸다.
import { createTree, addMoment } from '../src/domain.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryShareRepo } from '../server/testing/memory-share-repo.js';
import { createMemoryShareShowPendingRepo } from '../server/testing/memory-share-show-pending-repo.js';
import { createShareService } from '../server/share-service.js';
import { ApiError } from '../server/errors.js';

const PRODUCT = 'lovetree-test', CLOCK = '2026-11-01T00:00:00.000Z';
const principal = subjectId => ({ productId: PRODUCT, subjectId });

function treeWithMoments(count) {
  let tree = createTree({ subject: '윤슬', title: '첫 장면', note: '기록', emotion: '설렘', date: '2026-11-01', url: '' }, CLOCK);
  for (let i = 1; i < count; i += 1) {
    tree = addMoment(tree, { subject: '윤슬', title: `순간 ${i + 1}`, note: '기록', emotion: '위로', date: '2026-11-02', url: '' }, tree.moments[0].id, CLOCK);
  }
  return tree;
}

// 실제 메모리 저장소를 그대로 쓰고 갱신 질의만 센다 — 질의 수 단정은 이 카운터로 한다.
const QUERY_NAMES = ['create', 'load', 'allForProduct', 'list', 'setDiscoverable', 'revoke', 'updateMomentCount', 'revokeSharesNotIn'];
function countingShareRepo() {
  const inner = createMemoryShareRepo();
  const queries = {};
  const repo = {};
  for (const name of QUERY_NAMES) {
    repo[name] = async input => {
      queries[name] = (queries[name] ?? 0) + 1;
      return inner[name](input);
    };
  }
  const forgetQueries = () => { for (const name of QUERY_NAMES) queries[name] = 0; };
  return { repo, queries, forgetQueries };
}

async function setup() {
  const workspaceRepo = createMemoryWorkspaceRepo();
  const { repo: shareRepo, queries, forgetQueries } = countingShareRepo();
  const pendingShowSync = createMemoryShareShowPendingRepo();
  let n = 0;
  const shareService = createShareService({
    shareRepo, workspaceRepo, pendingShowSync, productId: PRODUCT,
    makeId: () => String(++n).padStart(24, 'a')
  });
  const workspace = createWorkspaceService({
    repo: workspaceRepo, productId: PRODUCT,
    onCommit: ({ subjectId, changedTreeIds }) => shareService.afterSave(subjectId, changedTreeIds),
    onAccess: ({ subjectId }) => shareService.retryPendingVisibleSync(subjectId).catch(() => {})
  });
  return { workspace, workspaceRepo, shareRepo, queries, forgetQueries, shareService, pendingShowSync, waitForShowSync: () => shareService.waitForShowSync() };
}

test('트리 50개 문서의 첫 저장은 트리 수만큼 질의하고, 1개만 바꿔 다시 저장하면 갱신 질의가 1개 트리 분량이다(#1068 판정)', async () => {
  const h = await setup();
  const trees = Array.from({ length: 50 }, () => treeWithMoments(3));
  await h.workspace.write(principal('alice'), { state: { version: 1, trees }, expectedRevision: 0, clientKey: 'seed-50' });
  await h.waitForShowSync();
  // 2026-11-30(#1813): 저장만으로는 공유 행이 생기지 않는다 — 첫 저장은 수 갱신 질의가 없다.
  assert.equal(h.queries.updateMomentCount ?? 0, 0, '첫 저장: 공유 행이 없으니 수 갱신 질의 0회');
  assert.equal(h.queries.create ?? 0, 0, '첫 저장: 자동 공유 행을 만들지 않는다');
  // 주인이 50개 트리를 모두 공유한 상태에서 시작한다(수 갱신 대상).
  for (const [i, tree] of trees.entries()) await h.shareRepo.create({ productId: PRODUCT, subjectId: 'alice', shareId: 'own' + String(i).padStart(21, '0'), treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', momentCount: 3 });
  await h.waitForShowSync();
  h.forgetQueries();
  // 1개 트리만 바꿔 다시 저장 — 갱신 질의는 바뀐 트리 1개 분량이다.
  const edited = addMoment(trees[7], { subject: '윤슬', title: '새 순간', note: '기록', emotion: '위로', date: '2026-11-03', url: '' }, trees[7].moments[0].id, CLOCK);
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: trees.map((tree, index) => index === 7 ? edited : tree) }, expectedRevision: 1, clientKey: 'edit-one' });
  await h.waitForShowSync();
  assert.deepEqual(h.queries, { create: 0, load: 0, allForProduct: 0, list: 1, setDiscoverable: 0, revoke: 0, updateMomentCount: 1, revokeSharesNotIn: 1 },
    '갱신 질의는 바뀐 트리 1개 분량(수 갱신 1), 전체 대조는 상수(목록 1·회수 1)');
  // 바뀐 트리의 순간 수만 갱신된다 — 나머지 49개 트리의 행 값은 이미 맞게 남아 있다.
  const rows = await h.shareRepo.list({ productId: PRODUCT, subjectId: 'alice' });
  assert.equal(rows.find(row => row.treeId === edited.id).momentCount, 4, '바뀐 트리의 순간 수가 갱신된다');
  assert.equal(rows.filter(row => row.status === 'active').length, 50, '나머지 트리의 자동 공개 행은 그대로다');
});

test('트리를 빼고 저장하면 응답 시점에 이미 공개가 막힌다 — 숨김은 저장 응답 전에 끝난다(#1068 판정)', async () => {
  const h = await setup();
  const trees = Array.from({ length: 50 }, () => treeWithMoments(3));
  await h.workspace.write(principal('alice'), { state: { version: 1, trees }, expectedRevision: 0, clientKey: 'seed-50' });
  await h.waitForShowSync();
  for (const [i, tree] of trees.entries()) await h.shareRepo.create({ productId: PRODUCT, subjectId: 'alice', shareId: 'own' + String(i).padStart(21, '0'), treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', momentCount: 3 });
  const gone = (await h.shareRepo.list({ productId: PRODUCT, subjectId: 'alice' })).find(row => row.treeId === trees[3].id);
  assert.equal(gone.status, 'active');

  // 트리 1개를 빼고 저장 — 응답이 돌아온 시점에 이미 회수돼 있어야 한다.
  h.forgetQueries();
  await h.workspace.write(principal('alice'), { state: { version: 1, trees: trees.filter((tree, index) => index !== 3) }, expectedRevision: 1, clientKey: 'remove-one' });
  const after = await h.shareRepo.load({ productId: PRODUCT, shareId: gone.shareId });
  assert.equal(after.status, 'revoked', '응답 시점에 공유 행이 이미 회수돼 있다(숨김은 응답 전에 끝난다)');
  // 응답 뒤의 다음 공개 조회에서 바로 막힌다.
  await assert.rejects(
    () => h.shareService.read(gone.shareId),
    error => error instanceof ApiError && error.status === 410
  );
  await h.waitForShowSync();
  assert.deepEqual(h.queries, { create: 0, load: 2, allForProduct: 0, list: 1, setDiscoverable: 0, revoke: 0, updateMomentCount: 0, revokeSharesNotIn: 1 },
    '빠진 트리는 갱신 대상이 아니고 남은 49개 트리는 질의 없이, 회수 대조 1회로 내려간다(load 2회는 응답 시점 회수 단정과 공개 조회)');
});

// #1871: PATCH(부분 검증)도 같은 공유 동기화를 거친다 — 공유된 트리를 PATCH로 고치거나 빼는 경우.
test('#1871 공유된 트리를 PATCH로 고치면 바뀐 트리 1개 분량만 갱신하고 공유는 유지된다', async () => {
  const h = await setup();
  const trees = Array.from({ length: 50 }, () => treeWithMoments(3));
  await h.workspace.write(principal('alice'), { state: { version: 1, trees }, expectedRevision: 0, clientKey: 'seed-50' });
  await h.waitForShowSync();
  for (const [i, tree] of trees.entries()) await h.shareRepo.create({ productId: PRODUCT, subjectId: 'alice', shareId: 'own' + String(i).padStart(21, '0'), treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', origin: 'owner', momentCount: tree.moments.length, now: Date.now() });
  await h.waitForShowSync();
  h.forgetQueries();
  const edited = addMoment(trees[7], { subject: '윤슬', title: '새 순간', note: '기록', emotion: '위로', date: '2026-11-03', url: '' }, trees[7].moments[0].id, CLOCK);
  const saved = await h.workspace.patch(principal('alice'), { trees: { upsert: [edited] }, expectedRevision: 1, clientKey: 'patch-one' });
  assert.equal(saved.revision, 2);
  await h.waitForShowSync();
  assert.deepEqual(h.queries, { create: 0, load: 0, allForProduct: 0, list: 1, setDiscoverable: 0, revoke: 0, updateMomentCount: 1, revokeSharesNotIn: 1 },
    'PATCH도 갱신 질의는 바뀐 트리 1개 분량이고 전체 대조는 상수다');
  const rows = await h.shareRepo.list({ productId: PRODUCT, subjectId: 'alice' });
  const sharedRow = rows.find(row => row.treeId === edited.id);
  assert.equal(sharedRow.momentCount, 4, '공유된 트리의 순간 수가 갱신된다');
  assert.equal(rows.filter(row => row.status === 'active').length, 50, '공유는 하나도 회수되지 않는다');
  assert.equal((await h.shareService.read(sharedRow.shareId)).tree.moments.length, 4, '공개 읽기에는 고친 내용이 보인다');
});

test('#1871 공유된 트리를 PATCH로 지우면 응답 시점에 이미 회수되고, 문서에 남은 읽을 수 없는 트리의 공유는 건드리지 않는다', async () => {
  const h = await setup();
  const trees = Array.from({ length: 5 }, () => treeWithMoments(3));
  await h.workspace.write(principal('alice'), { state: { version: 1, trees }, expectedRevision: 0, clientKey: 'seed-5' });
  await h.waitForShowSync();
  // 옛 규칙으로 쓰인 문서처럼 읽을 수 없는 트리(시작 순간이 둘)를 저장소에 직접 섞는다.
  const deviant = treeWithMoments(2);
  deviant.moments = deviant.moments.map((moment, index) => index === 1 ? { ...moment, parentId: null } : moment);
  const current = await h.workspaceRepo.load({ productId: PRODUCT, subjectId: 'alice' });
  const mixed = await h.workspaceRepo.commit({ productId: PRODUCT, subjectId: 'alice', doc: { ...current.doc, trees: [...current.doc.trees, deviant] }, expectedRevision: current.revision, clientKey: 'seed-deviant', requestHash: 'seed' });
  assert.equal(mixed.status, 'saved');
  for (const [index, tree] of [...trees, deviant].entries()) await h.shareRepo.create({ productId: PRODUCT, subjectId: 'alice', shareId: 'own' + String(index).padStart(21, '0'), treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', origin: 'owner', momentCount: tree.moments.length, now: Date.now() });
  const rows = await h.shareRepo.list({ productId: PRODUCT, subjectId: 'alice' });
  const gone = rows.find(row => row.treeId === trees[3].id), kept = rows.find(row => row.treeId === deviant.id);
  h.forgetQueries();
  await h.workspace.patch(principal('alice'), { trees: { remove: [trees[3].id] }, expectedRevision: mixed.revision, clientKey: 'patch-remove' });
  assert.equal((await h.shareRepo.load({ productId: PRODUCT, shareId: gone.shareId })).status, 'revoked', '응답 시점에 공유 행이 이미 회수돼 있다');
  assert.equal((await h.shareRepo.load({ productId: PRODUCT, shareId: kept.shareId })).status, 'active', '문서에 남아 있는 트리의 공유는 회수하지 않는다');
  await assert.rejects(() => h.shareService.read(gone.shareId), error => error instanceof ApiError && error.status === 410);
  await h.waitForShowSync();
  assert.equal(h.queries.revokeSharesNotIn, 1, '회수 대조는 한 번이다');
});

// #1924 60번: 저장 뒤 숨김 정리(공유 행 회수·소개 행 정리)는 한 트랜잭션 연결에서 질의를 하나씩 보낸다.
// 앞 질의가 끝나기 전에 같은 연결에 다음 질의를 던지면(동시 질의) 앞이 실패해도 뒤가 이미 나가 있고, pg 9에서 없어질 사용법이다.
test('#1924 60번 저장 뒤 숨김 정리는 한 연결에 질의를 동시에 던지지 않는다', async () => {
  const { createShareRepo } = await import('../server/db/shares-postgres.js');
  const doc = { version: 1, trees: [treeWithMoments(3)] };
  const seen = { inFlight: 0, maxInFlight: 0, sql: [] };
  const query = sql => {
    seen.sql.push(String(sql).trim().split(/\s+/).slice(0, 3).join(' '));
    seen.inFlight += 1; seen.maxInFlight = Math.max(seen.maxInFlight, seen.inFlight);
    return new Promise(resolve => setTimeout(() => {
      seen.inFlight -= 1;
      resolve(/FROM lovetree_workspaces/.test(sql) ? { rows: [{ doc }], rowCount: 1 } : { rows: [], rowCount: 0 });
    }, 2));
  };
  const client = { query, release() {} };
  const shareService = createShareService({ shareRepo: createShareRepo({ connect: async () => client, query }), workspaceRepo: { load: async () => ({ doc, revision: 1 }) }, productId: PRODUCT });
  await shareService.afterSave('alice');
  await shareService.waitForShowSync();
  assert.ok(seen.sql.some(sql => sql.startsWith('UPDATE lovetree_shares')), '공유 행 회수 질의가 나간다');
  assert.ok(seen.sql.some(sql => sql.startsWith('DELETE FROM lovetree_tree_discover')), '소개 행 정리 질의가 나간다');
  assert.equal(seen.maxInFlight, 1, '한 연결에서 동시에 진행 중인 질의는 하나뿐이다');
});
