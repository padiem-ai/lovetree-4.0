// #3376 공연 속마음 표의 실제 PostgreSQL 시험. 격리 데이터베이스에서만 돈다(이 컴퓨터에서는 건너뜀, CI 에서 돈다).
// 적용 두 번, 되돌리기 두 번, 표가 없을 때, 한 공연 한 줄, 차단 · 정지 · 탈퇴 대기, 공감 수, 신고 처리, 탈퇴 삭제를 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runSql } from './helpers/v5-posts-3376.mjs';

const DATABASE_URL = process.env.LOVETREE_TEST_DATABASE_URL ?? '';
const skip = DATABASE_URL ? false : 'isolated PostgreSQL unavailable';
const sql = path => readFile(new URL('../server/db/' + path, import.meta.url), 'utf8');

test('PostgreSQL: 공연 속마음 표의 적용 · 저장 · 가시성 · 신고 처리 · 탈퇴 · 되돌리기', { skip }, async () => {
  const { applySchema, createPool } = await import('../server/db/postgres.js');
  const { createV5ShowSaysRepo } = await import('../server/db/v5-show-says-postgres.js');
  const { createV5MemberGateRepo } = await import('../server/db/v5-member-gate-postgres.js');
  const { createCommunityRepo } = await import('../server/db/community-postgres.js');
  const { createMomentCommunityRepo } = await import('../server/db/moment-community-postgres.js');
  const { createAccountRepo } = await import('../server/db/account-postgres.js');
  const { subjectHash } = await import('../server/account-service.js');
  const { createMemberGate, createPostReporter } = await import('../server/v5-member-post.js');
  const { createV5ShowSayService } = await import('../server/v5-show-say-service.js');
  const { createCommunityService } = await import('../server/community-service.js');
  const { assertIsolatedTestDatabase } = await import('../server/testing/isolated-test-database.js');
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 4 });
  const tag = Date.now().toString(36) + Math.random().toString(36).slice(2, 8), productId = 'lt-say-' + tag;
  const [alice, bob, carol, nobody] = ['alice', 'bob', 'carol', 'nobody'].map(name => name + tag);
  const migration = await sql('migrations/v5-show-says-261228.sql'), rollback = await sql('rollbacks/v5-show-says-261228-rollback.sql');
  const accounts = createAccountRepo(pool), show = '노래|방송|2026-12-20';
  const leave = subjectId => accounts.deleteAll({ productId, subjectId, subjectHash: subjectHash(subjectId) });
  const isCode = (status, code) => error => error.status === status && error.code === code;
  try {
    await applySchema(pool);
    await runSql(pool, migration);
    await runSql(pool, migration);
    for (const subjectId of [alice, bob, carol]) await pool.query("INSERT INTO lovetree_workspaces(product_id,subject_id,doc) VALUES($1,$2,'{\"version\":1,\"trees\":[]}'::jsonb)", [productId, subjectId]);
    const columns = await pool.query("SELECT column_name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='lovetree_v5_show_says' ORDER BY ordinal_position");
    assert.deepEqual(columns.rows.map(row => row.column_name), ['product_id', 'say_id', 'subject_id', 'show_key', 'body', 'feel', 'created_at', 'updated_at', 'hidden_at']);

    const repo = createV5ShowSaysRepo(pool), communityRepo = createMomentCommunityRepo(createCommunityRepo(pool), pool), admin = { roleFor: async ({ subjectId }) => subjectId === 'ops' ? 'admin' : null };
    const handleRepo = { handlesFor: async ({ subjectIds }) => new Map(subjectIds.map(id => [id, { handle: id.slice(0, 12), characterId: null }])) };
    const gate = createMemberGate({ communityRepo, handleRepo, admin, visibleRepo: createV5MemberGateRepo(pool), productId });
    const service = createV5ShowSayService({ repo, gate, report: createPostReporter({ communityRepo, admin, productId }), productId });
    const save = (subjectId, text) => service.save({ subjectId, body: { show, text, feel: '뭉클' } });
    const texts = async subjectId => (await service.list({ subjectId, show })).says.map(row => row.text);

    const { mine } = await save(bob, '밥의 글');
    assert.equal((await save(bob, '고친 글')).mine.id, mine.id);
    assert.deepEqual(await texts(alice), ['고친 글']);
    assert.equal((await service.list({ subjectId: bob, show })).mine.feel, '뭉클');
    await assert.rejects(() => save(nobody, '기록이 없는 회원'), isCode(409, 'workspace_required'));
    assert.deepEqual(await repo.save({ productId, id: 'sy.' + 'x'.repeat(24), subjectId: bob, showKey: '다른|방송|날짜', text: '글', feel: '', most: 1 }), { missing: false, full: true });

    const heart = (subjectId, on) => service.heart({ subjectId, id: mine.id, body: { on } });
    assert.equal((await heart(alice, true)).hearts, 1);
    assert.equal((await heart(alice, true)).hearts, 1);
    assert.equal((await heart(carol, true)).hearts, 2);
    assert.deepEqual((await service.list({ subjectId: alice, show })).says.map(row => [row.hearts, row.hearted]), [[2, true]]);
    assert.equal((await repo.heart({ productId, id: 'sy.' + 'q'.repeat(24), subjectId: alice, on: true, most: 10 })).gone, true);

    await communityRepo.blockOwner({ productId, blockerSubjectId: bob, blockedSubjectId: alice });
    assert.deepEqual(await texts(alice), []);
    assert.deepEqual(await texts(carol), ['고친 글']);
    await assert.rejects(() => heart(alice, true), isCode(404, 'say_not_found'));
    await communityRepo.unblockOwner({ productId, blockerSubjectId: bob, blockedSubjectId: alice });
    const sanction = (subjectId, kind) => communityRepo.applySanction({ productId, subjectId, kind, reason: '시험', endsAt: null, actorSubjectId: 'ops', at: new Date().toISOString() });
    await sanction(bob, 'suspend_permanent');
    assert.deepEqual(await texts(alice), []);
    await sanction(bob, 'lift');
    await sanction(carol, 'suspend_permanent');
    assert.equal((await service.list({ subjectId: alice, show })).says[0].hearts, 1, '정지된 회원의 공감은 세지 않는다');
    await sanction(carol, 'lift');
    await accounts.requestPendingDeletion({ productId, subjectId: bob, subjectHash: subjectHash(bob) });
    assert.deepEqual(await texts(alice), []);
    await accounts.cancelPendingDeletion({ productId, subjectHash: subjectHash(bob) });

    const reported = await service.report({ subjectId: alice, id: mine.id, body: { why: 'rude' } });
    assert.deepEqual(await texts(alice), []);
    const ops = createCommunityService({ communityRepo, shareRepo: {}, workspaceRepo: {}, productId, admin, postStores: { say: repo } });
    const row = (await ops.reports({ subjectId: 'ops' })).find(item => item.id === reported.id);
    assert.deepEqual([row.targetKind, row.post, row.hidden], ['say', { missing: false, text: '고친 글' }, false]);
    assert.equal((await ops.moderate({ subjectId: 'ops' }, reported.id, { status: 'resolved', visibility: 'hidden' })).hidden, true);
    assert.deepEqual(await texts(carol), []);
    await assert.rejects(() => save(bob, '다시 쓰기'), isCode(409, 'say_hidden'));
    const audit = await pool.query("SELECT target_type, action FROM lovetree_community_moderation_audit WHERE product_id=$1 AND target_id=$2", [productId, mine.id]);
    assert.deepEqual(audit.rows, [{ target_type: 'comment', action: 'hide_comment' }]);
    assert.equal((await ops.moderate({ subjectId: 'ops' }, reported.id, { status: 'dismissed', visibility: 'visible' })).hidden, false);
    assert.deepEqual(await repo.setHidden({ productId, id: mine.id, hidden: true, at: new Date().toISOString(), text: '옛 글' }), { missing: false, changed: false }, '판단하는 사이 바뀐 글은 가리지 않는다');

    // 공감한 사람이 탈퇴하면 공감만, 글쓴이가 탈퇴하면 글과 그 공감이 함께 삭제된다.
    const left = await leave(carol);
    assert.equal(left.tables.lovetree_v5_show_say_hearts, 1);
    const count = async table => (await pool.query('SELECT count(*)::int AS n FROM ' + table + ' WHERE product_id=$1', [productId])).rows[0].n;
    assert.deepEqual([await count('lovetree_v5_show_says'), await count('lovetree_v5_show_say_hearts')], [1, 1]);
    assert.equal((await leave(bob)).tables.lovetree_v5_show_says, 1);
    assert.deepEqual([await count('lovetree_v5_show_says'), await count('lovetree_v5_show_say_hearts')], [0, 0]);

    await runSql(pool, rollback);
    await runSql(pool, rollback);
    assert.equal((await pool.query("SELECT to_regclass('lovetree_v5_show_says') AS name")).rows[0].name, null);
    assert.deepEqual(await service.list({ subjectId: alice, show }), { on: false, says: [], mine: null });
    await assert.rejects(() => save(alice, '글'), isCode(503, 'v5_says_unavailable'));
    assert.equal((await leave(alice)).deleted, true, '표가 없어도 탈퇴는 끝난다');
  } finally {
    await runSql(pool, migration);
    for (const table of ['lovetree_community_member_sanctions', 'lovetree_community_moderation_audit', 'lovetree_community_reports', 'lovetree_community_blocks', 'lovetree_viewer_hides', 'lovetree_account_delete_pending', 'lovetree_workspaces', 'lovetree_account_deletions']) {
      await pool.query('DELETE FROM ' + table + ' WHERE product_id=$1', [productId]).catch(() => {});
    }
    await pool.end();
  }
});
