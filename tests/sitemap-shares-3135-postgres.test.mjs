// #3135 사이트맵 새 길(GET /api/community/sitemap-shares)을 격리 PostgreSQL 에서 본다.
// 빠져야 할 여덟 가지를 하나씩 넣어 둘러보기 목록과 같은 공유 번호가 나오는지, 쪽 넘김에 빠지거나 겹치는 것이 없는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTree, addMoment } from '../src/domain.js';
import { applySchema, createPool, createWorkspaceRepo } from '../server/db/postgres.js';
import { createCommunityHandler, createCommunityService } from '../server/community-service.js';
import { createCommunityRepo } from '../server/db/community-postgres.js';
import { createDiscoverListing } from '../server/db/discover-postgres.js';
import { createDiscoverProjectionRepo } from '../server/db/discover-projection-postgres.js';
import { createShareRepo } from '../server/db/shares-postgres.js';
import { createTreeVisibilityRepo } from '../server/db/tree-visibility-postgres.js';
import { createTreeDiscoverRepo } from '../server/db/tree-discover-postgres.js';
import { createHandleRepo } from '../server/db/handles-postgres.js';
import { createAdminRoleRepo } from '../server/db/admin-roles-postgres.js';
import { createAdminRoleService } from '../server/admin-roles.js';
import { createFollowRepo } from '../server/db/follows-postgres.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';

const DATABASE_URL = process.env.LOVETREE_TEST_DATABASE_URL ?? '';
const skip = DATABASE_URL ? false : 'isolated PostgreSQL unavailable';
const suffix = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
const subject = n => 'sub_' + n.toString(16).padStart(20, '0');
const shareOf = n => 'discover_' + String(n).padStart(20, '0');

function treeOf(id) {
  const input = { subject: '무대', title: '첫 순간', note: '', emotion: '설렘' };
  let tree = createTree(input);
  tree = addMoment(tree, { ...input, title: '둘째 순간' }, tree.moments[0].id);
  return { ...tree, id, title: '트리 ' + id };
}

test('#3135 새 길은 둘러보기 목록과 같은 공유 번호를 주고, 빠져야 할 여덟 가지를 하나씩 뺀다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 3 });
  const productId = 'sitemap-' + suffix();
  const at = '2026-12-02T00:00:00Z';
  try {
    await applySchema(pool);
    const listing = createDiscoverListing(pool, { hasRealCustomers: true });
    const projection = createDiscoverProjectionRepo(pool, { onCommitted: listing.invalidateCounts });
    const admin = createAdminRoleService({ productId, store: createAdminRoleRepo(pool, { discoverProjection: projection }) });
    const communityRepo = createCommunityRepo(pool, { hasRealCustomers: true, discoverProjection: projection });
    const service = createCommunityService({
      productId, admin, handleRepo: createHandleRepo(pool), workspaceRepo: createWorkspaceRepo(pool),
      shareRepo: createShareRepo(pool), communityRepo, visibilityRepo: createTreeVisibilityRepo(pool),
      discoverListing: listing, followRepo: createFollowRepo(pool)
    });
    const workspaces = [], shares = [];
    const add = (n, who, tree, extra = {}) => {
      shares.push({ share_id: shareOf(n), subject_id: who, tree_id: tree.id, entry: tree.moments[0].id, count: 2,
        visibility: 'public', discover: true, status: 'active', ...extra });
    };
    // 공개된 둘
    for (const n of [1, 2]) {
      const who = subject(n), tree = treeOf('t' + n);
      workspaces.push([who, [tree]]);
      add(n, who, tree);
    }
    const excluded = {
      private: 3, discoveroff: 4, revoked: 5, fewmoments: 6, suspended: 7, pendingdel: 8, hidden: 9, tester: 10
    };
    const byName = {};
    for (const [name, n] of Object.entries(excluded)) {
      const who = subject(n), tree = treeOf('t' + n);
      workspaces.push([who, [tree]]);
      const extra = name === 'private' ? { visibility: 'private' }
        : name === 'discoveroff' ? { discover: false }
        : name === 'revoked' ? { status: 'revoked' }
        : name === 'fewmoments' ? { count: 1 } : {};
      add(n, who, tree, extra);
      byName[name] = shareOf(n);
    }
    await pool.query(`INSERT INTO lovetree_workspaces(product_id,subject_id,doc)
      SELECT $1, subject_id, doc FROM jsonb_to_recordset($2) AS d(subject_id text, doc jsonb)`,
      [productId, JSON.stringify(workspaces.map(([subject_id, trees]) => ({ subject_id, doc: { version: 1, trees } })))]);
    await pool.query(`INSERT INTO lovetree_shares(product_id,share_id,subject_id,tree_id,entry_moment_id,initial_view,created_at,moment_count,status)
      SELECT $1, share_id, subject_id, tree_id, entry, 'book', $3, count, status
      FROM jsonb_to_recordset($2) AS d(share_id text, subject_id text, tree_id text, entry text, count int, status text)`,
      [productId, JSON.stringify(shares), at]);
    await pool.query(`INSERT INTO lovetree_tree_visibility(product_id,subject_id,tree_id,visibility)
      SELECT DISTINCT $1, subject_id, tree_id, visibility FROM jsonb_to_recordset($2) AS d(subject_id text, tree_id text, visibility text)`,
      [productId, JSON.stringify(shares)]);
    await pool.query(`INSERT INTO lovetree_tree_discover(product_id,subject_id,tree_id,discover)
      SELECT DISTINCT $1, subject_id, tree_id, discover FROM jsonb_to_recordset($2) AS d(subject_id text, tree_id text, discover boolean)`,
      [productId, JSON.stringify(shares)]);
    await pool.query(`INSERT INTO lovetree_product_roles(product_id,subject_id,role) VALUES($1,$2,'tester')`, [productId, subject(excluded.tester)]);
    // 정지: 가장 최근 제재 행. 처리 기록 표의 검사 대상이 되는 감사 행은 남기지 않고 제재 표에만 넣는다.
    await pool.query(`INSERT INTO lovetree_community_member_sanctions(product_id,subject_id,kind,reason,created_by)
      VALUES($1,$2,'suspend','시험','moderator')`, [productId, subject(excluded.suspended)]);
    await pool.query(`INSERT INTO lovetree_account_delete_pending(product_id,subject_id,subject_hash,requested_at)
      SELECT $1, $2, 'hash-' || $2, now()`, [productId, subject(excluded.pendingdel)]);
    await pool.query(`INSERT INTO lovetree_community_hidden_shares(product_id,share_id,hidden_by) VALUES($1,$2,$3)`,
      [productId, byName.hidden, 'moderator']);
    await projection.backfill({ productId, apply: true });

    const handle = createCommunityHandler({ authenticate: async () => null, service, productId });
    const response = await handle({ method: 'GET', path: '/api/community/sitemap-shares', query: new URLSearchParams({ limit: '50' }), headers: {}, body: '' });
    assert.equal(response.status, 200);
    const fromNew = response.body.items.map(item => item.shareId).sort();
    const fromDiscover = (await service.discover({ limit: 50 })).items.map(item => item.shareId).sort();
    assert.deepEqual(fromNew, fromDiscover, '새 길과 둘러보기 목록이 같은 공유 번호를 준다');
    assert.deepEqual(fromNew, [shareOf(1), shareOf(2)].sort(), '공개된 둘만 남는다');
    for (const name of Object.keys(excluded)) assert.equal(fromNew.includes(byName[name]), false, name + ' 이 빠진다');
    for (const item of response.body.items) assert.deepEqual(Object.keys(item).sort(), ['shareId', 'updatedAt']);
    assert.deepEqual(Object.keys(response.body).sort(), ['items', 'nextCursor']);

    // 쪽 넘김: limit 1 로 나눠 받아도 겹치거나 빠지지 않는다.
    const first = await handle({ method: 'GET', path: '/api/community/sitemap-shares', query: new URLSearchParams({ limit: '1' }), headers: {}, body: '' });
    assert.equal(first.body.items.length, 1);
    assert.ok(first.body.nextCursor, '다음 쪽 열쇠가 있다');
    const second = await handle({ method: 'GET', path: '/api/community/sitemap-shares', query: new URLSearchParams({ limit: '1', cursor: first.body.nextCursor }), headers: {}, body: '' });
    assert.equal(second.body.items.length, 1);
    assert.equal(second.body.nextCursor, null, '둘째 쪽에서 끝난다');
    const both = [...first.body.items, ...second.body.items].map(item => item.shareId).sort();
    assert.deepEqual(both, [shareOf(1), shareOf(2)].sort(), '겹치거나 빠지는 것이 없다');
  } finally { await pool.end(); }
});

