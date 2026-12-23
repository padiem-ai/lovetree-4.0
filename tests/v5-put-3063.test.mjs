// #3063: 더 담은 때(moment.put)는 tree-extras 의 jsonb 안에만 있고, 다른 사람이 열면 빠진다.
// PostgreSQL 저장소 확인은 tests/moment-extras-move-3113-postgres.test.mjs 가 맡는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryV5TreeExtrasRepo } from '../server/testing/memory-v5-tree-extras-repo.js';
import { createMemoryShareRepo } from '../server/testing/memory-share-repo.js';
import { createMemoryTreeVisibilityRepo } from '../server/testing/memory-tree-visibility-repo.js';
import { createV5TreeExtrasService } from '../server/v5-tree-extras-service.js';
import { buildBackupFile, remapV5Bundle } from '../public/v41/backup-file.mjs';

const PRODUCT = 'lovetree';
const CLOCK = '2026-12-22T00:00:00.000Z';
const LAST_YEAR = '2025-06-01T00:00:00.000Z';
const TODAY = '2026-12-23T06:00:00.000Z';
const OLDEST = 1500000000000;
const TREE = 'treePut3063';
const TREE2 = 'treePut3064';
const MOMENT = 'momentPut01';
const NEXT = 'momentPut02';
const FAR = 'momentPut04';
const NOW = Date.parse(CLOCK);
const SHARE = 'sharePut3063aaaaaaaa';

function moment(id, createdAt = CLOCK, parentId = null) {
  const row = { id, parentId, links: [], title: id, note: '한마디', emotion: '설렘', date: '2026-12-22', relation: parentId ? '이어' : '', url: '' };
  if (createdAt !== undefined) row.createdAt = createdAt;
  return row;
}
function state(rows) {
  return {
    version: 1,
    trees: [{
      id: TREE, subject: '가', title: '담은 때', openView: 'tree', coverMomentId: '',
      createdAt: CLOCK, updatedAt: CLOCK,
      moments: rows || [moment(MOMENT), moment(NEXT, CLOCK, MOMENT)]
    }],
    prefs: {}
  };
}

async function boot(now = () => NOW, rows = null) {
  const repo = createMemoryWorkspaceRepo();
  const extrasRepo = createMemoryV5TreeExtrasRepo();
  const workspace = createWorkspaceService({ repo, productId: PRODUCT });
  const who = { productId: PRODUCT, subjectId: 'owner-put' };
  await workspace.write(who, { state: state(rows), expectedRevision: 0, clientKey: 'put-boot' });
  const shareRepo = createMemoryShareRepo();
  const visibilityRepo = createMemoryTreeVisibilityRepo();
  const service = createV5TreeExtrasService({
    repo: extrasRepo, workspaceRepo: repo, shareRepo, visibilityRepo, communityRepo: { isBlocked: async () => false }, productId: PRODUCT, now
  });
  return { service, who, extrasRepo, shareRepo, visibilityRepo };
}

function writeMoments(service, subjectId, moments, extra = {}) {
  return service.write({ subjectId, body: { treeId: TREE, extras: { ...extra, moments } } });
}

