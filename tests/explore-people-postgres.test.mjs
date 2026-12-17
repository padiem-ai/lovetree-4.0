import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { applySchema, createPool, createWorkspaceRepo } from '../server/db/postgres.js';
import { createTree, addMoment } from '../src/domain.js';
import { createAdminRoleService } from '../server/admin-roles.js';
import { createAdminRoleRepo } from '../server/db/admin-roles-postgres.js';
import { createDiscoverListing } from '../server/db/discover-postgres.js';
import { createDiscoverProjectionRepo } from '../server/db/discover-projection-postgres.js';
import { createShareRepo } from '../server/db/shares-postgres.js';
import { createCommunityRepo } from '../server/db/community-postgres.js';
import { createFollowRepo } from '../server/db/follows-postgres.js';
import { createHandleRepo } from '../server/db/handles-postgres.js';
import { createTreeVisibilityRepo } from '../server/db/tree-visibility-postgres.js';
import { createCommunityService } from '../server/community-service.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';

// #2824 A: 사람 목록과 좁힌 목록이 색인(PostgreSQL) 경로에서도 가짜 저장소 시험(explore-people.test.mjs)과
// 같은 규칙을 지키는지 본다. 격리 시험 DB가 있을 때만 돈다.
const DATABASE_URL = process.env.LOVETREE_TEST_DATABASE_URL ?? '';
const skip = DATABASE_URL ? false : 'isolated PostgreSQL unavailable';
const suffix = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
const subject = n => 'sub_' + n.toString(16).padStart(20, '0');
const shareId = n => 'people_' + String(n).padStart(20, '0');
const handle = n => 'grower_' + String(n).padStart(2, '0');
const NOW = Date.parse('2026-12-02T00:00:00Z');
const OLD = '2026-06-01T00:00:00Z';
const VIEWER = subject(99);

function treeOf(id, artist = '별빛정원') {
  const input = { subject: '무대', title: '첫 순간', note: '', emotion: '설렘' };
  let tree = createTree(input);
  tree = addMoment(tree, { ...input, title: '둘째 순간' }, tree.moments[0].id);
  tree = addMoment(tree, { ...input, title: '셋째 순간' }, tree.moments[0].id);
  tree.moments[0].keywords = ['가수:' + artist];
  return { ...tree, id, title: '트리 ' + id };
}

// owners: [{ n, trees: [{ share, at, artist?, visibility?, discover?, count?, first? }] }]
async function seed(pool, productId, owners) {
  const workspaces = [], shares = [];
  for (const owner of owners) {
    const trees = [];
    for (const [index, spec] of owner.trees.entries()) {
      const tree = treeOf('tree-' + index, spec.artist);
      trees.push(tree);
      shares.push({ share_id: shareId(spec.share), subject_id: subject(owner.n), tree_id: tree.id, entry: tree.moments[0].id,
        at: spec.at, count: spec.count ?? 3, visibility: spec.visibility ?? 'public', discover: spec.discover ?? true,
        first: spec.first ?? OLD, status: 'active' });
    }
    workspaces.push({ subject_id: subject(owner.n), doc: { version: 1, trees } });
  }
  const data = JSON.stringify(shares);
  await pool.query(`INSERT INTO lovetree_workspaces(product_id,subject_id,doc)
    SELECT $1, subject_id,doc FROM jsonb_to_recordset($2) AS d(subject_id text,doc jsonb)`, [productId, JSON.stringify(workspaces)]);
  await pool.query(`INSERT INTO lovetree_shares(product_id,share_id,subject_id,tree_id,entry_moment_id,initial_view,created_at,moment_count,status)
    SELECT $1, share_id,subject_id,tree_id,entry,'book',at,count,status
    FROM jsonb_to_recordset($2) AS d(share_id text,subject_id text,tree_id text,entry text,at timestamptz,count int,status text)`, [productId, data]);
  await pool.query(`INSERT INTO lovetree_tree_visibility(product_id,subject_id,tree_id,visibility)
    SELECT $1,subject_id,tree_id,visibility FROM jsonb_to_recordset($2) AS d(subject_id text,tree_id text,visibility text)`, [productId, data]);
  // 소개를 켠 때(updated_at)가 '둘러보기에 처음 나온 때'다 — 새 사람 판정에 쓴다.
  await pool.query(`INSERT INTO lovetree_tree_discover(product_id,subject_id,tree_id,discover,updated_at)
    SELECT $1,subject_id,tree_id,discover,first FROM jsonb_to_recordset($2) AS d(subject_id text,tree_id text,discover boolean,first timestamptz)`, [productId, data]);
  await pool.query(`INSERT INTO lovetree_account_handles(product_id,subject_id,handle,source)
    SELECT $1,subject_id,handle,'chosen' FROM jsonb_to_recordset($2) AS d(subject_id text,handle text)`,
    [productId, JSON.stringify(owners.map(owner => ({ subject_id: subject(owner.n), handle: handle(owner.n) })))]);
}

