import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createTree, addMoment } from '../src/domain.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';

const principal = { productId: 'test', subjectId: 'owner' };
const state = { version: 1, trees: [], prefs: {} };
const trash = [{ id: 'secret', kind: 'tree', payload: { title: 'private' } }];
const setup = () => { const repo = createMemoryWorkspaceRepo(); return { repo, service: createWorkspaceService({ repo, productId: 'test' }) }; };

test('legacy PUT cannot delete a tree', async () => {
  const { repo, service } = setup();
  const tree = createTree({ subject: 'A', title: 'A', note: 'n', emotion: '기쁨', date: '2026-01-01' });
  await service.write(principal, { state: { ...state, trees: [tree] }, expectedRevision: 0, clientKey: 'seed' });
  const before = await repo.load(principal);
  await assert.rejects(service.write(principal, { state, expectedRevision: 1, clientKey: 'delete' }), { code: 'client_upgrade_required' });
  assert.deepEqual(await repo.load(principal), before);
});

test('legacy PATCH cannot remove a tree or a moment', async () => {
  const { repo, service } = setup();
  let tree = createTree({ subject: 'A', title: 'A', note: 'n', emotion: '기쁨', date: '2026-01-01' });
  tree = addMoment(tree, { title: 'M', note: 'n', emotion: '기쁨', date: '2026-01-01' }, tree.moments[0].id);
  await service.write(principal, { state: { ...state, trees: [tree] }, expectedRevision: 0, clientKey: 'seed' });
  const before = await repo.load(principal);
  for (const [key, trees] of [['tree', { remove: [tree.id] }], ['moment', { upsert: [{ ...tree, moments: tree.moments.slice(0, 1) }] }]]) {
    await assert.rejects(service.patch(principal, { trees, expectedRevision: 1, clientKey: key }), { code: 'client_upgrade_required' });
    assert.deepEqual(await repo.load(principal), before);
  }
});

test('legacy PUT rejects missing moments but permits a moment moved between trees', async () => {
  const { service } = setup();
  const args = { subject: 'A', title: 'A', note: 'n', emotion: '기쁨', date: '2026-01-01' };
  let a = createTree(args), b = createTree({ ...args, title: 'B' });
  a = addMoment(a, { ...args, title: 'M' }, a.moments[0].id);
  const moved = { ...a.moments[1], parentId: b.moments[0].id };
  await service.write(principal, { state: { ...state, trees: [a, b] }, expectedRevision: 0, clientKey: 'seed' });
  const source = { ...a, moments: [a.moments[0]] };
  await assert.rejects(service.write(principal, { state: { ...state, trees: [source, b] }, expectedRevision: 1, clientKey: 'delete' }), { code: 'client_upgrade_required' });
  b = { ...b, moments: [...b.moments, moved] };
  await service.write(principal, { state: { ...state, trees: [source, b] }, expectedRevision: 1, clientKey: 'move' });
  assert.equal((await service.read(principal)).state.trees[1].moments.length, 2);
});

test('PUT stores trash and an old client omitting it cannot erase it', async () => {
  const { repo, service } = setup();
  await service.write(principal, { state: { ...state, trash }, expectedRevision: 0, clientKey: 'one' });
  assert.deepEqual((await service.read(principal)).state.trash, trash);
  await service.write(principal, { state, expectedRevision: 1, clientKey: 'two' });
  assert.deepEqual((await repo.load(principal)).doc.trash, trash);
});

test('PATCH atomically changes trash and old patches preserve it on both merge paths', async () => {
  const { repo, service } = setup();
  await service.write(principal, { state, expectedRevision: 0, clientKey: 'one' });
  await service.patch(principal, { trees: {}, trash, expectedRevision: 1, clientKey: 'two' });
  await service.patch(principal, { trees: {}, prefs: {}, expectedRevision: 2, clientKey: 'three' });
  await service.patch(principal, { trees: {}, treeOrder: [], expectedRevision: 3, clientKey: 'four' });
  assert.deepEqual((await repo.load(principal)).doc.trash, trash);
});

test('stale writes cannot overwrite trash; retry is idempotent and key binds trash', async () => {
  const { service } = setup();
  const first = { state: { ...state, trash }, expectedRevision: 0, clientKey: 'one' };
  const result = await service.write(principal, first);
  assert.deepEqual(await service.write(principal, first), result);
  await assert.rejects(service.write(principal, { ...first, state: { ...state, trash: [] } }), { code: 'client_key_conflict' });
  await assert.rejects(service.write(principal, { state: { ...state, trash: [] }, expectedRevision: 0, clientKey: 'stale' }), { code: 'revision_conflict' });
  await assert.rejects(service.patch(principal, { trees: {}, trash: [], expectedRevision: 0, clientKey: 'stale-patch' }), { code: 'revision_conflict' });
  const patch = { trees: {}, trash: [], expectedRevision: 1, clientKey: 'patch' };
  const saved = await service.patch(principal, patch);
  assert.deepEqual(await service.patch(principal, patch), saved);
  await assert.rejects(service.patch(principal, { ...patch, trash }), { code: 'client_key_conflict' });
});

test('owner summary and another account do not expose trash', async () => {
  const { service } = setup();
  await service.write(principal, { state: { ...state, trash }, expectedRevision: 0, clientKey: 'one' });
  assert.equal(JSON.stringify(await service.readSummary(principal)).includes('private'), false);
  assert.equal(JSON.stringify(await service.read({ ...principal, subjectId: 'other' })).includes('private'), false);
});

test('invalid and oversized trash is rejected without replacing stored data', async () => {
  const { service } = setup();
  await service.write(principal, { state: { ...state, trash }, expectedRevision: 0, clientKey: 'one' });
  await assert.rejects(service.write(principal, { state: { ...state, trash: null }, expectedRevision: 1, clientKey: 'bad' }), { code: 'invalid_document' });
  await assert.rejects(service.patch(principal, { trees: {}, trash: ['x'.repeat(16 * 1024 * 1024)], expectedRevision: 1, clientKey: 'big' }), { code: 'trash_too_large' });
  assert.deepEqual((await service.read(principal)).state.trash, trash);
});
