// #3376 작은 것들(고른 것 · 공연 요청 · 직캠 추천)과 멈춘 초의 실제 PostgreSQL 시험. 격리 데이터베이스에서만 돈다(CI).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { applySchema, createPool, createWorkspaceRepo } from '../server/db/postgres.js';
import { createShareRepo } from '../server/db/shares-postgres.js';
import { createCommunityRepo } from '../server/db/community-postgres.js';
import { createMomentCommunityRepo } from '../server/db/moment-community-postgres.js';
import { createTreeVisibilityRepo } from '../server/db/tree-visibility-postgres.js';
import { createTreeDiscoverRepo } from '../server/db/tree-discover-postgres.js';
import { createStageIndexRepo } from '../server/db/stage-index-postgres.js';
import { createAccountRepo } from '../server/db/account-postgres.js';
import { createV5PicksRepo } from '../server/db/v5-picks-postgres.js';
import { createV5ShowAsksRepo } from '../server/db/v5-show-asks-postgres.js';
import { createV5FanSeatsRepo } from '../server/db/v5-fan-seats-postgres.js';
import { createV5StopsRepo } from '../server/db/v5-stops-postgres.js';
import { createV5MemberGateRepo } from '../server/db/v5-member-gate-postgres.js';
import { createMemberGate, createPostReporter } from '../server/v5-member-post.js';
import { createV5PicksService } from '../server/v5-picks-service.js';
import { createV5ShowAskService } from '../server/v5-show-ask-service.js';
import { createV5FanSeatService } from '../server/v5-fan-seat-service.js';
import { createV5StopsService } from '../server/v5-stops-service.js';
import { createCommunityService } from '../server/community-service.js';
import { subjectHash } from '../server/account-service.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';
import { addMoment, createTree } from '../src/domain.js';
import { runSql } from './helpers/v5-posts-3376.mjs';

const DATABASE_URL = process.env.LOVETREE_TEST_DATABASE_URL ?? '', skip = DATABASE_URL ? false : 'isolated PostgreSQL unavailable';
const sql = path => readFile(new URL('../server/db/' + path, import.meta.url), 'utf8');
const TABLES = ['lovetree_v5_picks', 'lovetree_v5_show_asks', 'lovetree_v5_fan_seats'], STAGE = 'stage000001', FAN = 'fancam00001';
const isCode = (status, code) => error => error.status === status && error.code === code;
const id = (prefix, letter) => prefix + letter.repeat(24);
const newTag = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