function setup(pool, productId) {
  const now = () => NOW;
  const listing = createDiscoverListing(pool, { hasRealCustomers: true, now });
  const projection = createDiscoverProjectionRepo(pool, { onCommitted: listing.invalidateCounts });
  const admin = createAdminRoleService({ productId, store: createAdminRoleRepo(pool, { discoverProjection: projection }) });
  const communityRepo = createCommunityRepo(pool, { hasRealCustomers: true, discoverProjection: projection });
  const service = createCommunityService({ productId, admin, handleRepo: createHandleRepo(pool), workspaceRepo: createWorkspaceRepo(pool),
    shareRepo: createShareRepo(pool), communityRepo, visibilityRepo: createTreeVisibilityRepo(pool), now,
    discoverListing: listing, followRepo: createFollowRepo(pool) });
  return { projection, communityRepo, service };
}

const handlesOf = page => page.items.map(item => item.owner.handle);
const one = (n, at, extra = {}) => ({ n, trees: [{ share: n, at, ...extra }] });

test('#2824 사람 목록 SQL: 사람당 한 장·공개 규칙·새 사람 자리·인기순 대표·팔로우 범위가 색인 경로에서도 지켜진다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 3 });
  const productId = 'people-' + suffix();
  try {
    await applySchema(pool);
    const { projection, communityRepo, service } = setup(pool, productId);
    await seed(pool, productId, [
      { n: 1, trees: [{ share: 101, at: '2026-10-01T00:00:00Z' }, { share: 102, at: '2026-11-01T00:00:00Z' }] },
      one(2, '2026-11-02T00:00:00Z'),
      one(3, '2026-10-15T00:00:00Z', { first: '2026-11-25T00:00:00Z' }), // 새 사람(14일 안에 처음 나옴)
      one(4, '2026-11-20T00:00:00Z', { visibility: 'private' }),
      one(5, '2026-11-20T00:00:00Z', { discover: false }),
      one(6, '2026-11-20T00:00:00Z', { count: 1 }),
      one(7, '2026-11-20T00:00:00Z'), // 시험 계정
      one(8, '2026-11-20T00:00:00Z'), // 정지
      one(9, '2026-11-20T00:00:00Z'), // 탈퇴 대기
      one(10, '2026-10-10T00:00:00Z'), // 보는 사람이 차단
      one(11, '2026-10-09T00:00:00Z'), // 보는 사람을 차단
      one(12, '2026-11-20T00:00:00Z'), // 운영 숨김
      one(13, '2026-10-08T00:00:00Z'), // AI 명예회원
      one(14, '2026-10-07T00:00:00Z') // 보는 사람이 가린 사람
    ]);
    await pool.query(`INSERT INTO lovetree_product_roles(product_id,subject_id,role) VALUES($1,$2,'tester'),($1,$3,'ai_customer')`,
      [productId, subject(7), subject(13)]);
    await pool.query(`INSERT INTO lovetree_community_member_sanctions(product_id,subject_id,kind,reason,ends_at,created_by)
      VALUES($1,$2,'suspend','시험',now()+interval '30 days','admin')`, [productId, subject(8)]);
    await pool.query(`INSERT INTO lovetree_account_delete_pending(product_id,subject_id,subject_hash) VALUES($1,$2,$3)`,
      [productId, subject(9), createHash('sha256').update(subject(9)).digest('hex')]);
    await pool.query(`INSERT INTO lovetree_community_hidden_shares(product_id,share_id,hidden_by) VALUES($1,$2,'admin')`,
      [productId, shareId(12)]);
    await pool.query(`INSERT INTO lovetree_community_votes(product_id,target_kind,target_id,subject_id,voted_at)
      VALUES($1,'tree',$2,$4,'2026-12-01'),($1,'tree',$2,$5,'2026-12-01'),($1,'tree',$3,$4,'2026-12-01')`,
      [productId, shareId(101), shareId(2), VIEWER, subject(98)]);
    await communityRepo.blockOwner({ productId, blockerSubjectId: VIEWER, blockedSubjectId: subject(10) });
    await communityRepo.blockOwner({ productId, blockerSubjectId: subject(11), blockedSubjectId: VIEWER });
    await projection.backfill({ productId, apply: true });

    // 로그아웃: 새 사람이 첫 자리, 나머지는 최근 활동순. 숨겨야 할 일곱 사람(4~9, 12)은 없다.
    const guest = await service.people({});
    assert.deepEqual(handlesOf(guest), [3, 2, 1, 10, 11, 13, 14].map(handle));
    assert.deepEqual(guest.counts, { people: 7 });
    assert.equal(guest.nextCursor, null);
    assert.deepEqual(guest.items.map(item => item.fresh), [true, false, false, false, false, false, false]);
    const first = guest.items[2];
    assert.equal(first.treeCount, 2);
    assert.equal(first.card.shareId, shareId(102), '대표 = 가장 최근 활동한 트리');
    assert.equal(guest.items[5].owner.aiTester, true);
    for (const item of guest.items) {
      assert.deepEqual(Object.keys(item).sort(), ['bio', 'card', 'fresh', 'lastActivityAt', 'owner', 'representative', 'treeCount']);
      assert.deepEqual(Object.keys(item.owner).sort(), ['aiTester', 'handle']);
      assert.equal(item.bio, null);
      assert.equal(item.card.owner.handle, item.owner.handle);
    }
    assert.equal(JSON.stringify(guest).includes('sub_'), false, '내부 계정 번호가 응답에 없다');

    // 쪽 넘기기: 같은 사람이 다시 나오지 않는다.
    const pageOne = await service.people({ limit: 3 });
    const pageTwo = await service.people({ limit: 3, cursor: pageOne.nextCursor });
    const pageThree = await service.people({ limit: 3, cursor: pageTwo.nextCursor });
    assert.deepEqual([...handlesOf(pageOne), ...handlesOf(pageTwo), ...handlesOf(pageThree)], handlesOf(guest));
    assert.equal(pageThree.nextCursor, null);

    // 인기순: 이번 주 표가 가장 많은 트리가 대표. AI 명예회원은 순위에서 빠진다(실고객 운영 설정).
    const popular = await service.people({ sort: 'popular' });
    assert.deepEqual(handlesOf(popular), [1, 2, 3, 10, 11, 14].map(handle));
    assert.equal(popular.items[0].card.shareId, shareId(101));
    assert.equal(popular.items.some(item => item.fresh), false);

    // 보는 사람: 서로 차단, 내가 가린 사람·트리는 그 사람에게만 빠진다.
    await communityRepo.upsertViewerHide({ productId, subjectId: VIEWER, kind: 'owner', itemId: handle(14), title: '', hiddenAt: new Date(NOW).toISOString() });
    await communityRepo.upsertViewerHide({ productId, subjectId: VIEWER, kind: 'tree', itemId: shareId(102), title: '', hiddenAt: new Date(NOW).toISOString() });
    const mine = await service.people({ viewerSubjectId: VIEWER });
    assert.deepEqual(handlesOf(mine), [3, 2, 13, 1].map(handle), '가린 트리를 뺀 최근 활동순');
    assert.equal(mine.items[3].card.shareId, shareId(101), '내가 가린 트리는 대표가 되지 않는다');
    assert.equal(mine.items[3].treeCount, 1);
    assert.deepEqual(mine.items.map(item => item.following), [false, false, false, false]);

    // 팔로우 범위: 로그인한 사람의 팔로우만, 사람당 한 장.
    assert.deepEqual(await service.people({ followOnly: true }), { items: [], nextCursor: null, counts: { people: 0 } });
    assert.deepEqual((await service.people({ viewerSubjectId: VIEWER, followOnly: true })).items, []);
    await service.followHandle(VIEWER, handle(1));
    await service.followHandle(VIEWER, handle(3));
    const follow = await service.people({ viewerSubjectId: VIEWER, followOnly: true });
    assert.deepEqual(handlesOf(follow).sort(), [1, 3].map(handle));
    assert.deepEqual(follow.items.map(item => [item.following, item.fresh]), [[true, false], [true, false]]);
    const flagged = await service.people({ viewerSubjectId: VIEWER });
    assert.deepEqual(flagged.items.map(item => item.following), [true, false, false, true]);
  } finally { await pool.end(); }
});

