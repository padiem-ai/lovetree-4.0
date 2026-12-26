// #3135 여러 트리를 한 번에 묻는 길. 실제 PostgreSQL 에서 하나씩 물은 답과 견준다.
// CI 의 tests/*-postgres.test.mjs 에서 돈다. 연결 문자열이 없으면 건너뛴다(건너뛴 것은 통과가 아니다).
import test from 'node:test';
import assert from 'node:assert/strict';
import { applySchema, createPool, createWorkspaceRepo } from '../server/db/postgres.js';
import { createShareRepo } from '../server/db/shares-postgres.js';
import { createCommunityRepo } from '../server/db/community-postgres.js';
import { createMomentCommunityRepo } from '../server/db/moment-community-postgres.js';
import { createTreeVisibilityRepo } from '../server/db/tree-visibility-postgres.js';
import { createTreeDiscoverRepo } from '../server/db/tree-discover-postgres.js';
import { createV5TreeExtrasRepo } from '../server/db/v5-tree-extras-postgres.js';
import { createHandleRepo } from '../server/db/handles-postgres.js';
import { createAdminRoleRepo } from '../server/db/admin-roles-postgres.js';
import { createRateLimitRepo } from '../server/db/rate-limit-postgres.js';
import { createAdminRoleService } from '../server/admin-roles.js';
import { createRateLimiter } from '../server/rate-limit.js';
import { createOpenTrees } from '../server/public-trees.js';
import { openWorkspaceRepo } from '../server/memo-heads.js';
import { createCommunityHandler, createCommunityService } from '../server/community-service.js';
import { createMomentCommunityHandler, createMomentCommunityService } from '../server/moment-community-service.js';
import { ApiError } from '../server/errors.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';
import { createTree, addMoment } from '../src/domain.js';

const DATABASE_URL = process.env.LOVETREE_TEST_DATABASE_URL ?? '', skip = DATABASE_URL ? false : 'isolated PostgreSQL unavailable';
const VIDEO = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', SHORTS = 'https://www.youtube.com/shorts/abcdef12345';
const WHO = Object.fromEntries(['owner', 'fan', 'blocker', 'blocked', 'hider', 'ownerhider', 'second', 'suspended', 'leaving', 'tester'].map((name, i) => [name, 'sub_' + (i + 1).toString(16).repeat(16)]));
const HEAD = '비밀머리말이야', CLIP_NOTE = '영상만 나눈 트리의 한마디';

