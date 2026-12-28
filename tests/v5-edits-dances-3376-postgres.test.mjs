// #3376 내 편집 · 방송국 공감, #3404 내 춤의 표를 실제 PostgreSQL 에서 본다. 격리 데이터베이스에서만 돈다(CI).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { applySchema, createPool } from '../server/db/postgres.js';
import { createCommunityRepo } from '../server/db/community-postgres.js';
import { createMomentCommunityRepo } from '../server/db/moment-community-postgres.js';
import { createAccountRepo } from '../server/db/account-postgres.js';
import { createV5EditsRepo } from '../server/db/v5-edits-postgres.js';
import { createV5DancesRepo } from '../server/db/v5-dances-postgres.js';
import { createV5MemberGateRepo } from '../server/db/v5-member-gate-postgres.js';
import { createMemberGate, createPostReporter } from '../server/v5-member-post.js';
import { createV5EditService } from '../server/v5-edit-service.js';
import { createV5DanceService } from '../server/v5-dance-service.js';
import { createCommunityService } from '../server/community-service.js';
import { subjectHash } from '../server/account-service.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';
import { runSql } from './helpers/v5-posts-3376.mjs';
import { dancePack } from './helpers/v5-dance-3404.mjs';

const DATABASE_URL = process.env.LOVETREE_TEST_DATABASE_URL ?? '', skip = DATABASE_URL ? false : 'isolated PostgreSQL unavailable';
const sql = path => readFile(new URL('../server/db/' + path, import.meta.url), 'utf8');
const TABLES = ['lovetree_v5_edit_hearts', 'lovetree_v5_edits', 'lovetree_v5_dances'], STAGE = 'stage000001', CUT = '0~stage000001.120~fancam00001.300';
const isCode = (status, code) => error => error.status === status && error.code === code;