test('#2824 좁힌 목록 SQL: 가수로 좁히면 트리 단위 그대로이고 같은 사람은 연달아 2장까지, 넘친 카드는 뒤로 미룬다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 3 });
  const productId = 'people-narrow-' + suffix();
  const artist = '좁힌가수';
  try {
    await applySchema(pool);
    const { projection, service } = setup(pool, productId);
    await seed(pool, productId, [
      { n: 30, trees: [1, 2, 3, 4].map(i => ({ share: 300 + i, at: `2026-11-${String(20 - i).padStart(2, '0')}T00:00:00Z`, artist })) },
      one(31, '2026-11-06T00:00:00Z', { artist }),
      one(32, '2026-11-05T00:00:00Z', { artist }),
      one(33, '2026-11-04T00:00:00Z', { artist }),
      one(34, '2026-11-25T00:00:00Z')
    ]);
    await projection.backfill({ productId, apply: true });
    const page = await service.discover({ artistGroup: artist });
    const owners = page.items.map(item => item.owner.handle);
    assert.equal(page.totalVisible, 7);
    assert.equal(page.nextCursor, null);
    assert.deepEqual(owners.slice(0, 4), [30, 30, 31, 30].map(handle), '셋째 장은 다른 사람에게 양보한다');
    assert.deepEqual([...owners].sort(), [30, 30, 30, 30, 31, 32, 33].map(handle), '넘친 카드도 빠지지 않는다');
    assert.equal(new Set(page.items.map(item => item.shareId)).size, 7);
    // 쪽을 나눠 읽어도 모두 한 번씩 나온다.
    const seen = [];
    let cursor = '';
    for (let guard = 0; guard < 8; guard++) {
      const part = await service.discover({ artistGroup: artist, limit: 3, cursor });
      seen.push(...part.items.map(item => item.shareId));
      cursor = part.nextCursor;
      if (!cursor) break;
    }
    assert.equal(seen.length, 7);
    assert.equal(new Set(seen).size, 7);
    // 필터 없는 목록은 그대로 최근 활동순이다.
    const plain = await service.discover({});
    assert.deepEqual(plain.items.slice(0, 5).map(item => item.owner.handle), [34, 30, 30, 30, 30].map(handle));
  } finally { await pool.end(); }
});
