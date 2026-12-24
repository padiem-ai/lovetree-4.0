// #3192: 메모 링크의 열쇠와, SQL 이 만드는 공개 요약(둘러보기 · 찾기 글 · 무대)에 메모에서 옮겨 간 글이 없는지 실제 PostgreSQL 로 본다.
// CI 의 tests/*-postgres.test.mjs 에서 돈다. 연결 문자열이 없으면 건너뛴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { applySchema, createPool, createWorkspaceRepo } from '../server/db/postgres.js';
import { createShareRepo } from '../server/db/shares-postgres.js';
import { createCommunityRepo } from '../server/db/community-postgres.js';
import { createTreeVisibilityRepo } from '../server/db/tree-visibility-postgres.js';
import { createTreeDiscoverRepo } from '../server/db/tree-discover-postgres.js';
import { createDiscoverProjectionRepo } from '../server/db/discover-projection-postgres.js';
import { createStageIndexRepo } from '../server/db/stage-index-postgres.js';
import { visibleStageMomentsSql } from '../server/db/stage-visibility-sql.js';
import { createV5TreeExtrasRepo } from '../server/db/v5-tree-extras-postgres.js';
import { createV5ShareStateRepo } from '../server/db/v5-share-state-postgres.js';
import { createV5TreeExtrasService } from '../server/v5-tree-extras-service.js';
import { createV5ShareStateService } from '../server/v5-share-state-service.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { openWorkspaceRepo } from '../server/memo-heads.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';
import { createTree, addMoment } from '../src/domain.js';

const DATABASE_URL = process.env.LOVETREE_TEST_DATABASE_URL ?? '', skip = DATABASE_URL ? false : 'isolated PostgreSQL unavailable';
const HEAD = '비밀머리말이야', TITLE = '비밀제목이야', URL_OF = 'https://youtu.be/dQw4w9WgXcQ';