test('PostgreSQL: 작은 것들의 표 셋 — 적용 · 한도 · 가시성 · 신고 · 탈퇴 · 되돌리기', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 6 }), tag = newTag(), productId = 'lt-small-' + tag;
  const [alice, bob, carol, nobody] = ['alice', 'bob', 'carol', 'nobody'].map(name => name + tag);
  const migration = await sql('migrations/v5-small-261228.sql'), rollback = await sql('rollbacks/v5-small-261228-rollback.sql');
  const accounts = createAccountRepo(pool), leave = subjectId => accounts.deleteAll({ productId, subjectId, subjectHash: subjectHash(subjectId) });
  try {
    await applySchema(pool);
    await runSql(pool, migration);
    await runSql(pool, migration);
    for (const subjectId of [alice, bob, carol]) await pool.query("INSERT INTO lovetree_workspaces(product_id,subject_id,doc) VALUES($1,$2,'{\"version\":1,\"trees\":[]}'::jsonb)", [productId, subjectId]);
    const columns = await pool.query('SELECT table_name, count(*)::int AS n FROM information_schema.columns WHERE table_schema=current_schema() AND table_name=ANY($1::text[]) GROUP BY table_name', [TABLES]);
    assert.deepEqual(Object.fromEntries(columns.rows.map(row => [row.table_name, row.n])), { lovetree_v5_picks: 5, lovetree_v5_show_asks: 7, lovetree_v5_fan_seats: 12 });

    const communityRepo = createMomentCommunityRepo(createCommunityRepo(pool), pool), admin = { roleFor: async ({ subjectId }) => subjectId === 'ops' ? 'admin' : null };
    const handleRepo = { handlesFor: async ({ subjectIds }) => new Map(subjectIds.map(subjectId => [subjectId, { handle: subjectId.slice(0, 12), characterId: null }])) };
    const gate = createMemberGate({ communityRepo, handleRepo, admin, visibleRepo: createV5MemberGateRepo(pool), productId }), ops = { subjectId: 'ops' };
    const picksRepo = createV5PicksRepo(pool), asksRepo = createV5ShowAsksRepo(pool), seatsRepo = createV5FanSeatsRepo(pool);
    const picks = createV5PicksService({ repo: picksRepo, gate, productId }), asks = createV5ShowAskService({ repo: asksRepo, handleRepo, admin, productId });
    const seats = createV5FanSeatService({ repo: seatsRepo, gate, report: createPostReporter({ communityRepo, admin, productId }), handleRepo, admin, productId });

    // 한꺼번에 눌러도 세 개를 넘지 않는다.
    const pressed = await Promise.allSettled(['a', 'b', 'c', 'd', 'e'].map(what => picks.vote({ subjectId: bob, body: { what, on: true } })));
    assert.deepEqual([pressed.filter(row => row.status === 'fulfilled').length, (await picks.votes({ subjectId: bob, what: '' })).mine.length], [3, 3]);
    await Promise.all(['wave', 'heart', 'sleep'].map(pal => picks.pickPal({ subjectId: bob, body: { pal } })));
    assert.equal((await picks.pals({ subjectId: bob })).total, 1, '단짝은 하나만 남는다');
    const [voted] = (await picks.votes({ subjectId: bob, what: '' })).mine;
    await picks.vote({ subjectId: alice, body: { what: voted, on: true } });
    assert.equal((await picks.votes({ subjectId: null, what: voted })).votes[voted], 2);
    const sanction = (subjectId, kind) => communityRepo.applySanction({ productId, subjectId, kind, reason: '시험', endsAt: null, actorSubjectId: 'ops', at: new Date().toISOString() });
    await sanction(alice, 'suspend_permanent');
    assert.equal((await picks.votes({ subjectId: null, what: voted })).votes[voted], 1, '정지된 회원의 표는 세지 않는다');
    await sanction(alice, 'lift');
    await picks.star({ subjectId: carol, body: { key: 's0', on: true } });
    assert.deepEqual([(await picks.stars({ subjectId: carol })).stars, (await picks.stars({ subjectId: alice })).stars], [['s0'], []]);
    await picks.star({ subjectId: carol, body: { key: 's0', on: false } });
    assert.deepEqual((await picks.stars({ subjectId: carol })).stars, []);

    const { ask } = await asks.add({ subjectId: bob, body: { kind: 'open', what: '그 노래' } });
    assert.equal((await asks.add({ subjectId: bob, body: { kind: 'open', what: '그 노래' } })).ask.id, ask.id);
    assert.deepEqual(await asks.remove({ subjectId: alice, id: ask.id }), { removed: false });
    assert.deepEqual((await asks.list({ subjectId: alice })).asks, []);
    assert.equal((await asksRepo.add({ productId, id: id('ak.', 'x'), subjectId: bob, kind: 'open', what: '하나 더', perDay: 1, most: 9 })).full, true);
    await asks.judge({ principal: ops, body: { id: ask.id, state: 'ok' } });
    assert.deepEqual((await asks.all({ principal: ops, state: 'ok' })).asks.map(row => row.id), [ask.id]);

    const seat = (subjectId, video = FAN) => seats.add({ subjectId, body: { stage: STAGE, video, title: '왼쪽 자리', song: '노래', gap: 1.25 } }), seen = async subjectId => (await seats.list({ subjectId, stage: STAGE })).seats.map(row => row.id);
    const made = await seat(bob);
    assert.deepEqual(await seat(alice), { state: 'wait', had: true });
    assert.deepEqual(await seen(alice), []);
    await seats.judge({ principal: ops, body: { id: made.id, state: 'ok' } });
    assert.deepEqual([await seen(alice), await seen(null), await seen(bob)], [[made.id], [made.id], []]);
    assert.equal((await seats.list({ subjectId: bob, stage: '' })).mine[0].gap, 1.25);
    assert.deepEqual(await seats.remove({ subjectId: alice, id: made.id }), { removed: false });
    assert.equal((await seatsRepo.add({ productId, id: id('fs.', 'x'), subjectId: bob, stage: STAGE, video: 'another0001', title: '', song: '', gap: 0, own: false, waiting: 9, most: 1 })).full, true);
    await communityRepo.blockOwner({ productId, blockerSubjectId: bob, blockedSubjectId: alice });
    assert.deepEqual([await seen(alice), await seen(carol)], [[], [made.id]]);
    await communityRepo.unblockOwner({ productId, blockerSubjectId: bob, blockedSubjectId: alice });
    await accounts.requestPendingDeletion({ productId, subjectId: bob, subjectHash: subjectHash(bob) });
    assert.deepEqual(await seen(carol), []);
    await accounts.cancelPendingDeletion({ productId, subjectHash: subjectHash(bob) });
    const reported = await seats.report({ subjectId: alice, id: made.id, body: { why: 'copy' } });
    const community = createCommunityService({ communityRepo, shareRepo: {}, workspaceRepo: {}, productId, admin, postStores: { seat: seatsRepo } });
    assert.deepEqual((await community.reports(ops)).find(row => row.id === reported.id).post, { missing: false, text: '왼쪽 자리 · 노래', stage: 'stage000001', video: 'fancam00001', gap: 1.25 });
    assert.equal((await community.moderate(ops, reported.id, { status: 'resolved', visibility: 'hidden' })).hidden, true);
    assert.deepEqual(await seen(carol), []);
    const at = new Date().toISOString();
    assert.equal((await seatsRepo.setHidden({ productId, id: made.id, hidden: false, at })).changed, true);
    assert.equal((await seatsRepo.setHidden({ productId, id: made.id, hidden: true, at, text: '다른 글' })).changed, false);
    assert.equal((await seatsRepo.setHidden({ productId, id: made.id, hidden: true, at, text: '왼쪽 자리 · 노래' })).changed, true);
    for (const work of [() => picks.vote({ subjectId: nobody, body: { what: 'a', on: true } }), () => asks.add({ subjectId: nobody, body: { kind: 'open', what: '노래' } }), () => seat(nobody, 'another0002')]) await assert.rejects(work, isCode(409, 'workspace_required'));

    const left = await leave(bob);
    assert.deepEqual(TABLES.map(table => left.tables[table]), [4, 1, 1]);
    for (const table of TABLES) assert.equal((await pool.query('SELECT count(*)::int AS n FROM ' + table + ' WHERE product_id=$1 AND subject_id=$2', [productId, bob])).rows[0].n, 0, table);
    assert.equal((await picks.votes({ subjectId: alice, what: voted })).votes[voted], 1, '남의 표는 그대로다');

    await runSql(pool, rollback);
    await runSql(pool, rollback);
    assert.deepEqual([(await picks.votes({ subjectId: alice, what: 'a' })).on, (await picks.pals({ subjectId: alice })).on, (await picks.stars({ subjectId: alice })).on, (await asks.list({ subjectId: alice })).on, (await seats.list({ subjectId: alice, stage: '' })).on], Array(5).fill(false));
    await assert.rejects(() => picks.star({ subjectId: alice, body: { key: 's0', on: true } }), isCode(503, 'v5_picks_unavailable'));
    await assert.rejects(() => asks.add({ subjectId: alice, body: { kind: 'open', what: '노래' } }), isCode(503, 'v5_asks_unavailable'));
    await assert.rejects(() => seat(alice), isCode(503, 'v5_seats_unavailable'));
    assert.equal((await leave(alice)).deleted, true, '표가 없어도 탈퇴는 끝난다');
  } finally {
    await runSql(pool, migration);
    for (const table of ['lovetree_community_member_sanctions', 'lovetree_community_moderation_audit', 'lovetree_community_reports', 'lovetree_community_blocks', 'lovetree_viewer_hides', 'lovetree_account_delete_pending', 'lovetree_workspaces', 'lovetree_account_deletions']) await pool.query('DELETE FROM ' + table + ' WHERE product_id=$1', [productId]).catch(() => {});
    await pool.end();
  }
});

