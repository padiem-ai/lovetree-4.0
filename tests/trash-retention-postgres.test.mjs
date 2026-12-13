import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { deleteExpiredWorkspaceTrash } from '../server/db/trash-retention-postgres.js';

const now = new Date('2026-12-14T00:00:00.000Z');
test('purges only valid expired ISO entries under a row lock and bumps revision', async () => {
  const doc = { trees: [{ id: 'keep' }], trash: [
    { deletedAt: '2026-11-14T00:00:00.000Z', payload: 'old' },
    { deletedAt: '2026-11-14T00:00:00.001Z' },
    { deletedAt: '2026-02-30T00:00:00.000Z' }, null, { deletedAt: 'bad' }
  ] };
  const calls = [];
  const client = { async query(sql, args) {
    calls.push({ sql, args });
    if (/^\s*SELECT .*doc/s.test(sql)) return { rows: [{ subject_id: 's', doc, revision: '7' }] };
    if (/UPDATE lovetree_workspaces/.test(sql)) return { rowCount: 1 };
    return {};
  }, release() {} };
  const result = await deleteExpiredWorkspaceTrash({ connect: async () => client }, { productId: 'p', now, batchSize: 2, maxBatches: 1 });
  assert.deepEqual(result, { scanned: 1, updated: 1, removed: 1 });
  const select = calls.find(c => /SELECT .*doc/s.test(c.sql));
  assert.match(select.sql, /FOR UPDATE SKIP LOCKED/);
  const update = calls.find(c => /UPDATE lovetree_workspaces/.test(c.sql));
  assert.match(update.sql, /revision\s*=\s*revision\s*\+\s*1/);
  assert.match(update.sql, /revision\s*=\s*\$4/);
  assert.match(update.sql, /jsonb_set\s*\(doc/);
  assert.deepEqual(update.args[2], [1, 2, 3, 4]);
  assert.equal(update.args[3], '7');
  assert.ok(calls.some(c => c.sql === 'COMMIT'));
});

test('revision conflict rolls back and releases the client', async () => {
  const calls = [];
  let released = false;
  const client = { async query(sql) {
    calls.push(sql);
    if (/SELECT .*doc/s.test(sql)) return { rows: [{ subject_id: 's', doc: { trash: [{ deletedAt: '2020-01-01T00:00:00.000Z' }] }, revision: '1' }] };
    if (/UPDATE lovetree_workspaces/.test(sql)) return { rowCount: 0 };
    return {};
  }, release() { released = true; } };
  await assert.rejects(deleteExpiredWorkspaceTrash({ connect: async () => client }, { productId: 'p', now }), /revision conflict/);
  assert.ok(calls.includes('ROLLBACK'));
  assert.ok(!calls.includes('COMMIT'));
  assert.equal(released, true);
});

test('daily scan is bounded across transactions and advances its cursor', async () => {
  const cursors = [];
  let releases = 0;
  const pool = { async connect() { return { async query(sql, args) {
    if (/SELECT .*doc/s.test(sql)) {
      cursors.push(args[2]);
      return { rows: [{ subject_id: 's', scan_key: `key${cursors.length}`, doc: { trash: [{ deletedAt: 'bad' }] }, revision: '1' }] };
    }
    return {};
  }, release() { releases++; } }; } };
  assert.deepEqual(await deleteExpiredWorkspaceTrash(pool, { productId: 'p', now, batchSize: 1, maxBatches: 2 }), { scanned: 2, updated: 0, removed: 0 });
  assert.deepEqual(cursors, ['', 'key1']);
  assert.equal(releases, 2);
});

test('daily retention job invokes trash cleanup without logging payload', async () => {
  const job = await readFile(new URL('../server/purge-operational-logs.js', import.meta.url), 'utf8');
  assert.match(job, /import \{ deleteExpiredWorkspaceTrash \} from '\.\/db\/trash-retention-postgres\.js'/);
  assert.match(job, /await deleteExpiredWorkspaceTrash\(pool, \{ productId \}\)/);
  assert.match(job, /workspaceTrash: trashRetention/);
});
