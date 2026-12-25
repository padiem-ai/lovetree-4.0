// #3213 내가 누른 마음 · 쓴 댓글 · 팔로우한 러비가 심은 트리 · 종류별 안 읽은 수. 실제 PostgreSQL 에서 빠져야 할 것이 하나씩 빠지는지 본다.
// 연결 문자열이 없으면 건너뛴다(건너뛴 것은 통과가 아니다).
import test from 'node:test';
import assert from 'node:assert/strict';
import { applySchema, createPool, createWorkspaceRepo } from '../server/db/postgres.js';
import { createShareRepo } from '../server/db/shares-postgres.js';
import { createCommunityRepo } from '../server/db/community-postgres.js';
import { createMomentCommunityRepo } from '../server/db/moment-community-postgres.js';
import { createMyNewsRepo } from '../server/db/my-news-postgres.js';
import { createMyActsRepo } from '../server/db/my-acts-postgres.js';
import { createTreeVisibilityRepo } from '../server/db/tree-visibility-postgres.js';
import { createTreeDiscoverRepo } from '../server/db/tree-discover-postgres.js';
import { createV5TreeExtrasRepo } from '../server/db/v5-tree-extras-postgres.js';
import { createHandleRepo } from '../server/db/handles-postgres.js';
import { createOpenTrees } from '../server/public-trees.js';
import { openWorkspaceRepo } from '../server/memo-heads.js';
import { createMomentCommunityService } from '../server/moment-community-service.js';
import { createMyNewsHandler, createMyNewsService } from '../server/my-news-service.js';
import { createMyActsHandler, createMyActsService } from '../server/my-acts-service.js';
import { ApiError } from '../server/errors.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';
import { createTree, addMoment } from '../src/domain.js';

const DATABASE_URL = process.env.LOVETREE_TEST_DATABASE_URL ?? '', skip = DATABASE_URL ? false : 'isolated PostgreSQL unavailable';
const VIDEO = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', ME = 'sub_me', OWNER = 'sub_owner', MEMO = '나만 보는 메모';