test('#3192 PostgreSQL: 메모를 적으면 저장해 둔 공개 요약과 무대에서도 옮겨 간 글이 빠지고, 링크의 열쇠는 하나로 남는다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 4 });
  try {
    await applySchema(pool);
    const productId = 'memo-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), subjectId = 'owner';
    const repo = createWorkspaceRepo(pool), shareRepo = createShareRepo(pool), visibilityRepo = createTreeVisibilityRepo(pool), discoverRepo = createTreeDiscoverRepo(pool);
    const extrasRepo = createV5TreeExtrasRepo(pool), stateRepo = createV5ShareStateRepo(pool), projection = createDiscoverProjectionRepo(pool), stages = createStageIndexRepo(pool);
    const input = { subject: '공개 대상', title: '공개 제목', note: '공개 한마디', emotion: '설렘', url: URL_OF, date: '2026-12-01' };
    let tree = createTree(input);
    tree = addMoment(tree, { ...input, note: HEAD }, tree.moments[0].id);
    tree = addMoment(tree, { ...input, title: TITLE, note: '' }, tree.moments[0].id);
    tree = { ...tree, title: '공개 트리' };
    const ids = tree.moments.map((m) => m.id);
    await createWorkspaceService({ repo, productId }).write({ productId, subjectId }, { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed' });
    const shareId = ('m' + productId.replace(/[^a-z0-9]/g, '')).padEnd(24, 'x').slice(0, 40);
    await shareRepo.create({ productId, subjectId, shareId, treeId: tree.id, entryMomentId: ids[0], view: 'book', momentCount: 3 });
    await visibilityRepo.set({ productId, subjectId, treeId: tree.id, visibility: 'public' });
    await discoverRepo.set({ productId, subjectId, treeId: tree.id, discover: true });
    const extras = createV5TreeExtrasService({ repo: extrasRepo, workspaceRepo: repo, shareRepo, visibilityRepo, shareStateRepo: stateRepo, productId,
      onMemoHeads: ({ subjectId: who, treeId }) => projection.refreshSubject({ productId, subjectId: who, treeId }) });
    const kept = async () => {
      const { rows } = await pool.query('SELECT card_json::text AS card, search_text FROM lovetree_discover_projection WHERE product_id=$1 AND subject_id=$2', [productId, subjectId]);
      assert.equal(rows.length, 1);
      return rows[0].card + rows[0].search_text;
    };
    const stageTitles = async () => (await pool.query(`SELECT moment_id, title FROM (${visibleStageMomentsSql()}) v`, [productId, null])).rows;
    await projection.refreshSubject({ productId, subjectId });
    await stages.reconcile({ productId, subjectId });
    assert.equal((await kept()).includes(HEAD), true, '메모가 없으면 한마디는 공개한 글이다');
    assert.equal((await stageTitles()).some((row) => row.title === TITLE), true);

    await extras.write({ subjectId, body: { treeId: tree.id, extras: { moments: { [ids[1]]: { memo: HEAD + '. 이어지는 글' }, [ids[2]]: { memo: TITLE + '\n다음 줄' } } } } });
    assert.equal((await kept()).includes(HEAD), false, '메모를 적으면 저장해 둔 요약을 다시 만든다');
    assert.equal((await kept()).includes(TITLE), false);
    assert.equal((await stageTitles()).length, 3);
    assert.equal((await stageTitles()).some((row) => row.title === TITLE), false, '무대 제목');
    const open = openWorkspaceRepo(repo, extrasRepo);
    for (const doc of [(await open.load({ productId, subjectId })).doc, (await open.loadMany({ productId, subjectIds: [subjectId, 'nobody'] })).get(subjectId).doc]) assert.equal(/비밀/.test(JSON.stringify(doc)), false);
    assert.equal(/비밀머리말/.test(JSON.stringify((await repo.load({ productId, subjectId })).doc)), true, '저장한 기록은 그대로다');

    // 두 화면이 함께 담아도 열쇠는 하나고, 모양만 고쳐 저장해도 남는다.
    const states = createV5ShareStateService({ repo: stateRepo, workspaceRepo: repo, shareRepo, visibilityRepo, extrasRepo, productId });
    assert.equal((await stateRepo.memoShareIds({ productId, subjectId })).size, 0);
    await Promise.all([1, 2].map(() => states.write({ subjectId, body: { shareId, state: {}, memo: true } })));
    const { memoKey } = (await states.readPublic({ shareId, viewerSubjectId: subjectId })).shareState;
    assert.match(memoKey, /^[A-Za-z0-9_-]{43}$/);
    assert.equal((await states.write({ subjectId, body: { shareId, state: { template: 'book' } } })).shareState.memoKey, memoKey);
    assert.equal('memoKey' in (await states.readPublic({ shareId })).shareState, false);
    assert.deepEqual([...await stateRepo.memoShareIds({ productId, subjectId })], [shareId]);
    const read = async (key) => (await extras.readPublic({ shareId, memoKey: key })).extras;
    assert.match((await read(memoKey)).moments[ids[1]].memo, /비밀머리말/);
    assert.equal(/비밀/.test(JSON.stringify([await read(''), await read('x'.repeat(43))])), false);
    // 더 새 링크라도 메모를 담았으면 대표 주소로 고르지 않는다.
    const plain = 'p' + shareId.slice(1);
    await shareRepo.create({ productId, subjectId, shareId: plain, treeId: tree.id, entryMomentId: ids[0], view: 'book', momentCount: 3 });
    await pool.query("UPDATE lovetree_shares SET created_at = created_at - interval '1 day' WHERE product_id=$1 AND share_id=$2", [productId, plain]);
    assert.deepEqual((await createCommunityRepo(pool).listPublicTagShares({ productId, limit: 10 })).map((row) => row.shareId), [plain]);
    await shareRepo.revoke({ productId, subjectId, shareId });
    await assert.rejects(() => read(memoKey), (error) => error.status === 410);
  } finally { await pool.end(); }
});
