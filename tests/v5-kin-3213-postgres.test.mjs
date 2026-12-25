// #3213 취향 닮은 러비 찾기. 실제 PostgreSQL 에서 빠져야 할 사람과 순간이 빠지는지 하나씩 본다.
// CI 의 tests/*-postgres.test.mjs 에서 돈다. 연결 문자열이 없으면 건너뛴다(건너뛴 것은 통과가 아니다).
import test from 'node:test';
import assert from 'node:assert/strict';
import { applySchema, createPool, createWorkspaceRepo } from '../server/db/postgres.js';
import { createShareRepo } from '../server/db/shares-postgres.js';
import { createCommunityRepo } from '../server/db/community-postgres.js';
import { createTreeVisibilityRepo } from '../server/db/tree-visibility-postgres.js';
import { createTreeDiscoverRepo } from '../server/db/tree-discover-postgres.js';
import { createV5TreeExtrasRepo } from '../server/db/v5-tree-extras-postgres.js';
import { createV5ConsentsRepo } from '../server/db/v5-consents-postgres.js';
import { createHandleRepo } from '../server/db/handles-postgres.js';
import { createAdminRoleRepo } from '../server/db/admin-roles-postgres.js';
import { createStageIndexRepo } from '../server/db/stage-index-postgres.js';
import { createV5KinRepo } from '../server/db/v5-kin-postgres.js';
import { createAdminRoleService } from '../server/admin-roles.js';
import { createV5KinService } from '../server/v5-kin-service.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';
import { createTree, addMoment } from '../src/domain.js';

const DATABASE_URL = process.env.LOVETREE_TEST_DATABASE_URL ?? '', skip = DATABASE_URL ? false : 'isolated PostgreSQL unavailable';
const VIDEOS = ['dQw4w9WgXcQ', 'abcdef12345', 'zyxwv987654', 'qwert_-0987'];
const NAMES = ['me', 'twin', 'near', 'one', 'also', 'off', 'secret', 'quiet', 'revoked', 'hidden', 'blocker', 'blocked', 'suspended', 'leaving', 'tester', 'robot', 'nameless', 'unpicked', 'far', 'away'];
const WHO = Object.fromEntries(NAMES.map((name, i) => [name, 'sub_' + (i + 1).toString(16).padStart(2, '0').repeat(16)]));
const MEMO = '비밀메모예요', FEEL = '설렘';