test('PostgreSQL: 멈춘 초는 지금 공개한 트리만 세고, 비공개 · 차단 · 정지 · 시험 계정의 것은 빠진다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 4 }), tag = newTag(), productId = 'lt-stops-' + tag, who = name => name + tag;
  try {
    await applySchema(pool);
    const workspaceRepo = createWorkspaceRepo(pool), shareRepo = createShareRepo(pool), visibilityRepo = createTreeVisibilityRepo(pool), discoverRepo = createTreeDiscoverRepo(pool);
    const communityRepo = createMomentCommunityRepo(createCommunityRepo(pool), pool), trees = {};
    for (const name of ['ann', 'ben', 'cat', 'dan', 'eve']) {
      const input = at => ({ subject: '대상', title: '제목 ' + at, note: '새면 안 되는 한마디', emotion: '설렘', url: 'https://www.youtube.com/watch?v=' + STAGE, date: '2026-12-01', startSeconds: at, endSeconds: at + 8 });
      let tree = createTree(input(30));
      for (const at of [90, 150]) tree = addMoment(tree, input(at), tree.moments[0].id);
      const subjectId = who(name), key = { productId, subjectId, treeId: tree.id };
      await workspaceRepo.commit({ productId, subjectId, doc: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed', requestHash: 'a'.repeat(64) });
      await visibilityRepo.set({ ...key, visibility: 'public' });
      await discoverRepo.set({ ...key, discover: true });
      await shareRepo.create({ ...key, shareId: (name + productId.replace(/[^a-z0-9]/g, '')).padEnd(28, 'x').slice(0, 40), entryMomentId: tree.moments[0].id, view: 'book', momentCount: 3 });
      trees[name] = key;
    }
    await createStageIndexRepo(pool).reconcile({ productId });
    const ask = async (subjectId = null) => (await createV5StopsService({ repo: createV5StopsRepo(pool), communityRepo, productId }).stops({ subjectId, videos: STAGE })).spots;
    assert.deepEqual(await ask(), [{ at: 30, n: 5 }, { at: 90, n: 5 }, { at: 150, n: 5 }]);
    await visibilityRepo.set({ ...trees.ann, visibility: 'private' });
    assert.equal((await ask())[0].n, 4, '비공개');
    await pool.query("INSERT INTO lovetree_community_member_sanctions(product_id,subject_id,kind,created_by) VALUES($1,$2,'suspend_permanent','ops')", [productId, who('ben')]);
    assert.equal((await ask())[0].n, 3, '정지');
    await pool.query("INSERT INTO lovetree_product_roles(product_id,subject_id,role) VALUES($1,$2,'tester')", [productId, who('cat')]);
    assert.equal((await ask())[0].n, 2, '시험 계정');
    await communityRepo.blockOwner({ productId, blockerSubjectId: who('dan'), blockedSubjectId: who('eve') });
    assert.deepEqual([(await ask(who('eve')))[0].n, (await ask())[0].n], [1, 2], '차단한 사이에서만 빠진다');
  } finally {
    for (const table of ['lovetree_community_member_sanctions', 'lovetree_community_blocks', 'lovetree_product_roles', 'lovetree_stage_moments', 'lovetree_stages', 'lovetree_shares', 'lovetree_tree_discover', 'lovetree_tree_visibility', 'lovetree_workspaces']) await pool.query('DELETE FROM ' + table + ' WHERE product_id=$1', [productId]).catch(() => {});
    await pool.end();
  }
});
