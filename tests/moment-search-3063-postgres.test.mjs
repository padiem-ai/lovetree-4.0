// #3063 공개 순간 글자 찾기의 실제 PostgreSQL 경로 시험. LOVETREE_TEST_DATABASE_URL 이 없으면 건너뛴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { applySchema, createPool, createWorkspaceRepo } from '../server/db/postgres.js';
import { createCommunityRepo } from '../server/db/community-postgres.js';
import { createShareRepo } from '../server/db/shares-postgres.js';
import { createTreeVisibilityRepo } from '../server/db/tree-visibility-postgres.js';
import { createHandleRepo } from '../server/db/handles-postgres.js';
import { createCommunityService } from '../server/community-service.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';
import { createV5TreeExtrasRepo } from '../server/db/v5-tree-extras-postgres.js';
import { createCrowd, keepRoomForOwners } from '../server/crowd.js';
import { openWorkspaceRepo } from '../server/memo-heads.js';
import { createTree, addMoment } from '../src/domain.js';

const url = process.env.LOVETREE_TEST_DATABASE_URL || '';
const skip = url ? false : '격리된 PostgreSQL 테스트 DB가 없어 건너뜀(LOVETREE_TEST_DATABASE_URL 없음).';
const TAG = 'search3063-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const FIXED = Date.parse('2026-11-22T15:00:00.000Z');
const CLOCK = '2026-11-22T15:00:00.000Z';
const vid = n => ('vid' + String(n).padStart(8, '0')).slice(0, 11);
const shorts = n => 'https://www.youtube.com/shorts/' + vid(n);

function treeOf(subject, title, notes, extra = {}) {
  let tree = createTree({ subject, title, note: '기록', emotion: '설렘', date: '2026-11-01', url: shorts(1) }, CLOCK);
  tree.title = title;
  tree.moments[0].title = '첫 장면';
  tree.moments[0].note = notes[0];
  // 낱말 하나가 한 트리에서만 맞도록 영상 제목·키워드는 넘긴 트리에만 붙인다(세 트리에 똑같이 넣으면 찾기 수가 3이 된다).
  if (Array.isArray(extra.keywords)) tree.moments[0].keywords = extra.keywords;
  if (extra.videoTitle) tree.moments[0].mediaMetadata = { title: extra.videoTitle };
  for (let i = 1; i < notes.length; i += 1) {
    tree = addMoment(tree, {
      title: '장면 ' + i, note: notes[i], emotion: '설렘', date: '2026-11-01', url: shorts(i + 1)
    }, tree.moments[0].id, CLOCK);
  }
  return tree;
}