test('PostgreSQL: 내 편집 · 방송국 · 내 춤 — 적용 · 한도 · 가시성 · 신고 · 탈퇴 · 되돌리기', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 6 }), tag = Date.now().toString(36) + Math.random().toString(36).slice(2, 8), productId = 'lt-edits-' + tag;
  const [alice, bob, carol, nobody] = ['alice', 'bob', 'carol', 'nobody'].map(name => name + tag), ops = { subjectId: 'ops' };
  const migration = await sql('migrations/v5-edits-dances-261228.sql'), rollback = await sql('rollbacks/v5-edits-dances-261228-rollback.sql');
  const accounts = createAccountRepo(pool), leave = subjectId => accounts.deleteAll({ productId, subjectId, subjectHash: subjectHash(subjectId) });
  try {
    await applySchema(pool);
    await runSql(pool, migration);
    await runSql(pool, migration);
    for (const subjectId of [alice, bob, carol]) await pool.query("INSERT INTO lovetree_workspaces(product_id,subject_id,doc) VALUES($1,$2,'{\"version\":1,\"trees\":[]}'::jsonb)", [productId, subjectId]);
    const columns = await pool.query('SELECT table_name, count(*)::int AS n FROM information_schema.columns WHERE table_schema=current_schema() AND table_name=ANY($1::text[]) GROUP BY table_name', [TABLES]);
    assert.deepEqual(Object.fromEntries(columns.rows.map(row => [row.table_name, row.n])), { lovetree_v5_edit_hearts: 4, lovetree_v5_edits: 11, lovetree_v5_dances: 13 });

    const communityRepo = createMomentCommunityRepo(createCommunityRepo(pool), pool), admin = { roleFor: async ({ subjectId }) => subjectId === 'ops' ? 'admin' : null };
    const handleRepo = { handlesFor: async ({ subjectIds }) => new Map(subjectIds.map(id => [id, { handle: id.slice(0, 12), characterId: null }])) };
    const deps = { gate: createMemberGate({ communityRepo, handleRepo, admin, visibleRepo: createV5MemberGateRepo(pool), productId }), report: createPostReporter({ communityRepo, admin, productId }), productId };
    const editsRepo = createV5EditsRepo(pool), dancesRepo = createV5DancesRepo(pool), edits = createV5EditService({ repo: editsRepo, ...deps }), dances = createV5DanceService({ repo: dancesRepo, ...deps });
    const community = createCommunityService({ communityRepo, shareRepo: {}, workspaceRepo: {}, productId, admin, postStores: { edit: editsRepo, dance: dancesRepo } });

    // 편집
    const save = (subjectId, more = {}) => edits.save({ subjectId, body: { stage: STAGE, title: '내 컷', song: '노래', cut: CUT, open: false, ...more } }), casts = async subjectId => (await edits.casts({ subjectId, stage: STAGE })).casts.map(row => row.title);
    const { edit } = await save(bob);
    assert.deepEqual(await casts(alice), [], '나만 보기');
    await assert.rejects(() => save(alice, { id: edit.id, title: '덮기' }), isCode(404, 'edit_not_found'));
    assert.deepEqual(await edits.remove({ subjectId: alice, id: edit.id }), { removed: false });
    await save(bob, { id: edit.id, title: '연 컷', open: true });
    assert.deepEqual([await casts(alice), await casts(bob)], [['연 컷'], ['연 컷']]);
    const heart = (subjectId, on) => edits.heart({ subjectId, id: edit.id, body: { on } });
    await heart(alice, true); await heart(alice, true);
    assert.equal((await heart(carol, true)).hearts, 2);
    assert.deepEqual((await edits.casts({ subjectId: alice, stage: '' })).casts.map(row => [row.hearts, row.hearted, row.mine]), [[2, true, false]]);
    assert.equal((await edits.mine({ subjectId: bob, stage: '' })).edits[0].hearts, 2);
    assert.equal((await editsRepo.heart({ productId, id: 'ed.' + 'q'.repeat(24), subjectId: alice, on: true, most: 9 })).gone, true);
    assert.equal((await editsRepo.add({ productId, id: 'ed.' + 'x'.repeat(24), subjectId: bob, stage: STAGE, title: '', song: '', cut: CUT, open: false, most: 1 })).full, true);
    await communityRepo.blockOwner({ productId, blockerSubjectId: bob, blockedSubjectId: alice });
    assert.deepEqual([await casts(alice), await casts(carol)], [[], ['연 컷']]);
    await assert.rejects(() => heart(alice, true), isCode(404, 'edit_not_found'));
    await communityRepo.unblockOwner({ productId, blockerSubjectId: bob, blockedSubjectId: alice });
    await accounts.requestPendingDeletion({ productId, subjectId: bob, subjectHash: subjectHash(bob) });
    assert.deepEqual(await casts(carol), []);
    await accounts.cancelPendingDeletion({ productId, subjectHash: subjectHash(bob) });
    const reported = await edits.report({ subjectId: alice, id: edit.id, body: { why: 'rude' } });
    assert.equal((await community.moderate(ops, reported.id, { status: 'resolved', visibility: 'hidden' })).hidden, true);
    assert.deepEqual(await casts(carol), []);
    await assert.rejects(() => save(bob, { id: edit.id }), isCode(409, 'edit_hidden'));
    const at = new Date().toISOString();
    assert.equal((await editsRepo.setHidden({ productId, id: edit.id, hidden: false, at })).changed, true);
    assert.deepEqual([(await editsRepo.setHidden({ productId, id: edit.id, hidden: true, at, text: '다른 글' })).changed, (await editsRepo.setHidden({ productId, id: edit.id, hidden: true, at, text: '연 컷 · 노래' })).changed], [false, true]);

    // 춤
    const send = (subjectId, more = {}) => dances.add({ subjectId, body: { name: '첫 춤', video: STAGE, open: false, z: dancePack(), ...more } }), { dance } = await send(bob);
    await assert.rejects(() => dances.open({ subjectId: alice, id: dance.id }), isCode(404, 'dance_not_found'));
    await assert.rejects(() => dances.change({ subjectId: alice, id: dance.id, body: { open: true } }), isCode(404, 'dance_not_found'));
    assert.deepEqual(await dances.remove({ subjectId: alice, id: dance.id }), { removed: false });
    await dances.change({ subjectId: bob, id: dance.id, body: { open: true } });
    const [mine, seen] = [await dances.open({ subjectId: bob, id: dance.id }), await dances.open({ subjectId: alice, id: dance.id })];
    assert.equal(seen.z, mine.z);
    assert.equal(Buffer.from(seen.z, 'base64').length, dance.bytes);
    assert.deepEqual([seen.dance.name, seen.dance.mine], ['첫 춤', false]);
    const again = (await send(bob, { name: '고친 이름', open: true })).dance;
    assert.deepEqual([again.id, again.name, (await dances.mine({ subjectId: bob })).dances.length], [dance.id, '고친 이름', 1]);
    assert.deepEqual((await dances.mine({ subjectId: alice })).dances, []);
    const more = { productId, id: 'dn.' + 'x'.repeat(24), subjectId: bob, name: '춤', video: '', people: 1, open: false, pack: Buffer.from('abc'), digest: 'other' };
    assert.equal((await dancesRepo.add({ ...more, most: 1, mostBytes: 1e9 })).full, true);
    assert.equal((await dancesRepo.add({ ...more, most: 9, mostBytes: 10 })).full, true);
    const danced = await dances.report({ subjectId: carol, id: dance.id, body: { why: 'copy' } });
    assert.deepEqual((await community.reports(ops)).find(row => row.id === danced.id).post, { missing: false, text: '고친 이름' });
    await community.moderate(ops, danced.id, { status: 'resolved', visibility: 'hidden' });
    await assert.rejects(() => dances.open({ subjectId: null, id: dance.id }), isCode(404, 'dance_not_found'));
    await assert.rejects(() => send(bob, { open: true }), isCode(409, 'dance_hidden'));
    for (const work of [() => save(nobody), () => send(nobody)]) await assert.rejects(work, isCode(409, 'workspace_required'));

    // 탈퇴와 되돌리기
    assert.equal((await leave(carol)).tables.lovetree_v5_edit_hearts, 1);
    const left = await leave(bob);
    assert.deepEqual([left.tables.lovetree_v5_edits, left.tables.lovetree_v5_dances], [1, 1]);
    for (const table of TABLES) assert.equal((await pool.query('SELECT count(*)::int AS n FROM ' + table + ' WHERE product_id=$1', [productId])).rows[0].n, 0, table);
    await runSql(pool, rollback);
    await runSql(pool, rollback);
    assert.deepEqual([(await edits.mine({ subjectId: alice, stage: '' })).on, (await edits.casts({ subjectId: alice, stage: '' })).on, (await dances.mine({ subjectId: alice })).on], [false, false, false]);
    await assert.rejects(() => save(alice), isCode(503, 'v5_edits_unavailable'));
    await assert.rejects(() => send(alice), isCode(503, 'v5_dances_unavailable'));
    await assert.rejects(() => dances.open({ subjectId: alice, id: dance.id }), isCode(404, 'dance_not_found'));
    assert.equal((await leave(alice)).deleted, true, '표가 없어도 탈퇴는 끝난다');
  } finally {
    await runSql(pool, migration);
    for (const table of ['lovetree_community_moderation_audit', 'lovetree_community_reports', 'lovetree_community_blocks', 'lovetree_viewer_hides', 'lovetree_account_delete_pending', 'lovetree_workspaces', 'lovetree_account_deletions']) await pool.query('DELETE FROM ' + table + ' WHERE product_id=$1', [productId]).catch(() => {});
    await pool.end();
  }
});