test('#3135 나만 보는 트리를 저장해도 이 길의 답(번호·고친 때)이 저장 전과 같다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 3 });
  const productId = 'sitemap-save-' + suffix();
  const at = '2026-12-02T00:00:00Z';
  try {
    await applySchema(pool);
    const listing = createDiscoverListing(pool, { hasRealCustomers: true });
    const projection = createDiscoverProjectionRepo(pool, { onCommitted: listing.invalidateCounts });
    const owner = subject(1);
    const open = treeOf('public'), closed = treeOf('private');
    const trees = [open, closed];
    await pool.query('INSERT INTO lovetree_workspaces(product_id,subject_id,doc) VALUES($1,$2,$3)',
      [productId, owner, { version: 1, trees }]);
    await pool.query(`INSERT INTO lovetree_shares(product_id,share_id,subject_id,tree_id,entry_moment_id,initial_view,created_at,moment_count,status)
      VALUES($1,$2,$3,$4,$5,'book',$6,2,'active')`,
      [productId, shareOf(1), owner, open.id, open.moments[0].id, at]);
    await pool.query(`INSERT INTO lovetree_tree_visibility(product_id,subject_id,tree_id,visibility) VALUES
      ($1,$2,$3,'public'), ($1,$2,$4,'private')`, [productId, owner, open.id, closed.id]);
    await pool.query(`INSERT INTO lovetree_tree_discover(product_id,subject_id,tree_id,discover) VALUES($1,$2,$3,true)`,
      [productId, owner, open.id]);
    await projection.backfill({ productId, apply: true });
    const before = await listing.sitemap({ productId, limit: 50 });
    assert.deepEqual(before.items.map(item => item.shareId), [shareOf(1)]);

    // 나만 보는 트리를 고쳐 기록을 저장한다. 운영과 같이 기록 판을 올리고 투영을 다시 채운다.
    const edited = { version: 1, trees: [open, { ...closed, title: '나만 보는 트리 고침' }] };
    await pool.query('UPDATE lovetree_workspaces SET doc=$3, revision=revision+1, saved_at=now() WHERE product_id=$1 AND subject_id=$2',
      [productId, owner, edited]);
    await projection.refreshSubject({ productId, subjectId: owner });
    const after = await listing.sitemap({ productId, limit: 50 });
    assert.deepEqual(after, before, '저장 전과 답이 같다(고친 때가 기록 저장 시각으로 바뀌지 않는다)');
  } finally { await pool.end(); }
});