test('#3063 PostgreSQL 공개 순간 글자 찾기는 공개 목록·문서 투영·짧은 보관을 지나 찾는다', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 4 });
  const productId = 'lt-' + TAG;
  try {
    await applySchema(pool);
    const alice = 'alice-' + TAG, bob = 'bob-' + TAG, video = 'video-' + TAG;
    const trees = new Map([
      [alice, treeOf(alice, '무대 모음', ['무대 위에서 웃는 순간', '가린순간단어 기록'], { keywords: ['가수:아이유'], videoTitle: '라이브 영상' })],
      [bob, treeOf(bob, '고양이 집사', ['창밖을 보는 고양이', '낮잠 자는 고양이'])],
      [video, treeOf(video, '영상만나무', ['메모비밀단어', '메모비밀단어 둘째'])]
    ]);
    for (const [subject, tree] of trees) {
      await pool.query('INSERT INTO lovetree_workspaces(product_id,subject_id,doc) VALUES($1,$2,$3)',
        [productId, subject, { version: 1, trees: [tree] }]);
    }
    const shareRepo = createShareRepo(pool), handles = createHandleRepo(pool), visibility = createTreeVisibilityRepo(pool);
    const shares = { [alice]: 'a'.repeat(24), [bob]: 'b'.repeat(24), [video]: 'm'.repeat(24) };
    for (const [subject, tree] of trees) {
      await shareRepo.create({
        productId, subjectId: subject, shareId: shares[subject], treeId: tree.id,
        entryMomentId: tree.moments[0].id, view: 'book', momentCount: tree.moments.length
      });
      await visibility.set({ productId, subjectId: subject, treeId: tree.id, visibility: 'public' });
      await pool.query('INSERT INTO lovetree_tree_discover(product_id,subject_id,tree_id,discover) VALUES($1,$2,$3,true)', [productId, subject, tree.id]);
    }
    await pool.query("UPDATE lovetree_shares SET mode='video' WHERE product_id=$1 AND share_id=$2", [productId, shares[video]]);
    await handles.create({ productId, subjectId: alice, handle: 'alice_search', source: 'chosen' });
    await handles.create({ productId, subjectId: bob, handle: 'bob_search', source: 'chosen' });
    const hiddenMoment = trees.get(alice).moments[1];
    await pool.query('INSERT INTO lovetree_community_hidden_moments(product_id,subject_id,tree_id,moment_id,hidden_by) VALUES($1,$2,$3,$4,$5)',
      [productId, alice, trees.get(alice).id, hiddenMoment.id, 'admin']);
    const service = createCommunityService({
      productId, communityRepo: createCommunityRepo(pool, { hasRealCustomers: false }),
      shareRepo, workspaceRepo: createWorkspaceRepo(pool), visibilityRepo: visibility, handleRepo: handles,
      admin: { roleFor: async () => null }, now: () => FIXED
    });
    const found = await service.searchMoments({ words: ['웃는'] });
    assert.equal(found.items.length, 1);
    assert.equal(found.items[0].shareId, shares[alice]);
    assert.equal(found.items[0].note, '무대 위에서 웃는 순간');
    assert.equal(found.items[0].owner.handle, 'alice_search');
    assert.equal((await service.searchMoments({ words: ['가린순간단어'] })).items.length, 0);
    assert.equal((await service.searchMoments({ words: ['메모비밀단어'] })).items.length, 0);
    assert.equal((await service.searchMoments({ words: ['라이브'] })).items.length, 1);
    assert.equal((await service.searchMoments({ words: ['아이유'] })).items.length, 1);
    assert.equal((await service.searchMoments({ words: ['고양이'] })).items.length, 2);
    assert.equal((await service.searchMoments({ words: ['고양이'], viewerSubjectId: bob })).items.length, 0);
    const text = JSON.stringify(found);
    assert.equal(text.includes('subjectId'), false);
    assert.equal(text.includes('why'), false);
    assert.equal(text.includes('score'), false);
  } finally {
    await pool.end();
  }
});

