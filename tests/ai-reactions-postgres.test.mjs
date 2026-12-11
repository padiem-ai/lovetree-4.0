// #2249: AI 반응 받는 범위(scope 칸)와 종류별 숨김을 실제 PostgreSQL에서 확인한다.
// 메모리 저장소 시험(tests/ai-reactions-2246.test.mjs)과 같은 규칙을 SQL로 본다. DB가 없으면 건너뛴다.
// PostgreSQL 시험 파일이 이미 1,000줄을 넘어 이 주제만 따로 둔다(CI는 tests/*-postgres.test.mjs 전체를 돌린다).
import test from 'node:test';
import assert from 'node:assert/strict';
import {applySchema, createPool} from '../server/db/postgres.js';
import {createCommunityRepo} from '../server/db/community-postgres.js';
import {createMomentCommunityRepo} from '../server/db/moment-community-postgres.js';
import {createMyNewsRepo} from '../server/db/my-news-postgres.js';
import {assertIsolatedTestDatabase} from '../server/testing/isolated-test-database.js';

const DATABASE_URL = process.env.LOVETREE_TEST_DATABASE_URL ?? '', skip = DATABASE_URL ? false : 'isolated PostgreSQL unavailable';
const suffix = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);

test('#2249 PostgreSQL: 범위 칸 저장·집계와 공감·담기·댓글·소식 줄의 종류별 숨김', {skip}, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, {max: 3});
  try {
    await applySchema(pool);
    const community = createCommunityRepo(pool), moments = createMomentCommunityRepo(community, pool), news = createMyNewsRepo(moments, pool);
    const tag = suffix(), productId = 'lt-' + tag, owner = 'owner-' + tag, ai = 'ai-' + tag, human = 'human-' + tag;
    const shareId = ('s' + tag).padEnd(24, 'x').slice(0, 24), momentId = 'moment';

    // 설정: 행이 없으면 받음·모두 받기, 바뀐 칸만 보내도 되고, 허용 밖 값은 CHECK가 막는다.
    assert.deepEqual(await community.getAiReactionSettings({productId, subjectId: owner}), {receiveAi: true, scope: 'all'});
    assert.deepEqual(await community.setAiReactionSettings({productId, subjectId: owner, scope: 'no_comments'}), {receiveAi: true, scope: 'no_comments'});
    assert.deepEqual(await community.setAiReactionSettings({productId, subjectId: owner, receiveAi: false}), {receiveAi: false, scope: 'no_comments'}, '받기만 바꿔도 범위는 남는다');
    assert.deepEqual(await community.getAiReactionSettings({productId, subjectId: owner}), {receiveAi: false, scope: 'no_comments'});
    await assert.rejects(() => pool.query(`UPDATE lovetree_ai_reaction_prefs SET scope='comments_only' WHERE product_id=$1`, [productId]), error => error.code === '23514');
    await community.setAiReactionSettings({productId, subjectId: 'other-' + tag, receiveAi: false});
    assert.deepEqual(await community.aiReactionPrefCounts({productId}), {on: 0, off: 2, noComments: 0});
    await community.setAiReactionSettings({productId, subjectId: owner, receiveAi: true});
    assert.deepEqual(await community.aiReactionPrefCounts({productId}), {on: 1, off: 1, noComments: 1});

    // 공유 한 건과 AI·사람의 공감·담기·댓글(트리·순간 모두).
    await pool.query(`INSERT INTO lovetree_shares(product_id,share_id,subject_id,tree_id,entry_moment_id,initial_view,discoverable,moment_count) VALUES($1,$2,$3,'tree',$4,'book',true,3)`, [productId, shareId, owner, momentId]);
    await pool.query(`INSERT INTO lovetree_tree_discover(product_id,subject_id,tree_id,discover) VALUES($1,$2,'tree',true)`, [productId, owner]);
    await pool.query(`INSERT INTO lovetree_tree_visibility(product_id,subject_id,tree_id,visibility) VALUES($1,$2,'tree','public')`, [productId, owner]);
    await pool.query(`INSERT INTO lovetree_product_roles(product_id,subject_id,role) VALUES($1,$2,'ai_customer')`, [productId, ai]);
    for (const subjectId of [ai, human]) {
      await community.setReaction({productId, shareId, subjectId, enabled: true});
      await community.setFavorite({productId, shareId, subjectId, enabled: true});
      await community.createComment({productId, commentId: 'c-' + subjectId, shareId, subjectId, body: '댓글 ' + subjectId, clientKey: 'key-c-' + subjectId});
      await moments.setMomentReaction({productId, shareId, momentId, subjectId, enabled: true});
      await moments.createMomentComment({productId, commentId: 'm-' + subjectId, shareId, momentId, subjectId, body: '순간 ' + subjectId, clientKey: 'key-m-' + subjectId});
    }
    const counts = stats => [stats.hearts, stats.favorites, stats.comments];
    const treeStats = hideAi => community.stats({productId, shareId, viewerSubjectId: null, hideAi});
    assert.deepEqual(counts(await treeStats(false)), [2, 2, 2]);
    assert.deepEqual(counts(await treeStats({comments: true})), [2, 2, 1], '댓글만 막으면 AI 댓글만 빠진다');
    assert.deepEqual(counts(await treeStats({reactions: true, favorites: true})), [1, 1, 2], '공감·담기만 막으면 AI 댓글은 남는다');
    assert.deepEqual(counts(await treeStats(true)), [1, 1, 1], 'true는 세 종류 모두(옛 호출)');
    assert.equal((await treeStats({comments: true})).reactions.heart, 2);
    assert.equal((await treeStats({reactions: true})).reactions.heart, 1);
    const bodies = hideAi => community.listComments({productId, shareId, limit: 50, hideAi}).then(rows => rows.map(row => row.body).sort());
    assert.deepEqual(await bodies(false), ['댓글 ' + ai, '댓글 ' + human].sort());
    assert.deepEqual(await bodies({comments: true}), ['댓글 ' + human]);
    assert.deepEqual(await bodies({reactions: true, favorites: true}), ['댓글 ' + ai, '댓글 ' + human].sort());

    // 순간: 공감(aiHearts)과 댓글을 따로 거른다.
    const momentStats = async hideAi => moments.momentStats({productId, shareId, momentId, viewerSubjectId: null, hideAi});
    const plain = await momentStats(false);
    assert.deepEqual([plain.hearts, plain.aiHearts, plain.comments], [2, 1, 2]);
    const noComments = await momentStats({comments: true});
    assert.deepEqual([noComments.hearts, noComments.aiHearts, noComments.comments], [2, 1, 1]);
    const noHearts = await momentStats({reactions: true});
    assert.deepEqual([noHearts.hearts, noHearts.aiHearts, noHearts.comments], [1, 0, 2]);
    const momentBodies = hideAi => moments.listMomentComments({productId, shareId, momentId, limit: 50, hideAi}).then(rows => rows.map(row => row.body).sort());
    assert.deepEqual(await momentBodies({comments: true}), ['순간 ' + human]);
    assert.deepEqual(await momentBodies({reactions: true}), ['순간 ' + ai, '순간 ' + human].sort());

    // 내 소식 줄: 막은 종류의 AI 몫만 줄에서 빠진다(줄 안의 사람 몫은 남는다).
    const targets = {tree: [momentId]};
    const lines = async hideAi => (await news.listMyNewsLines({productId, subjectId: owner, limit: 50, targets, hideAi}))
      .map(line => `${line.kind}/${line.targetKind}:${line.count}/${line.aiCount}`).sort();
    assert.deepEqual(await lines(false), ['comment/moment:2/1', 'comment/tree:2/1', 'favorite/tree:2/1', 'heart/moment:2/1', 'heart/tree:2/1']);
    assert.deepEqual(await lines({comments: true}), ['comment/moment:1/0', 'comment/tree:1/0', 'favorite/tree:2/1', 'heart/moment:2/1', 'heart/tree:2/1']);
    assert.deepEqual(await lines({reactions: true, favorites: true}), ['comment/moment:2/1', 'comment/tree:2/1', 'favorite/tree:1/0', 'heart/moment:1/0', 'heart/tree:1/0']);
    assert.deepEqual(await lines(true), ['comment/moment:1/0', 'comment/tree:1/0', 'favorite/tree:1/0', 'heart/moment:1/0', 'heart/tree:1/0']);

    const treeComments=await community.listComments({productId,shareId});
    assert.deepEqual(treeComments.filter(row=>row.aiTester).map(row=>row.subjectId),[ai]);
    await community.blockOwner({productId,blockerSubjectId:owner,blockedSubjectId:ai});
    assert.deepEqual((await community.listComments({productId,shareId,viewerSubjectId:owner})).map(row=>row.subjectId),[human]);
    assert.deepEqual((await moments.listMomentComments({productId,shareId,momentId,viewerSubjectId:owner})).map(row=>row.subjectId),[human]);
    const unblocked=await news.listMyNewsLines({productId,subjectId:owner,targets});
    assert.equal(unblocked.length,5);
    for(const line of unblocked)assert.deepEqual(line.actorSubjectIds,[human]);
  } finally { await pool.end(); }
});