test('요청에 put 이 없으면 처음 만들 때 createdAt 을 쓰고, 저장된 값과 보낸 값은 그대로다', async () => {
  let clock = NOW;
  const { service, who, extrasRepo } = await boot(() => clock);
  const first = await writeMoments(service, who.subjectId, { [MOMENT]: { shape: '하트' } });
  assert.equal(first.moments[MOMENT].put, Date.parse(CLOCK));
  clock = NOW + 5000;
  const kept = await writeMoments(service, who.subjectId, { [MOMENT]: { memo: '메모' } });
  assert.equal(kept.moments[MOMENT].put, Date.parse(CLOCK));
  assert.notEqual(kept.moments[MOMENT].put, clock);
  assert.equal(kept.moments[MOMENT].memo, '메모');
  assert.equal(kept.moments[MOMENT].shape, '하트');
  const sent = NOW - 86400000;
  const client = await writeMoments(service, who.subjectId, { [MOMENT]: { put: sent } });
  assert.equal(client.moments[MOMENT].put, sent);
  const edge = await writeMoments(service, who.subjectId, { [MOMENT]: { put: clock + 120000 } });
  assert.equal(edge.moments[MOMENT].put, clock + 120000);
  await extrasRepo.save({
    productId: PRODUCT, subjectId: who.subjectId, treeId: TREE,
    extras: { extra: { moments: { [MOMENT]: { shape: '별' } } } }
  });
  const legacy = await writeMoments(service, who.subjectId, {
    [MOMENT]: { memo: '옛 메모' },
    [NEXT]: { shape: '물방울' }
  });
  assert.equal('put' in legacy.moments[MOMENT], false);
  assert.equal(legacy.moments[MOMENT].memo, '옛 메모');
  assert.equal(legacy.moments[NEXT].put, Date.parse(CLOCK));
  assert.notEqual(legacy.moments[NEXT].put, clock);
});

test('미래, 너무 옛날, 빈 값, 글, 소수는 거절하고 이미 있는 값은 남긴다', async () => {
  const { service, who } = await boot();
  await writeMoments(service, who.subjectId, { [MOMENT]: { shape: '하트' } });
  const bad = [
    NOW + 120001,
    1500000000000,
    4102444800001,
    null,
    '1766361600000',
    1766361600000.5,
    true
  ];
  for (const put of bad) {
    await assert.rejects(
      () => writeMoments(service, who.subjectId, { [MOMENT]: { put } }),
      (error) => error.status === 400 && error.code === 'invalid_extras',
      String(put)
    );
  }
  const own = await service.readOwn({ subjectId: who.subjectId, treeId: TREE });
  assert.equal(own.moments[MOMENT].put, NOW);
  assert.equal(own.moments[MOMENT].shape, '하트');
});

test('다른 사람이 열면 메모를 열어도 더 담은 때는 없고, 주인 묶음에는 남는다', async () => {
  const { service, who, shareRepo, visibilityRepo } = await boot();
  await writeMoments(service, who.subjectId, {
    [MOMENT]: { memo: '비밀', shape: '하트', put: NOW - 1000 }
  }, { memoOpen: true, looks: { board: { words: ['보드'], ties: [{ why: '까닭' }] } } });
  await shareRepo.create({
    productId: PRODUCT, shareId: SHARE, subjectId: who.subjectId, treeId: TREE,
    entryMomentId: MOMENT, view: 'book', momentCount: 2
  });
  await visibilityRepo.set({ productId: PRODUCT, subjectId: who.subjectId, treeId: TREE, visibility: 'public' });
  const ownerShare = await service.readPublic({ shareId: SHARE, viewerSubjectId: who.subjectId });
  assert.equal(ownerShare.owner, true);
  assert.equal(ownerShare.extras.moments[MOMENT].put, NOW - 1000);
  assert.equal(ownerShare.extras.moments[MOMENT].memo, '비밀');
  const other = await service.readPublic({ shareId: SHARE, viewerSubjectId: 'other-put' });
  assert.equal(other.owner, false);
  assert.equal(other.extras.moments[MOMENT].memo, '비밀');
  assert.equal('put' in other.extras.moments[MOMENT], false);
  assert.equal(JSON.stringify(other).includes('owner-put'), false);
  const closed = await writeMoments(service, who.subjectId, {}, { memoOpen: false });
  assert.equal(closed.moments[MOMENT].put, NOW - 1000);
  const hidden = await service.readPublic({ shareId: SHARE, viewerSubjectId: 'other-put' });
  assert.equal('memo' in hidden.extras.moments[MOMENT], false);
  assert.equal('put' in hidden.extras.moments[MOMENT], false);
  const file = buildBackupFile(state(), { [TREE]: closed });
  assert.equal(file.v5[TREE].moments[MOMENT].put, NOW - 1000);
  const remapped = remapV5Bundle(file.v5, [{ from: TREE, to: TREE2, moments: { [MOMENT]: NEXT } }]);
  assert.equal(remapped[TREE2].moments[NEXT].put, NOW - 1000);
});

