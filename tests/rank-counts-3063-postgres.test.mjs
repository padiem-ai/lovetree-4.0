// #3063 순위 집계의 실제 PostgreSQL 경로 시험. LOVETREE_TEST_DATABASE_URL 이 없으면 건너뛴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { applySchema, createPool, createWorkspaceRepo } from '../server/db/postgres.js';
import { createCommunityRepo } from '../server/db/community-postgres.js';
import { createShareRepo } from '../server/db/shares-postgres.js';
import { createTreeVisibilityRepo } from '../server/db/tree-visibility-postgres.js';
import { createHandleRepo } from '../server/db/handles-postgres.js';
import { createCommunityService } from '../server/community-service.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';
import { createTree, addMoment } from '../src/domain.js';

const url = process.env.LOVETREE_TEST_DATABASE_URL || '';
const skip = url ? false : '격리된 PostgreSQL 테스트 DB가 없어 건너뜀(LOVETREE_TEST_DATABASE_URL 없음).';
const PRODUCT_TAG = 'rank3063-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const FIXED = Date.parse('2026-11-22T15:00:00.000Z'); // 한국 시각 2026-11-23 월요일 0시
const TODAY = '2026-11-22T15:00:00.000Z';
const EDGE = '2026-11-23T15:00:00.000Z';
const WEEK = '2026-11-24T00:00:00.000Z';
const OLD = '2026-11-20T00:00:00.000Z';
const PHOTO = 'https://front.test/api/media/123e4567-e89b-42d3-a456-426614174000.jpg';

const SHORTS = 'https://www.youtube.com/shorts/abcdefghijk';
function treeOf(subject, extraCount = 1) {
  let tree = createTree({ subject, title: subject, note: '기록', emotion: '설렘', date: '2026-11-01', url: PHOTO }, TODAY);
  tree.title = subject;
  tree.moments[0].title = 'root';
  for (let i = 0; i < extraCount; i += 1) {
    tree = addMoment(tree, { title: 'extra-' + i, note: '기록', emotion: '설렘', date: '2026-11-01', url: SHORTS }, tree.moments[0].id, TODAY);
  }
  return tree;
}