async function world(pool) {
  const productId = 'once-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const repo = createWorkspaceRepo(pool), shareRepo = createShareRepo(pool), visibilityRepo = createTreeVisibilityRepo(pool), discoverRepo = createTreeDiscoverRepo(pool), extrasRepo = createV5TreeExtrasRepo(pool), handleRepo = createHandleRepo(pool);
  const workspaceRepo = openWorkspaceRepo(repo, extrasRepo), communityRepo = createMomentCommunityRepo(createCommunityRepo(pool), pool);
  const admin = createAdminRoleService({ store: createAdminRoleRepo(pool), productId }), openTrees = createOpenTrees({ workspaceRepo, productId });
  const rateLimiter = createRateLimiter({ store: createRateLimitRepo(pool, { productId, now: () => Date.parse('2026-12-24T00:00:01Z') }) });
  const authenticate = async (request) => { if (!request.headers.account) throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.'); return { productId, subjectId: request.headers.account }; };
  const deps = { communityRepo, shareRepo, workspaceRepo, visibilityRepo, handleRepo, productId, admin, openTrees };
  const build = (limiter) => createMomentCommunityHandler({ authenticate, productId, service: createMomentCommunityService(deps), rateLimiter: limiter, clientIpTrusted: true,
    fallback: createCommunityHandler({ authenticate, productId, service: createCommunityService(deps), rateLimiter: limiter, clientIpTrusted: true }) });
  const open = build(null), limited = build(rateLimiter);
  const ask = (path, account = null, { handle = open, ip = '203.0.113.5' } = {}) => {
    const url = new URL(path, 'http://lovetree.test');
    return handle({ method: 'GET', path: url.pathname, query: url.searchParams, headers: { ...(account ? { account } : {}), 'x-lovetree-client-ip': ip }, body: '' });
  };
  const share = async (name, subjectId, tree, mode) => {
    const shareId = (name + productId.replace(/[^a-z0-9]/g, '')).padEnd(28, 'x').slice(0, 40);
    await shareRepo.create({ productId, subjectId, shareId, treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', momentCount: tree.moments.length });
    if (mode) await pool.query('UPDATE lovetree_shares SET mode=$3 WHERE product_id=$1 AND share_id=$2', [productId, shareId, mode]);
    return shareId;
  };
  // 사람마다 트리 하나: 가로 영상 · 세로 영상 · 글 순간 · 영상 없는 순간
  const plant = async (subjectId, titles, note = '공개 한마디') => {
    const trees = titles.map((title) => {
      const input = { subject: '대상', title, note, emotion: '설렘', url: VIDEO, date: '2026-12-01' };
      let tree = createTree(input);
      tree = addMoment(tree, { ...input, note: HEAD, url: SHORTS, mediaMetadata: { title: '세로', channel: '채널', vertical: true, width: 1080, height: 1920 } }, tree.moments[0].id);
      tree = addMoment(tree, { ...input, url: '' }, tree.moments[0].id);
      return addMoment(tree, { ...input, title: title + ' 끝', startSeconds: 3, endSeconds: 9 }, tree.moments[1].id);
    });
    await repo.commit({ productId, subjectId, doc: { version: 1, trees }, expectedRevision: 0, clientKey: 'seed', requestHash: 'a'.repeat(64) });
    for (const tree of trees) {
      await visibilityRepo.set({ productId, subjectId, treeId: tree.id, visibility: 'public' });
      await discoverRepo.set({ productId, subjectId, treeId: tree.id, discover: true });
      // 한마디의 첫머리가 옮겨 간 메모: 공개 답 어디에도 실리면 안 된다.
      await extrasRepo.save({ productId, subjectId, treeId: tree.id, extras: { extra: { moments: { [tree.moments[1].id]: { memo: HEAD + '. 나만 보는 글' } } } } });
    }
    return trees;
  };
  return { productId, pool, repo, shareRepo, visibilityRepo, discoverRepo, communityRepo, handleRepo, ask, share, plant, limited };
}

test('#3135 PostgreSQL: 여럿을 한 번에 물은 답이 손님 · 주인 · 차단한 사람 · 가린 사람마다 하나씩 물은 답과 같고, 볼 수 없는 트리는 까닭 없이 빠진다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 4 });
  const w = await world(pool), { productId, ask, share, plant } = w, ids = {};
  try {
    await applySchema(pool);
    const [plain, secret, revoked, hidden, clip, quiet] = await plant(WHO.owner, ['공개', '나만', '거둔', '숨긴', '영상만', '소개끔'], CLIP_NOTE);
    ids.plain = await share('plain', WHO.owner, plain);
    ids.secret = await share('secret', WHO.owner, secret); await w.visibilityRepo.set({ productId, subjectId: WHO.owner, treeId: secret.id, visibility: 'private' });
    ids.revoked = await share('revoked', WHO.owner, revoked); await w.shareRepo.revoke({ productId, subjectId: WHO.owner, shareId: ids.revoked });
    ids.hidden = await share('hidden', WHO.owner, hidden); await pool.query('INSERT INTO lovetree_community_hidden_shares(product_id,share_id,hidden_by) VALUES($1,$2,$3)', [productId, ids.hidden, 'mod']);
    ids.clip = await share('clip', WHO.owner, clip, 'video');
    ids.clipMemo = await share('clipmemo', WHO.owner, clip);
    ids.quiet = await share('quiet', WHO.owner, quiet); await w.discoverRepo.set({ productId, subjectId: WHO.owner, treeId: quiet.id, discover: false });
    for (const who of ['second', 'suspended', 'leaving', 'tester']) ids[who] = await share(who, WHO[who], (await plant(WHO[who], [who + ' 트리']))[0]);
    await pool.query("INSERT INTO lovetree_community_member_sanctions(product_id,subject_id,kind,created_by) VALUES($1,$2,'suspend_permanent','mod')", [productId, WHO.suspended]);
    await pool.query("INSERT INTO lovetree_account_delete_pending(product_id,subject_id,subject_hash) VALUES($1,$3,$2)", [productId, 'b'.repeat(64), WHO.leaving]);
    await pool.query("INSERT INTO lovetree_product_roles(product_id,subject_id,role) VALUES($1,$2,'tester')", [productId, WHO.tester]);
    await w.handleRepo.create({ productId, subjectId: WHO.owner, handle: 'once_owner', source: 'chosen' });
    // 순간 하나는 운영이 숨겼다. 마음과 댓글은 트리마다 다르게 둔다.
    await pool.query("INSERT INTO lovetree_community_hidden_moments(product_id,subject_id,tree_id,moment_id,hidden_by) VALUES($1,$4,$2,$3,'mod')", [productId, plain.id, plain.moments[3].id, WHO.owner]);
    for (const [shareId, momentId, who] of [[ids.plain, plain.moments[0].id, WHO.fan], [ids.plain, plain.moments[0].id, WHO.owner], [ids.clip, clip.moments[1].id, WHO.fan], [ids.second, plain.moments[0].id, WHO.fan]])
      await w.communityRepo.setMomentReaction({ productId, shareId, momentId, subjectId: who, enabled: true });
    await w.communityRepo.createMomentComment({ productId, commentId: 'c1', shareId: ids.plain, momentId: plain.moments[0].id, subjectId: WHO.fan, body: '댓글', clientKey: 'comment-1' });
    // 차단: 막은 사람과 막힌 사람 모두. 안 보기는 지금처럼 트리를 정해 묻는 길에서는 거르지 않고 화면이 거른다(댓글 수만 뺀다).
    await w.communityRepo.blockOwner({ productId, blockerSubjectId: WHO.blocker, blockedSubjectId: WHO.owner });
    await w.communityRepo.blockOwner({ productId, blockerSubjectId: WHO.owner, blockedSubjectId: WHO.blocked });
    for (const [kind, itemId] of [['tree', ids.second], ['moment', plain.moments[0].id], ['comment', 'c1']]) await w.communityRepo.upsertViewerHide({ productId, subjectId: WHO.hider, kind, itemId, title: '', hiddenAt: new Date().toISOString() });
    await w.communityRepo.upsertViewerHide({ productId, subjectId: WHO.ownerhider, kind: 'owner', itemId: 'once_owner', title: '', hiddenAt: new Date().toISOString() });

    const all = [...Object.values(ids), 'n'.repeat(24), 'bad!'], list = all.map(encodeURIComponent).join(',');
    const OPEN = [ids.plain, ids.clip, ids.clipMemo, ids.quiet, ids.second, ids.tester].sort();
    for (const who of [null, WHO.owner, WHO.fan, WHO.blocker, WHO.blocked, WHO.hider, WHO.ownerhider, WHO.second]) {
      for (const look of ['', '&orientation=all', '&orientation=landscape']) for (const each of [1, 12, 30]) {
        const one = [];
        for (const id of all) { const got = await ask('/api/public/moments?limit=' + each + look + '&shareId=' + encodeURIComponent(id), who); one.push(...(got.status === 200 ? got.body.items : [])); }
        const many = await ask('/api/public/moments?each=' + each + look + '&shareIds=' + list, who);
        assert.equal(many.status, 200);
        assert.deepEqual(many.body, { items: one, each }, [who, look, each].join(' '));
        assert.equal(many.body.items.some((item) => item.shareId === ids.plain), who !== WHO.blocker && who !== WHO.blocked, [who, look, each, JSON.stringify(many.body.items.map((i) => i.title + i.shareId.slice(0, 6)))].join(' '));
        assert.equal(JSON.stringify(many.body).includes(HEAD), false, '메모에서 옮겨 간 글');
        assert.ok(many.body.items.filter((item) => item.shareId === ids.clip).every((item) => item.note === ''), '영상만 나눈 공유에는 한마디가 없다');
        for (const gone of ['secret', 'revoked', 'hidden', 'suspended', 'leaving', 'quiet', 'tester']) assert.equal(JSON.stringify(many.body).includes(ids[gone]), false, gone);
      }
      const one = {}, refused = {};
      for (const id of all) { const got = await ask('/api/community/shares/' + encodeURIComponent(id) + '/moments', who); if (got.status === 200) one[id] = got.body.stats; else refused[id] = [got.status, got.body.error.code, Object.keys(got.body).join()]; }
      // 볼 수 없는 트리의 답은 까닭마다 전과 같다. 탈퇴 대기인 사람의 트리는 없는 주소와 같다.
      const shut = who === WHO.blocker || who === WHO.blocked;
      for (const [name, status, code] of [['secret', 403, 'share_private'], ['revoked', 410, 'share_revoked'], ['hidden', 404, 'share_not_found'], ['suspended', 404, 'share_not_found'], ['leaving', 404, 'share_not_found'], ...(shut ? [['plain', 404, 'share_unviewable']] : [])])
        assert.deepEqual(refused[ids[name]], shut && name === 'secret' ? [404, 'share_unviewable', 'error'] : [status, code, 'error'], String(who) + ' ' + name);
      const many = await ask('/api/community/moment-stats?shareIds=' + list, who);
      assert.equal(many.status, 200);
      assert.deepEqual(many.body, { shares: one }, String(who));
      assert.deepEqual(Object.keys(many.body.shares).sort(), who === WHO.blocker || who === WHO.blocked ? [ids.second, ids.tester].sort() : OPEN);
    }
    // 순간 하나의 숫자와 댓글도 목록과 같은 문을 지난다. 탈퇴를 취소하면 다시 보인다.
    const tail = '/moments/' + (await w.repo.load({ productId, subjectId: WHO.leaving })).doc.trees[0].moments[0].id;
    const each = async () => { const out = []; for (const path of ['/stats', '/moments', tail, tail + '/comments']) out.push((await ask('/api/community/shares/' + ids.leaving + path, WHO.fan)).status); return out; };
    assert.deepEqual(await each(), [404, 404, 404, 404]);
    assert.equal(await w.communityRepo.isHiddenShare({ productId, shareId: ids.second, subjectId: WHO.second, treeId: 'none' }), false);
    await pool.query('DELETE FROM lovetree_account_delete_pending WHERE product_id=$1', [productId]);
    assert.deepEqual(await each(), [200, 200, 200, 200], '취소 뒤');
    assert.ok((await ask('/api/community/moment-stats?shareIds=' + list, WHO.fan)).body.shares[ids.leaving]);
    await pool.query("INSERT INTO lovetree_account_delete_pending(product_id,subject_id,subject_hash) VALUES($1,$3,$2)", [productId, 'b'.repeat(64), WHO.leaving]);

    const mine = (await ask('/api/community/moment-stats?shareIds=' + list, WHO.fan)).body.shares;
    assert.deepEqual(mine[ids.plain][0], { momentId: plain.moments[0].id, hearts: 2, aiHearts: 0, comments: 1, hearted: true });
    assert.equal(mine[ids.plain].length, 3, '숨긴 순간은 빠진다');

    // #3213: 같은 트리에 새 주소가 생겨도 거둔 주소로 순간을 찾거나 섞어 받지 않는다.
    const next = await share('fresh', WHO.owner, revoked);
    const filter = { productId, treeShareId: ids.revoked };
    assert.deepEqual(await w.communityRepo.listPublicTagShares(filter), []);
    const feed = '/api/public/moments?orientation=all&';
    const shown = await ask(feed + 'shareId=' + next);
    assert.equal(shown.status, 200);
    assert.ok(shown.body.items.some(item => item.shareId === next));
    assert.deepEqual((await ask(feed + 'shareId=' + ids.revoked)).body.items, []);
    assert.deepEqual((await ask(feed + 'shareIds=' + ids.revoked)).body.items, []);
    assert.deepEqual((await ask(feed + 'shareIds=' + ids.revoked + ',' + next)).body.items, shown.body.items);
    // 볼 수 있는지는 물음마다 새로 본다
    await w.visibilityRepo.set({ productId, subjectId: WHO.owner, treeId: plain.id, visibility: 'private' });
    assert.equal((await ask('/api/community/moment-stats?shareIds=' + list)).body.shares[ids.plain], undefined);
    assert.equal(JSON.stringify((await ask('/api/public/moments?shareIds=' + list)).body).includes(ids.plain), false);
  } finally { await pool.end(); }
});

test('#3135 PostgreSQL: 한 번에 스물넷까지 묻고, 횟수는 물은 트리 수만큼 센다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 4 });
  try {
    await applySchema(pool);
    const w = await world(pool), some = (n) => Array.from({ length: n }, (_, i) => 'share' + String(i).padStart(20, '0')).join(',');
    for (const path of ['/api/public/moments?shareIds=', '/api/community/moment-stats?shareIds=']) {
      assert.equal((await w.ask(path + some(25))).status, 400);
      assert.equal((await w.ask(path)).status, 400);
      assert.equal((await w.ask(path + some(24))).status, 200);
      const ask = (n, ip) => w.ask(path + some(n), null, { handle: w.limited, ip });
      // 공개 읽기 한도는 10초에 60번이다
      assert.deepEqual([(await ask(24, '203.0.113.7')).status, (await ask(24, '203.0.113.7')).status, (await ask(12, '203.0.113.7')).status], [200, 200, 200]);
      const over = await ask(1, '203.0.113.7');
      assert.equal(over.status, 429);
      assert.equal(over.headers['retry-after'], '9');
      assert.equal((await ask(24, '203.0.113.8')).status, 200, '다른 자리는 따로 센다');
    }
    // 하나씩 묻는 길과 같은 줄에 센다
    assert.equal((await w.ask('/api/public/moments?shareId=' + some(1), null, { handle: w.limited, ip: '203.0.113.7' })).status, 429);
  } finally { await pool.end(); }
});