test('가져오기가 보낸 더 담은 때를 지키고, 빠지면 작업 기록의 createdAt 을 쓴다', async () => {
  const last = Date.parse(LAST_YEAR);
  const today = Date.parse(TODAY);
  const { service, who } = await boot(() => today, [
    moment(MOMENT, LAST_YEAR),
    moment(NEXT, LAST_YEAR, MOMENT),
    moment(FAR, new Date(today + 120001).toISOString(), MOMENT)
  ]);
  const sent = last - 86400000;
  const imported = await service.import({
    subjectId: who.subjectId,
    body: { trees: { [TREE]: { moments: {
      [MOMENT]: { shape: '별', put: sent },
      [NEXT]: { shape: '하트' },
      [FAR]: { shape: '귀여움' }
    } } } }
  });
  assert.deepEqual(imported.imported, [TREE]);
  assert.deepEqual(imported.invalid, []);
  const own = await service.readOwn({ subjectId: who.subjectId, treeId: TREE });
  assert.equal(own.moments[MOMENT].put, sent);
  assert.equal(own.moments[NEXT].put, last);
  assert.notEqual(own.moments[NEXT].put, today);
  assert.equal('put' in own.moments[FAR], false);
  assert.notEqual(own.moments[FAR].put, today);
});

test('작년에 담은 순간의 모양을 오늘 고쳐도 오늘이 아니고, 오늘 더한 순간은 오늘이다', async () => {
  const last = Date.parse(LAST_YEAR);
  const today = Date.parse(TODAY);
  const { service, who } = await boot(() => today, [
    moment(MOMENT, LAST_YEAR),
    moment(NEXT, TODAY, MOMENT)
  ]);
  const saved = await writeMoments(service, who.subjectId, {
    [MOMENT]: { shape: '하트' },
    [NEXT]: { shape: '별' }
  });
  assert.equal(saved.moments[MOMENT].put, last);
  assert.notEqual(saved.moments[MOMENT].put, today);
  assert.equal(saved.moments[NEXT].put, today);
  const again = await writeMoments(service, who.subjectId, { [MOMENT]: { memo: '오늘 메모' } });
  assert.equal(again.moments[MOMENT].put, last);
  assert.equal(again.moments[NEXT].put, today);
});

test('createdAt 이 없거나 허용 범위 밖이면 put 을 두지 않고 지금 시각으로 채우지 않는다', async () => {
  const today = Date.parse(TODAY);
  const { service, who } = await boot(() => today, [
    moment(MOMENT, new Date(OLDEST).toISOString()),
    moment(NEXT, new Date(today + 120001).toISOString(), MOMENT)
  ]);
  const saved = await writeMoments(service, who.subjectId, {
    [MOMENT]: { shape: '하트' },
    [NEXT]: { shape: '별' }
  });
  assert.equal('put' in saved.moments[MOMENT], false);
  assert.equal('put' in saved.moments[NEXT], false);
  assert.notEqual(saved.moments[MOMENT].put, today);
  assert.notEqual(saved.moments[NEXT].put, today);
});

test('표의 칸은 늘지 않는다', async () => {
  const migration = await readFile(new URL('../server/db/migrations/v5-tree-extras-261220.sql', import.meta.url), 'utf8');
  const schema = await readFile(new URL('../server/db/schema.sql', import.meta.url), 'utf8');
  for (const text of [migration, schema]) {
    const start = text.indexOf('CREATE TABLE IF NOT EXISTS lovetree_v5_tree_extras');
    const body = text.slice(start, text.indexOf('PRIMARY KEY', start));
    assert.equal(/\bput\b/.test(body), false);
    assert.match(body, /extra jsonb/);
  }
});