test('#3063 PostgreSQL 순위 집계는 기간·제재·탈퇴 대기·차단·AI 정책을 실제 표에서 지킨다', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 4 });
  const productId = 'lt-' + PRODUCT_TAG;
  try {
    await applySchema(pool);
    const alice = 'alice-' + PRODUCT_TAG, bob = 'bob-' + PRODUCT_TAG;
    const aliceTree = treeOf(alice, 1), bobTree = treeOf(bob, 1);
    for (const [subject, tree] of [[alice, aliceTree], [bob, bobTree]]) {
      await pool.query('INSERT INTO lovetree_workspaces(product_id,subject_id,doc) VALUES($1,$2,$3)',
        [productId, subject, { version: 1, trees: [tree] }]);
    }
    const shareRepo = createShareRepo(pool), handles = createHandleRepo(pool);
    const shareA = 'a'.repeat(24), shareB = 'b'.repeat(24);
    for (const [subject, tree, shareId] of [[alice, aliceTree, shareA], [bob, bobTree, shareB]]) {
      await shareRepo.create({ productId, subjectId: subject, shareId, treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', momentCount: tree.moments.length });
      await createTreeVisibilityRepo(pool).set({ productId, subjectId: subject, treeId: tree.id, visibility: 'public' });
      await pool.query('INSERT INTO lovetree_tree_discover(product_id,subject_id,tree_id,discover) VALUES($1,$2,$3,true)', [productId, subject, tree.id]);
    }
    await handles.create({ productId, subjectId: alice, handle: 'alice_pg', source: 'chosen' });
    await handles.create({ productId, subjectId: bob, handle: 'bob_pg', source: 'chosen' });

    const m0 = aliceTree.moments[0].id, m1 = aliceTree.moments[1].id, b0 = bobTree.moments[0].id;
    // AI 고객·시험 계정 역할, 정지·탈퇴 대기 회원.
    for (const [subject, role] of [['ai-voter-' + PRODUCT_TAG, 'ai_customer'], ['tester-voter-' + PRODUCT_TAG, 'tester']]) {
      await pool.query('INSERT INTO lovetree_product_roles(product_id,subject_id,role) VALUES($1,$2,$3)', [productId, subject, role]);
    }
    for (const subject of ['stopper-' + PRODUCT_TAG, 'leaver-' + PRODUCT_TAG]) {
      await pool.query('INSERT INTO lovetree_community_member_sanctions(product_id,subject_id,kind,created_by) VALUES($1,$2,$3,$4)',
        [productId, subject, subject.startsWith('stopper') ? 'suspend' : 'lift', 'admin']);
    }
    await pool.query('INSERT INTO lovetree_account_delete_pending(product_id,subject_id,subject_hash) VALUES($1,$2,$3)',
      [productId, 'leaver-' + PRODUCT_TAG, 'f'.repeat(64)]);

    const reaction = (shareId, momentId, subjectId, at) => pool.query(
      `INSERT INTO lovetree_community_reactions(product_id,share_id,subject_id,kind,target_kind,moment_id,created_at)
       VALUES($1,$2,$3,'heart','moment',$4,$5)`, [productId, shareId, subjectId, momentId, at]);
    await reaction(shareA, m0, 'r1-' + PRODUCT_TAG, TODAY);
    await reaction(shareA, m0, 'r2-' + PRODUCT_TAG, TODAY);
    await reaction(shareA, m0, 'ai-voter-' + PRODUCT_TAG, TODAY);
    await reaction(shareA, m0, 'tester-voter-' + PRODUCT_TAG, TODAY);
    await reaction(shareA, m0, 'stopper-' + PRODUCT_TAG, TODAY);
    await reaction(shareA, m0, 'leaver-' + PRODUCT_TAG, TODAY);
    await reaction(shareA, m0, 'old-' + PRODUCT_TAG, OLD);
    await reaction(shareA, m1, 'r3-' + PRODUCT_TAG, TODAY);
    await reaction(shareB, b0, 'b1-' + PRODUCT_TAG, TODAY);

    const vote = (targetId, subjectId, at, counted = true) => pool.query(
      `INSERT INTO lovetree_community_votes(product_id,target_kind,target_id,subject_id,voted_at,counted)
       VALUES($1,'tree',$2,$3,$4,$5)`, [productId, targetId, subjectId, at, counted]);
    await vote(shareA, 'v1-' + PRODUCT_TAG, TODAY);
    await vote(shareA, 'v2-' + PRODUCT_TAG, TODAY);
    await vote(shareA, 'ai-voter-' + PRODUCT_TAG, TODAY);
    await vote(shareA, 'stopper-' + PRODUCT_TAG, TODAY);
    await vote(shareA, 'leaver-' + PRODUCT_TAG, TODAY);
    await vote(shareA, 'old-vote-' + PRODUCT_TAG, OLD);
    await vote(shareA, 'young-' + PRODUCT_TAG, TODAY, false);
    await vote(shareB, 'v3-' + PRODUCT_TAG, TODAY);

    const follow = (follower, followee, at) => pool.query(
      `INSERT INTO lovetree_community_follows(product_id,follower_subject_id,followee_subject_id,created_at)
       VALUES($1,$2,$3,$4)`, [productId, follower, followee, at]);
    await follow('f1-' + PRODUCT_TAG, alice, TODAY);
    await follow('f2-' + PRODUCT_TAG, alice, TODAY);
    await follow('ai-voter-' + PRODUCT_TAG, alice, TODAY);
    await follow('stopper-' + PRODUCT_TAG, alice, TODAY);
    await follow('leaver-' + PRODUCT_TAG, alice, TODAY);
    await follow('blocked-' + PRODUCT_TAG, alice, TODAY);
    await pool.query('INSERT INTO lovetree_community_blocks(product_id,blocker_subject_id,blocked_subject_id) VALUES($1,$2,$3)',
      [productId, 'blocked-' + PRODUCT_TAG, alice]);
    await follow('week-' + PRODUCT_TAG, alice, WEEK);
    await follow('old-' + PRODUCT_TAG, alice, OLD);
    await follow('f3-' + PRODUCT_TAG, bob, TODAY);
    // #3135: 팔로워는 팔로워 목록과 같은 사람만 센다 — 공개 아이디가 있어야 하고 시험 계정은 세지 않는다.
    // 시험 계정(tester-voter)은 공개 아이디가 있어도 빠지고, bare 는 공개 아이디가 없어 빠진다.
    await follow('tester-voter-' + PRODUCT_TAG, alice, TODAY);
    await follow('bare-' + PRODUCT_TAG, alice, TODAY);
    for (const [who, handle] of [['f1', 'fan_one_pg'], ['f2', 'fan_two_pg'], ['f3', 'fan_three_pg'], ['ai-voter', 'fan_ai_pg'], ['tester-voter', 'fan_test_pg'], ['stopper', 'fan_stop_pg'], ['leaver', 'fan_leave_pg'], ['blocked', 'fan_block_pg'], ['week', 'fan_week_pg'], ['old', 'fan_old_pg']]) {
      await handles.create({ productId, subjectId: who + '-' + PRODUCT_TAG, handle, source: 'chosen' });
    }

    // 저장소 합계 직접 확인 — AI 고객은 운영 플래그가 켜졌을 때만 뺀다(마음과 표에서 시험 계정은 표 정책대로 남는다).
    const repo = createCommunityRepo(pool, { hasRealCustomers: false });
    const flaggedRepo = createCommunityRepo(pool, { hasRealCustomers: true });
    const today = { since: TODAY, until: EDGE };
    const hearts = await repo.rankMomentHearts({ productId, ...today });
    const heart = (rows, shareId, momentId) => rows.find(row => row.shareId === shareId && row.momentId === momentId)?.hearts || 0;
    assert.equal(heart(hearts, shareA, m0), 4, '시험 계정 몫은 남고 정지·탈퇴 대기·어제·AI 제외 전 몫은 빠진다');
    assert.equal(heart(hearts, shareA, m1), 1);
    assert.equal(heart(hearts, shareB, b0), 1);
    assert.equal(heart(await flaggedRepo.rankMomentHearts({ productId, ...today }), shareA, m0), 3, 'AI 고객 몫은 운영 플래그에서 빠진다');
    assert.equal(heart(await repo.rankMomentHearts({ productId }), shareA, m0), 5, '전체 기간은 어제 마음까지 센다');
    const votes = await repo.rankTreeVotes({ productId, ...today });
    assert.equal(votes.find(row => row.shareId === shareA)?.votes, 3);
    assert.equal(votes.find(row => row.shareId === shareB)?.votes, 1);
    assert.equal((await flaggedRepo.rankTreeVotes({ productId, ...today })).find(row => row.shareId === shareA)?.votes, 2);
    const follows = await repo.rankFollowCounts({ productId, ...today });
    assert.equal(follows.find(row => row.subjectId === alice)?.followers, 3, '차단·정지·탈퇴 대기 팔로워와 시험 계정·공개 아이디 없는 팔로워는 빠진다');
    assert.equal(follows.find(row => row.subjectId === bob)?.followers, 1);
    assert.equal((await flaggedRepo.rankFollowCounts({ productId, ...today })).find(row => row.subjectId === alice)?.followers, 2);
    assert.equal((await repo.rankFollowCounts({ productId, since: WEEK, until: '2026-11-29T15:00:00.000Z' })).find(row => row.subjectId === alice)?.followers, 1);
    // 보는 사람이 차단한 경우와 보는 사람이 차단당한 경우 모두 그 팔로워를 뺀다.
    await pool.query('INSERT INTO lovetree_community_blocks(product_id,blocker_subject_id,blocked_subject_id) VALUES($1,$2,$3)',
      [productId, 'viewer-blocker-' + PRODUCT_TAG, 'f1-' + PRODUCT_TAG]);
    await pool.query('INSERT INTO lovetree_community_blocks(product_id,blocker_subject_id,blocked_subject_id) VALUES($1,$2,$3)',
      [productId, 'f2-' + PRODUCT_TAG, 'viewer-blocked-' + PRODUCT_TAG]);
    assert.equal((await repo.rankFollowCounts({ productId, ...today, viewerSubjectId: 'viewer-blocker-' + PRODUCT_TAG })).find(row => row.subjectId === alice)?.followers, 2, '보는 사람이 차단한 팔로워는 뺀다');
    assert.equal((await repo.rankFollowCounts({ productId, ...today, viewerSubjectId: 'viewer-blocked-' + PRODUCT_TAG })).find(row => row.subjectId === alice)?.followers, 2, '보는 사람을 차단한 팔로워도 뺀다');

    // 서비스 경로 — 공개 목록과 같은 거름을 지나 공개 아이디만 내려 준다.
    const admin = { roleFor: async ({ subjectId }) => (await pool.query('SELECT role FROM lovetree_product_roles WHERE product_id=$1 AND subject_id=$2', [productId, subjectId])).rows[0]?.role || null };
    const service = createCommunityService({
      productId, communityRepo: repo, shareRepo, workspaceRepo: createWorkspaceRepo(pool),
      visibilityRepo: createTreeVisibilityRepo(pool), handleRepo: handles, admin, now: () => FIXED
    });
    const moments = await service.ranks({ kind: 'moments', span: 'today' });
    assert.deepEqual(moments.items.slice(0, 3), [
      { shareId: shareA, momentId: m0, hearts: 4, handle: 'alice_pg' },
      { shareId: shareA, momentId: m1, hearts: 1, handle: 'alice_pg' },
      { shareId: shareB, momentId: b0, hearts: 1, handle: 'bob_pg' }
    ]);
    assert.equal(JSON.stringify(moments).includes('subjectId'), false);
    const treeRanks = await service.ranks({ kind: 'trees', span: 'today' });
    assert.deepEqual(treeRanks.items, [{ shareId: shareA, votes: 3 }, { shareId: shareB, votes: 1 }]);
    const lovees = await service.ranks({ kind: 'lovees', span: 'today', viewerSubjectId: 'viewer-' + PRODUCT_TAG });
    assert.deepEqual(lovees.items, [
      { handle: 'alice_pg', followers: 3, trees: 1 },
      { handle: 'bob_pg', followers: 1, trees: 1 }
    ]);
    const publicMoments = await service.moments({ shareId: shareA, orientation: 'all' });
    assert.equal(publicMoments.items[0].createdAt, TODAY);
  } finally {
    await pool.end();
  }
});