test('#3135 PostgreSQL 공개 순간은 바뀐 사람의 기록만 다시 읽고, 공개 · 공유 · 차단 · 숨김 · 메모가 바뀌면 다음 물음부터 바로 따른다', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 4 });
  const productId = 'lt-crowd-' + TAG;
  try {
    await applySchema(pool);
    const people = ['ann', 'ben', 'cat', 'dan'].map(name => name + '-' + TAG), trees = new Map(), shares = {};
    const shareRepo = createShareRepo(pool), visibility = createTreeVisibilityRepo(pool), workspace = createWorkspaceRepo(pool), extras = createV5TreeExtrasRepo(pool);
    for (const [index, subject] of people.entries()) {
      const tree = treeOf(subject, '나무 ' + index, ['첫 순간 ' + index, '둘째 순간 ' + index]);
      tree.moments.forEach((moment, i) => { moment.url = shorts(100 + index * 10 + i); }); // 같은 영상은 목록에 한 번만 나온다.
      trees.set(subject, tree); shares[subject] = 'abcd'[index].repeat(24);
      await pool.query('INSERT INTO lovetree_workspaces(product_id,subject_id,doc) VALUES($1,$2,$3)', [productId, subject, { version: 1, trees: [tree] }]);
      await shareRepo.create({ productId, subjectId: subject, shareId: shares[subject], treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', momentCount: 2 });
      await visibility.set({ productId, subjectId: subject, treeId: tree.id, visibility: 'public' });
      await pool.query('INSERT INTO lovetree_tree_discover(product_id,subject_id,tree_id,discover) VALUES($1,$2,$3,true)', [productId, subject, tree.id]);
    }
    const [ann, ben, cat, dan] = people, loads = [];
    const counted = { ...workspace, loadMarked: input => { loads.push(...input.subjectIds); return workspace.loadMarked(input); } };
    const community = createCommunityRepo(pool, { hasRealCustomers: false });
    const service = createCommunityService({ productId, communityRepo: community, shareRepo, workspaceRepo: openWorkspaceRepo(counted, extras), visibilityRepo: visibility, admin: { roleFor: async () => null }, now: () => FIXED });
    const look = async (viewerSubjectId = null) => (await service.moments({ orientation: 'all', viewerSubjectId })).items;
    const owners = items => people.filter(subject => items.some(item => item.shareId === shares[subject]));
    const crowd = await Promise.all([look(), look(), look(), look(ann)]);
    assert.deepEqual(crowd.map(owners), [people, people, people, [ben, cat, dan]]);
    assert.deepEqual([...loads].sort(), people, '네 사람이 물어도 기록은 한 번씩만 읽는다');
    loads.length = 0;

    // 판 번호를 올리지 않고 고쳐도 알아챈다.
    await pool.query(`UPDATE lovetree_workspaces SET doc=jsonb_set(doc,'{trees,0,moments,0,note}','"고친 글"') WHERE product_id=$1 AND subject_id=$2`, [productId, ben]);
    assert.ok((await look()).some(item => item.note === '고친 글'));
    assert.deepEqual(loads.splice(0), [ben]);

    // 메모를 닫으면 메모에서 옮겨 간 한마디가 빈다. 기록은 그대로다.
    const first = trees.get(cat).moments[0];
    assert.equal((await look()).find(item => item.id === first.id).note, '첫 순간 2');
    await pool.query('INSERT INTO lovetree_v5_tree_extras(product_id,subject_id,tree_id,memo_open,extra) VALUES($1,$2,$3,false,$4)', [productId, cat, trees.get(cat).id, { moments: { [first.id]: { memo: '첫 순간 2\n나만 보는 글' } } }]);
    assert.equal((await look()).find(item => item.id === first.id).note, '');
    assert.deepEqual(loads.splice(0), [cat]);

    await community.blockOwner({ productId, blockerSubjectId: ann, blockedSubjectId: ben });
    assert.deepEqual(owners(await look(ann)), [cat, dan]);
    assert.deepEqual(owners(await look(ben)), [cat, dan], '차단당한 쪽도 보지 못한다');
    assert.deepEqual(owners(await look()), people, '손님의 답에는 남의 차단이 섞이지 않는다');
    await visibility.set({ productId, subjectId: dan, treeId: trees.get(dan).id, visibility: 'private' });
    assert.deepEqual(owners(await look()), [ann, ben, cat]);
    await shareRepo.revoke({ productId, subjectId: cat, shareId: shares[cat] });
    assert.deepEqual(owners(await look()), [ann, ben]);
    await pool.query('INSERT INTO lovetree_community_hidden_shares(product_id,share_id,hidden_by) VALUES($1,$2,$3)', [productId, shares[ann], 'admin']);
    assert.deepEqual(owners(await look()), [ben]);
    assert.deepEqual(owners((await service.moments({ orientation: 'all', shareId: shares[ann] })).items), [], '트리 하나를 골라도 숨긴 트리는 나오지 않는다');
    await pool.query('INSERT INTO lovetree_account_delete_pending(product_id,subject_id,subject_hash) VALUES($1,$2,$3)', [productId, ben, 'a'.repeat(64)]);
    assert.deepEqual(owners(await look()), []);
    assert.deepEqual([...await community.pendingDeletions({ productId, subjectIds: people })], [ben]);
    assert.deepEqual(loads, [], '공개 판정은 기록을 다시 읽지 않고 바로 바뀐다');
  } finally {
    await pool.end();
  }
});

test('#3135 PostgreSQL 공개 읽기가 연결을 기다리는 동안에도 저장은 남겨 둔 연결로 먼저 끝난다', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = keepRoomForOwners(await createPool(url, { max: 3 }), { openReads: 2 }), admit = createCrowd();
  const productId = 'lt-room-' + TAG;
  try {
    await applySchema(pool);
    let done = 0;
    const read = { method: 'GET', path: '/api/public/moments' };
    const reads = Array.from({ length: 8 }, () => admit(read, async () => { await pool.query('SELECT pg_sleep(0.4)'); done += 1; }));
    const saved = await admit({ method: 'PATCH', path: '/api/workspace' }, () => createWorkspaceRepo(pool).commit({
      productId, subjectId: 'saver', doc: { version: 1, trees: [], prefs: {} }, expectedRevision: 0, clientKey: 'first-save', requestHash: 'a'.repeat(64)
    }));
    assert.equal(saved.status, 'saved');
    assert.ok(done < 8, '줄 선 공개 읽기가 모두 끝나기를 기다리지 않는다');
    assert.ok(pool.totalCount <= 3);
    await Promise.all(reads);
    assert.equal(done, 8, '기다리던 읽기도 모두 끝난다');
    assert.equal(pool.waitingCount, 0);
  } finally {
    await pool.end();
  }
});