async function world(pool) {
  const productId = 'kin-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const repo = createWorkspaceRepo(pool), shareRepo = createShareRepo(pool), visibilityRepo = createTreeVisibilityRepo(pool), discoverRepo = createTreeDiscoverRepo(pool), extrasRepo = createV5TreeExtrasRepo(pool);
  const consentsRepo = createV5ConsentsRepo(pool), communityRepo = createCommunityRepo(pool), handleRepo = createHandleRepo(pool);
  const admin = createAdminRoleService({ store: createAdminRoleRepo(pool), productId }), kinRepo = createV5KinRepo(pool);
  const service = createV5KinService({ repo: kinRepo, consentsRepo, communityRepo, handleRepo, admin, productId });
  // stops: [영상 번호, 시작 초] 셋 이상. 공개 · 소개 · 공유 · 별명 · 참여까지 모두 켠 사람을 심는다.
  const plant = async (name, stops, { handle = 'kin_' + name, on = true, picked = true } = {}) => {
    const subjectId = WHO[name]; let tree = null;
    for (const [video, at, len = 8] of stops) {
      const input = { subject: '대상', title: '제목 ' + at, note: name + ' 한마디', emotion: FEEL, url: 'https://www.youtube.com/watch?v=' + VIDEOS[video], date: '2026-12-01', ...(at === null ? {} : { startSeconds: at, endSeconds: at + len }) };
      tree = tree ? addMoment(tree, input, tree.moments[0].id) : createTree(input);
    }
    await repo.commit({ productId, subjectId, doc: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed', requestHash: 'a'.repeat(64) });
    const shareId = (name + productId.replace(/[^a-z0-9]/g, '')).padEnd(28, 'x').slice(0, 40);
    await visibilityRepo.set({ productId, subjectId, treeId: tree.id, visibility: 'public' });
    await discoverRepo.set({ productId, subjectId, treeId: tree.id, discover: true });
    await shareRepo.create({ productId, subjectId, shareId, treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', momentCount: tree.moments.length });
    await extrasRepo.save({ productId, subjectId, treeId: tree.id, extras: { extra: { moments: { [tree.moments[0].id]: { memo: MEMO } } } } });
    if (handle) await handleRepo.create({ productId, subjectId, handle, source: 'chosen' });
    await consentsRepo.saveMatchPrefs({ productId, subjectId, matchOn: on, treeIds: picked ? [tree.id] : [] });
    return { subjectId, tree, shareId };
  };
  return { productId, pool, visibilityRepo, discoverRepo, shareRepo, extrasRepo, consentsRepo, communityRepo, service, kinRepo, plant,
    index: () => createStageIndexRepo(pool).reconcile({ productId }), ask: (name) => service.kin({ subjectId: WHO[name] }) };
}

test('#3213 PostgreSQL 닮은 러비: 참여를 켠 공개 트리끼리 앞뒤 3초만 겹치고, 빠져야 할 사람과 순간은 하나도 나오지 않는다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 4 });
  try {
    await applySchema(pool);
    const w = await world(pool), { productId } = w, p = {};
    const SAME = [[0, 10], [1, 20], [2, 30]];
    p.me = await w.plant('me', [...SAME, [3, 40]]);
    p.twin = await w.plant('twin', [[0, 12], [1, 20], [2, 33]]);
    p.near = await w.plant('near', [[0, 10], [1, 23], [2, 90]]);
    p.one = await w.plant('one', [[0, 13], [1, 90], [2, 90]]);
    p.also = await w.plant('also', [[0, 10], [1, 90], [2, 90]]);
    p.far = await w.plant('far', [[0, 14], [1, 24], [2, 26]]);      // 넷째 초부터는 겹침이 아니다
    for (const name of ['secret', 'quiet', 'revoked', 'hidden', 'blocker', 'blocked', 'suspended', 'leaving', 'tester', 'robot', 'away']) p[name] = await w.plant(name, SAME);
    p.off = await w.plant('off', SAME, { on: false });
    p.unpicked = await w.plant('unpicked', SAME, { picked: false });
    p.nameless = await w.plant('nameless', SAME, { handle: '' });
    await w.index();
    // 색인을 만든 뒤에 바꾼다: 색인이 늦어도 지금의 공개 조건이 이긴다.
    await w.visibilityRepo.set({ productId, subjectId: WHO.secret, treeId: p.secret.tree.id, visibility: 'private' });
    await w.discoverRepo.set({ productId, subjectId: WHO.quiet, treeId: p.quiet.tree.id, discover: false });
    await w.shareRepo.revoke({ productId, subjectId: WHO.revoked, shareId: p.revoked.shareId });
    await pool.query("INSERT INTO lovetree_community_hidden_shares(product_id,share_id,hidden_by) VALUES($1,$2,'mod')", [productId, p.hidden.shareId]);
    await w.communityRepo.blockOwner({ productId, blockerSubjectId: WHO.blocker, blockedSubjectId: WHO.me });
    await w.communityRepo.blockOwner({ productId, blockerSubjectId: WHO.me, blockedSubjectId: WHO.blocked });
    await pool.query("INSERT INTO lovetree_community_member_sanctions(product_id,subject_id,kind,created_by) VALUES($1,$2,'suspend_permanent','mod')", [productId, WHO.suspended]);
    await pool.query('INSERT INTO lovetree_account_delete_pending(product_id,subject_id,subject_hash) VALUES($1,$3,$2)', [productId, 'c'.repeat(64), WHO.leaving]);
    await pool.query("INSERT INTO lovetree_product_roles(product_id,subject_id,role) VALUES($1,$2,'tester'),($1,$3,'ai_customer')", [productId, WHO.tester, WHO.robot]);
    await w.communityRepo.upsertViewerHide({ productId, subjectId: WHO.me, kind: 'owner', itemId: 'kin_away', title: '', hiddenAt: new Date().toISOString() });

    const got = await w.ask('me');
    assert.deepEqual(got.people.map((x) => [x.handle, x.count]), [['kin_twin', 3], ['kin_near', 2], ['kin_also', 1], ['kin_one', 1]], '겹친 수가 많은 차례로 넷');
    assert.deepEqual([got.on, got.trees], [true, 1]);
    assert.deepEqual(got.people[0].moments, [
      { videoId: VIDEOS[1], mine: 20, theirs: 20, shareId: p.twin.shareId }, { videoId: VIDEOS[0], mine: 10, theirs: 12, shareId: p.twin.shareId }, { videoId: VIDEOS[2], mine: 30, theirs: 33, shareId: p.twin.shareId }], '두 사람의 초와 공개 트리 번호');
    // 응답에는 정한 칸만 있고, 계정 번호 · 트리 번호 · 순간 번호 · 메모 · 한마디 · 느낌은 없다.
    for (const x of got.people) { assert.deepEqual(Object.keys(x), ['handle', 'count', 'moments']); for (const m of x.moments) assert.deepEqual(Object.keys(m), ['videoId', 'mine', 'theirs', 'shareId']); }
    const text = JSON.stringify(got);
    for (const secret of [MEMO, FEEL, '한마디', 'sub_', p.twin.tree.id, p.me.tree.id, p.twin.tree.moments[0].id, p.me.tree.moments[0].id]) assert.equal(text.includes(secret), false, secret);
    // 서로 같다: 상대도 나를 본다. 켜지 않은 사람 · 차단한 사이는 볼 수 없다.
    assert.equal((await w.ask('twin')).people.find((x) => x.handle === 'kin_me').count, 3);
    assert.deepEqual(await w.ask('off'), { on: false, trees: 0, people: [] });
    assert.deepEqual(await w.ask('unpicked'), { on: true, trees: 0, people: [] });
    for (const name of ['blocker', 'blocked']) assert.equal((await w.ask(name)).people.some((x) => x.handle === 'kin_me'), false, name);

    // 끄면 다음 물음부터 바로 빠진다. 그 자리는 다음 사람이 채운다.
    await w.consentsRepo.saveMatchPrefs({ productId, subjectId: WHO.twin, matchOn: false, treeIds: [p.twin.tree.id] });
    assert.deepEqual((await w.ask('me')).people.map((x) => x.handle), ['kin_near', 'kin_also', 'kin_one']);
    await w.consentsRepo.saveMatchPrefs({ productId, subjectId: WHO.twin, matchOn: true, treeIds: [p.twin.tree.id] });

    // 순간: 운영이 숨긴 것 · 5 에서 빼 둔 것은 세지 않고, 5 에서 정한 멈춘 초로 견준다.
    const [m0, m1, m2] = p.twin.tree.moments;
    await pool.query("INSERT INTO lovetree_community_hidden_moments(product_id,subject_id,tree_id,moment_id,hidden_by) VALUES($1,$2,$3,$4,'mod')", [productId, WHO.twin, p.twin.tree.id, m1.id]);
    await w.extrasRepo.save({ productId, subjectId: WHO.twin, treeId: p.twin.tree.id, extras: { extra: { moments: { [m2.id]: { out: true, memo: MEMO }, [m0.id]: { start: 12.5, hit: 12.8, end: 20, memo: MEMO } } } } });
    assert.deepEqual((await w.ask('me')).people.find((x) => x.handle === 'kin_twin').moments, [{ videoId: VIDEOS[0], mine: 10, theirs: 12.8, shareId: p.twin.shareId }]);
    await w.extrasRepo.save({ productId, subjectId: WHO.twin, treeId: p.twin.tree.id, extras: { extra: { moments: { [m2.id]: { out: true }, [m0.id]: { start: 12.5, hit: 15, end: 20 } } } } });
    assert.equal((await w.ask('me')).people.some((x) => x.handle === 'kin_twin'), false, '멈춘 초가 3초보다 멀어지면 겹침이 아니다');
    // 내 트리를 나만 보기로 돌리면 견줄 것이 없다.
    await w.visibilityRepo.set({ productId, subjectId: WHO.me, treeId: p.me.tree.id, visibility: 'private' });
    assert.deepEqual(await w.ask('me'), { on: true, trees: 0, people: [] });
  } finally { await pool.end(); }
});

test('#3213 PostgreSQL 닮은 러비: 한 번에 읽는 사람 · 트리 · 순간에 한도가 있고, 모두가 담은 영상이 있어도 넘지 않는다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 4 });
  try {
    await applySchema(pool);
    const w = await world(pool), { productId } = w;
    for (const name of NAMES) await w.plant(name, [[0, 10], [0, 11], [0, 12], [1, 20]]);
    await w.index();
    const ask = { productId, subjectId: WHO.me, spots: [{ videoId: VIDEOS[0], second: 10 }, { videoId: VIDEOS[1], second: 20 }], owners: 5, trees: 4, rows: 1000, perTree: 2 };
    const got = await w.kinRepo.candidates(ask);
    assert.equal(got.length, 4); assert.ok(got.every((x) => x.momentIds.length <= 2 && x.subjectId !== WHO.me));
    assert.equal(new Set((await w.kinRepo.candidates({ ...ask, trees: 40 })).map((x) => x.subjectId)).size, 5);
    assert.ok((await w.kinRepo.candidates({ ...ask, owners: 40, trees: 40, rows: 3 })).length <= 3);
    assert.equal((await w.ask('me')).people.length, 4);
  } finally { await pool.end(); }
});