async function world(t) {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 4 }); t.after(() => pool.end());
  await applySchema(pool);
  const productId = 'acts-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const repo = createWorkspaceRepo(pool), shareRepo = createShareRepo(pool), visibilityRepo = createTreeVisibilityRepo(pool), discoverRepo = createTreeDiscoverRepo(pool), extrasRepo = createV5TreeExtrasRepo(pool), handleRepo = createHandleRepo(pool);
  const workspaceRepo = openWorkspaceRepo(repo, extrasRepo), communityRepo = createMyActsRepo(createMyNewsRepo(createMomentCommunityRepo(createCommunityRepo(pool), pool), pool), pool);
  const authenticate = async (request) => { if (!request.headers.account) throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.'); return { productId, subjectId: request.headers.account }; };
  const moments = createMomentCommunityService({ communityRepo, shareRepo, workspaceRepo, visibilityRepo, handleRepo, productId, openTrees: createOpenTrees({ workspaceRepo, productId }) });
  const handle = createMyActsHandler({ authenticate, productId, service: createMyActsService({ communityRepo, viewableTrees: moments.viewableTrees, handleRepo, productId }),
    fallback: createMyNewsHandler({ authenticate, productId, service: createMyNewsService({ communityRepo, workspaceRepo, productId, shareRepo, handleRepo }) }) });
  const ask = async (path, account = ME, method = 'GET') => { const url = new URL(path, 'http://lovetree.test'); return handle({ method, path: url.pathname, query: url.searchParams, headers: account ? { account } : {}, body: '' }); };
  const q = (sql, ...args) => pool.query(sql, [productId, ...args]);
  const made = new Map();
  // 트리 하나에 순간 셋. 공개하고 둘러보기에 소개하고 공유 주소를 만든다.
  const plant = async (subjectId, name, count = 3) => {
    let tree = createTree({ subject: name, title: name, note: name + ' 1', emotion: '설렘', url: VIDEO, date: '2026-12-01' });
    for (let i = 2; i <= count; i += 1) tree = addMoment(tree, { subject: name, title: name, note: name + ' ' + i, emotion: '설렘', url: VIDEO, date: '2026-12-01' }, tree.moments[0].id);
    const doc = made.get(subjectId) || { trees: [], revision: 0 }; doc.trees.push(tree); made.set(subjectId, doc); await save(subjectId);
    await visibilityRepo.set({ productId, subjectId, treeId: tree.id, visibility: 'public' }); await discoverRepo.set({ productId, subjectId, treeId: tree.id, discover: true });
    return { tree, shareId: await share(subjectId, tree) };
  };
  const save = async (subjectId) => { const doc = made.get(subjectId); const got = await repo.commit({ productId, subjectId, doc: { version: 1, trees: doc.trees }, expectedRevision: doc.revision, clientKey: 'k' + doc.revision, requestHash: String(doc.revision).padStart(64, 'a') }); doc.revision = got?.revision ?? doc.revision + 1; };
  let nth = 0;
  const share = async (subjectId, tree) => { const shareId = ('s' + (nth += 1) + productId.replace(/[^a-z0-9]/g, '')).padEnd(28, 'x').slice(0, 40); await shareRepo.create({ productId, subjectId, shareId, treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', momentCount: tree.moments.length }); return shareId; };
  const like = (x, i = 0, subjectId = ME) => communityRepo.setMomentReaction({ productId, shareId: x.shareId, momentId: x.tree.moments[i].id, subjectId, enabled: true });
  const say = (x, body, { i = 0, subjectId = ME, parentId = null } = {}) => { const commentId = 'c' + (nth += 1); return communityRepo.createMomentComment({ productId, commentId, shareId: x.shareId, momentId: x.tree.moments[i].id, subjectId, body, clientKey: commentId, parentId }); };
  const lists = async () => { const [n, l, s] = await Promise.all(['', '/liked', '/said'].map((p) => ask('/api/community/me/acts' + p))); return { n: n.body, liked: l.body.items, said: s.body.items }; };
  return { productId, pool, q, repo, shareRepo, visibilityRepo, discoverRepo, extrasRepo, handleRepo, communityRepo, ask, plant, save, share, like, say, lists, made };
}

test('#3213 PostgreSQL: 마음과 댓글은 본인 것만 최근 것부터 나오고, 볼 수 없게 된 까닭마다 목록과 수에서 함께 빠졌다가 돌아온다', { skip }, async (t) => {
  const w = await world(t), { productId, q, ask, plant, like, say, lists } = w, a = await plant(OWNER, '첫 트리'), b = await plant(OWNER, '둘째 트리'), own = await plant(ME, '내 트리');
  await w.extrasRepo.save({ productId, subjectId: OWNER, treeId: a.tree.id, extras: { moments: { [a.tree.moments[0].id]: { memo: MEMO } } } });
  await like(a, 0); await like(b, 1); await like(a, 2, 'sub_other'); await say(a, '첫 댓글'); const second = await say(b, '둘째 댓글', { i: 1 }); await say(a, '남의 댓글', { subjectId: 'sub_other' }); await say(own, '내 트리의 댓글');
  const all = await lists();
  assert.deepEqual(all.n, { liked: { count: 2, more: false }, said: { count: 3, more: false } });
  assert.deepEqual(all.liked.map((x) => [x.title, x.treeTitle, x.momentId, x.videoId]), [['둘째 트리 2', '둘째 트리', b.tree.moments[1].id, 'dQw4w9WgXcQ'], ['첫 트리 1', '첫 트리', a.tree.moments[0].id, 'dQw4w9WgXcQ']], '최근 것부터');
  assert.deepEqual(all.said.map((x) => [x.text, x.shareId, x.treeId || '']), [['내 트리의 댓글', own.shareId, own.tree.id], ['둘째 댓글', b.shareId, ''], ['첫 댓글', a.shareId, '']], '내 트리에만 트리 번호가 온다');
  assert.equal(all.said[1].commentId, second.id); assert.equal(JSON.stringify(all).includes(MEMO), false); assert.equal(JSON.stringify(all).includes('sub_'), false, '계정 번호를 내보내지 않는다');
  // 로그인하지 않으면 막히고, 다른 사람을 고를 수 없고, 저장되지 않는다
  for (const path of ['/api/community/me/acts', '/api/community/me/acts/liked', '/api/community/me/acts/said', '/api/community/me/planted']) { assert.equal((await ask(path, null)).status, 401, path); assert.equal((await ask(path, ME, 'POST')).status, 405, path); assert.match((await ask(path)).headers['cache-control'], /no-store/); }
  assert.deepEqual((await ask('/api/community/me/acts/said?subjectId=sub_other&owner=sub_other')).body.items.map((x) => x.text), ['내 트리의 댓글', '둘째 댓글', '첫 댓글']);
  assert.deepEqual((await ask('/api/community/me/acts', 'sub_other')).body, { liked: { count: 1, more: false }, said: { count: 1, more: false } });
  // 까닭마다: 숨기기 → 둘째 트리의 것이 목록과 수에서 빠진다 → 되돌리기
  const gone = async (why, off, on) => {
    await off(); let now = await lists(); assert.deepEqual([now.n.liked.count, now.n.said.count, now.liked.map((x) => x.treeTitle), now.said.map((x) => x.text)], [1, 2, ['첫 트리'], ['내 트리의 댓글', '첫 댓글']], why);
    if (on) { await on(); now = await lists(); assert.deepEqual([now.n.liked.count, now.n.said.count], [2, 3], why + ': 돌아온다'); }
  };
  const at = { productId, subjectId: OWNER, treeId: b.tree.id }, momentId = b.tree.moments[1].id;
  await gone('나만 보기', () => w.visibilityRepo.set({ ...at, visibility: 'private' }), () => w.visibilityRepo.set({ ...at, visibility: 'public' }));
  await gone('운영이 가린 트리', () => q('INSERT INTO lovetree_community_hidden_shares(product_id,share_id,hidden_by) VALUES($1,$2,$3)', b.shareId, 'mod'), () => q('DELETE FROM lovetree_community_hidden_shares WHERE product_id=$1 AND share_id=$2', b.shareId));
  await gone('운영이 가린 순간', () => q('INSERT INTO lovetree_community_hidden_moments(product_id,subject_id,tree_id,moment_id,hidden_by) VALUES($1,$2,$3,$4,$5)', OWNER, b.tree.id, momentId, 'mod'), () => q('DELETE FROM lovetree_community_hidden_moments WHERE product_id=$1', ));
  await gone('내가 안 보기로 한 트리', () => w.communityRepo.upsertViewerHide({ productId, subjectId: ME, kind: 'tree', itemId: b.shareId, title: '', hiddenAt: new Date().toISOString() }), () => w.communityRepo.clearViewerHides({ productId, subjectId: ME }));
  await gone('내가 안 보기로 한 순간', () => w.communityRepo.upsertViewerHide({ productId, subjectId: ME, kind: 'moment', itemId: momentId, title: '', hiddenAt: new Date().toISOString() }), () => w.communityRepo.clearViewerHides({ productId, subjectId: ME }));
  const tree = w.made.get(OWNER).trees[1], full = tree.moments;
  await gone('삭제된 순간', async () => { w.made.get(OWNER).trees[1] = { ...tree, moments: full.filter((m) => m.id !== momentId) }; await w.save(OWNER); }, async () => { w.made.get(OWNER).trees[1] = tree; await w.save(OWNER); });
  // 사람에 대한 까닭: 그 러비의 것이 모두 빠지고 내 트리의 것만 남는다
  const away = async (why, off, on) => { await off(); let now = await lists(); assert.deepEqual([now.n.liked.count, now.n.said.count, now.liked.length, now.said.map((x) => x.text)], [0, 1, 0, ['내 트리의 댓글']], why); await on(); now = await lists(); assert.deepEqual([now.n.liked.count, now.n.said.count], [2, 3], why + ': 돌아온다'); };
  await away('탈퇴 대기', () => q('INSERT INTO lovetree_account_delete_pending(product_id,subject_id,subject_hash) VALUES($1,$2,$3)', OWNER, 'b'.repeat(64)), () => q('DELETE FROM lovetree_account_delete_pending WHERE product_id=$1 AND subject_id=$2', OWNER));
  await away('내가 차단', () => w.communityRepo.blockOwner({ productId, blockerSubjectId: ME, blockedSubjectId: OWNER }), () => w.communityRepo.unblockOwner({ productId, blockerSubjectId: ME, blockedSubjectId: OWNER }));
  await away('나를 차단', () => w.communityRepo.blockOwner({ productId, blockerSubjectId: OWNER, blockedSubjectId: ME }), () => w.communityRepo.unblockOwner({ productId, blockerSubjectId: OWNER, blockedSubjectId: ME }));
  await away('정지된 러비', () => q("INSERT INTO lovetree_community_member_sanctions(product_id,subject_id,kind,created_by) VALUES($1,$2,'suspend_permanent','mod')", OWNER), () => q("INSERT INTO lovetree_community_member_sanctions(product_id,subject_id,kind,created_by) VALUES($1,$2,'lift','mod')", OWNER));
  // 댓글: 삭제 · 운영 가림 · 답글의 부모
  await q("UPDATE lovetree_community_comments SET status='hidden' WHERE product_id=$1 AND comment_id=$2", second.id); assert.deepEqual((await lists()).said.map((x) => x.text), ['내 트리의 댓글', '첫 댓글'], '운영이 가린 댓글');
  await q("UPDATE lovetree_community_comments SET status='deleted' WHERE product_id=$1 AND comment_id=$2", second.id); assert.equal((await lists()).n.said.count, 2, '삭제한 댓글');
  const up = await say(a, '부모', { subjectId: 'sub_other' }); await say(a, '내 답글', { parentId: up.id }); assert.equal((await lists()).said[0].text, '내 답글');
  await q("UPDATE lovetree_community_comments SET status='hidden' WHERE product_id=$1 AND comment_id=$2", up.id); assert.equal((await lists()).n.said.count, 2, '가린 댓글 아래의 답글은 화면에도 없다');
  await q("UPDATE lovetree_community_comments SET status='visible' WHERE product_id=$1 AND comment_id=$2", up.id); await w.communityRepo.blockOwner({ productId, blockerSubjectId: ME, blockedSubjectId: 'sub_other' }); assert.equal((await lists()).n.said.count, 2, '차단한 사람의 댓글 아래의 답글도 화면에 없다');
  // 거둔 공유와 삭제된 러비
  await gone('거둔 공유', async () => { await like(b, 1); await q("UPDATE lovetree_community_comments SET status='visible' WHERE product_id=$1 AND comment_id=$2", second.id); await w.shareRepo.revoke({ productId, subjectId: OWNER, shareId: b.shareId }); });
  await q('DELETE FROM lovetree_shares WHERE product_id=$1 AND subject_id=$2', OWNER); assert.deepEqual((await lists()).n, { liked: { count: 0, more: false }, said: { count: 1, more: false } }, '탈퇴한 러비');
});

test('#3213 PostgreSQL: 나누어 받아도 빠지거나 겹치지 않고, 한도를 넘으면 이상으로 알리며, 공유가 둘인 같은 순간은 한 줄이다', { skip }, async (t) => {
  const w = await world(t), { productId, pool, ask, like } = w, big = await w.plant(OWNER, '큰 트리', 240), other = await w.share(OWNER, big.tree);
  await like(big, 0); await like({ ...big, shareId: other }, 0); assert.equal((await ask('/api/community/me/acts')).body.liked.count, 1, '같은 순간은 한 줄');
  // 같은 때에 누른 것이 많아도 자리가 흔들리지 않는다
  await pool.query("INSERT INTO lovetree_community_reactions(product_id,share_id,subject_id,kind,target_kind,moment_id,created_at) SELECT $1,$2,$3,'heart','moment',m,'2026-12-20T00:00:00.123456Z'::timestamptz - (n/50)*interval '1 microsecond' FROM unnest($4::text[]) WITH ORDINALITY x(m,n) ON CONFLICT DO NOTHING", [productId, big.shareId, ME, big.tree.moments.map((m) => m.id)]);
  assert.deepEqual((await ask('/api/community/me/acts')).body.liked, { count: 200, more: true }, '한도를 넘으면 이상');
  const seen = []; let cursor = '', pages = 0;
  do { const got = (await ask('/api/community/me/acts/liked?cursor=' + cursor)).body; assert.ok(got.items.length <= 20); seen.push(...got.items.map((x) => x.momentId)); cursor = got.nextCursor; pages += 1; } while (cursor && pages < 30);
  assert.deepEqual([seen.length, new Set(seen).size, pages], [240, 240, 12]);
  for (const bad of ['x', 'AAAAAAAAAAAAAAAA', Buffer.from('["2026-13-99T00:00:00.000Z","a"]').toString('base64url'), Buffer.from('{"a":1,"b":2}').toString('base64url')]) assert.equal((await ask('/api/community/me/acts/liked?cursor=' + bad)).status, 400, bad);
  // 앞의 것이 모두 삭제된 순간이어도 다음 쪽으로 이어진다
  const doc = w.made.get(OWNER); doc.trees[0] = { ...doc.trees[0], moments: doc.trees[0].moments.slice(0, 3) }; await w.save(OWNER);
  let left = [], next = ''; do { const got = (await ask('/api/community/me/acts/liked?cursor=' + next)).body; left.push(...got.items.map((x) => x.momentId)); next = got.nextCursor; } while (next);
  assert.deepEqual(left.sort(), big.tree.moments.slice(0, 3).map((m) => m.id).sort()); assert.deepEqual((await ask('/api/community/me/acts')).body.liked, { count: 3, more: false });
});

test('#3213 PostgreSQL: 팔로우한 러비의 트리는 처음 공개한 차례이고, 다시 공개하거나 댓글이 달려도 심은 때가 바뀌지 않으며, 볼 수 없는 것은 빠진다', { skip }, async (t) => {
  const w = await world(t), { productId, q, ask, plant } = w, old = await plant(OWNER, '먼저 심은 트리'), young = await plant(OWNER, '나중 트리'), stranger = await plant('sub_stranger', '모르는 러비의 트리');
  await w.handleRepo.create({ productId, subjectId: OWNER, handle: 'plant_owner', source: 'chosen' });
  await q('INSERT INTO lovetree_community_follows(product_id,follower_subject_id,followee_subject_id) VALUES($1,$2,$3)', ME, OWNER);
  const set = async (x, at) => { await q('UPDATE lovetree_shares SET created_at=$3 WHERE product_id=$1 AND share_id=$2', x.shareId, at); await q('UPDATE lovetree_tree_visibility SET updated_at=$3 WHERE product_id=$1 AND tree_id=$2', x.tree.id, at); };
  await set(old, '2026-12-01T00:00:00Z'); await set(young, '2026-12-10T00:00:00Z');
  const list = async () => (await ask('/api/community/me/planted')).body.items.map((x) => [x.title, x.plantedAt, x.owner.handle]);
  const both = [['나중 트리', '2026-12-10T00:00:00.000Z', 'plant_owner'], ['먼저 심은 트리', '2026-12-01T00:00:00.000Z', 'plant_owner']];
  assert.deepEqual(await list(), both);
  await w.communityRepo.createComment({ productId, commentId: 'late', shareId: old.shareId, subjectId: 'sub_stranger', body: '새 댓글', clientKey: 'late' }); assert.deepEqual(await list(), both, '댓글이 달려도 그대로');
  await w.visibilityRepo.set({ productId, subjectId: OWNER, treeId: old.tree.id, visibility: 'private' }); assert.deepEqual(await list(), both.slice(0, 1), '나만 보기면 빠진다');
  await w.visibilityRepo.set({ productId, subjectId: OWNER, treeId: old.tree.id, visibility: 'public' }); assert.deepEqual(await list(), both, '다시 공개해도 처음 공개한 때');
  await w.shareRepo.revoke({ productId, subjectId: OWNER, shareId: old.shareId }); await w.share(OWNER, old.tree); assert.deepEqual(await list(), both, '공유 주소를 새로 만들어도 처음 공개한 때');
  await w.discoverRepo.set({ productId, subjectId: OWNER, treeId: young.tree.id, discover: false }); assert.deepEqual(await list(), both.slice(1), '둘러보기에 내놓지 않은 것은 빠진다');
  await q('INSERT INTO lovetree_account_delete_pending(product_id,subject_id,subject_hash) VALUES($1,$2,$3)', OWNER, 'b'.repeat(64)); assert.deepEqual(await list(), [], '탈퇴 대기'); await q('DELETE FROM lovetree_account_delete_pending WHERE product_id=$1', );
  await w.communityRepo.blockOwner({ productId, blockerSubjectId: OWNER, blockedSubjectId: ME }); assert.deepEqual(await list(), [], '차단한 사이');
  assert.equal(stranger.tree.title, '모르는 러비의 트리'); assert.deepEqual((await ask('/api/community/me/planted', 'sub_none')).body, { items: [], nextCursor: null });
});

test('#3213 PostgreSQL: 종류별 안 읽은 수를 더하면 전체 수이고, 묻지 않으면 전과 같은 답이며, 세는 것만으로 읽음이 되지 않는다', { skip }, async (t) => {
  const w = await world(t), { ask, plant, like, say, q } = w, mine = await plant(ME, '내 트리');
  await like(mine, 0, 'sub_other'); await like(mine, 1, 'sub_other'); await like(mine, 0, 'sub_third'); await say(mine, '좋다', { subjectId: 'sub_other' });
  await q('INSERT INTO lovetree_community_follows(product_id,follower_subject_id,followee_subject_id) VALUES($1,$2,$3)', 'sub_other', ME);
  const path = '/api/community/my-news/unread-count';
  assert.deepEqual((await ask(path)).body, { unreadCount: 4 }, '묻지 않으면 전과 같다');
  assert.deepEqual((await ask(path + '?kinds=1')).body, { unreadCount: 4, kinds: { heart: 2, comment: 1, follow: 1 } });
  await q("INSERT INTO lovetree_community_member_sanctions(product_id,subject_id,kind,created_by) VALUES($1,$2,'warn','mod')", ME);
  const both = [(await ask(path)).body.unreadCount, (await ask(path + '?kinds=1')).body]; assert.deepEqual(both, [5, { unreadCount: 5, kinds: { heart: 2, comment: 1, follow: 1, sanction: 1 } }]);
  assert.equal((await ask(path + '?kinds=1', null)).status, 401); await ask('/api/community/my-news'); assert.deepEqual((await ask(path + '?kinds=1')).body, { unreadCount: 0, kinds: {} });
});
