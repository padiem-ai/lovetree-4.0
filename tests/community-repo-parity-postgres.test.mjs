import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { applySchema, createPool } from '../server/db/postgres.js';
import { createCommunityRepo } from '../server/db/community-postgres.js';
import { createMomentCommunityRepo } from '../server/db/moment-community-postgres.js';
import { createFollowRepo, FOLLOW_DAILY_LIMIT, FOLLOW_LIMIT } from '../server/db/follows-postgres.js';
import { createMyNewsRepo } from '../server/db/my-news-postgres.js';
import { createHandleRepo } from '../server/db/handles-postgres.js';
import { createCommunityService } from '../server/community-service.js';
import { createMemoryCommunityRepo } from '../server/testing/memory-community-repo.js';
import { createMemoryFollowRepo } from '../server/testing/memory-follow-repo.js';
import { createMemoryTreeVisibilityRepo } from '../server/testing/memory-tree-visibility-repo.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';
import { publicSanctionHidden } from '../server/member-sanctions.js';
import { publicFollowers } from '../server/public-followers.js';

const url = process.env.LOVETREE_TEST_DATABASE_URL || '';
const skip = url ? false : '격리 PostgreSQL 시험 주소 없음';
const date = day => '2026-12-' + String(day).padStart(2, '0') + 'T00:00:00.000Z';
const shareKey = name => 'parity-share-' + name.padEnd(16, 'x');
const share = (subjectId, options = {}) => ({
  subjectId, treeId: 'same-local-tree', shareId: shareKey(subjectId),
  momentCount: 3, createdAt: date(1), status: 'active', publicTree: true, discover: true, ...options
});
const shares = [
  share('alpha'), share('beta', { createdAt: date(2) }), share('zeta'),
  share('blocked'), share('reverse'), share('hidden'), share('private', { publicTree: false }),
  share('off', { discover: false }), share('few', { momentCount: 1 }), share('revoked', { status: 'revoked' })
];
const roles = new Map([['test-actor', 'tester'], ['ai-actor', 'ai_customer'], ['testfan', 'tester']]);
const roleFor = async ({ subjectId }) => roles.get(subjectId) ?? null;

test('#3122 공개 숨김 제재 판정은 메모리와 PostgreSQL 저장소에서 같다 — 경고·쓰기 제한·기간 지남·해제는 보이고 정지·영구 정지·탈퇴 처리만 숨긴다', { skip }, async t => {
  t.after(async () => {
    const pool = await createPool(url, { max: 1 });
    try {
      await pool.query("DELETE FROM lovetree_community_member_sanctions WHERE product_id LIKE 'repo-parity-%'");
      await pool.query("DELETE FROM lovetree_community_moderation_audit WHERE product_id LIKE 'repo-parity-%' AND target_type = 'member'");
    } finally { await pool.end(); }
  });
  const result = await runPair(t, async ({ productId, communityRepo }) => {
    const subjectId = 'alice', DAY = 86400000, T = Date.parse('2026-12-10T00:00:00.000Z'), iso = ms => new Date(ms).toISOString();
    const apply = (kind, extra = {}) => communityRepo.applySanction({ productId, subjectId, kind, reason: '시험', endsAt: extra.endsAt ?? null, actorSubjectId: 'admin', at: extra.at ?? iso(T) });
    const hidden = () => publicSanctionHidden(communityRepo, { productId, subjectId, at: T });
    const out = [];
    for (const [kind, endsAt] of [['warn', null], ['restrict_write', iso(T + DAY)], ['suspend', iso(T + DAY)], ['suspend_permanent', null], ['force_withdraw', null]]) {
      await apply('lift', { at: iso(T - 2000) });
      await apply(kind, { endsAt, at: iso(T - 1000) });
      out.push([kind, await hidden()]);
    }
    await apply('lift', { at: iso(T + 1000) });
    await apply('suspend', { endsAt: iso(T - 1000), at: iso(T - 2000) });
    out.push(['expired_suspend', await hidden()]);
    await apply('suspend', { endsAt: iso(T + DAY), at: iso(T - 1000) });
    out.push(['live_suspend', await hidden()]);
    await apply('lift', { at: iso(T - 500) });
    out.push(['lifted_suspend', await hidden()]);
    return out;
  });
  assert.deepEqual(result, [
    ['warn', false], ['restrict_write', false], ['suspend', true], ['suspend_permanent', true], ['force_withdraw', true],
    ['expired_suspend', false], ['live_suspend', true], ['lifted_suspend', false]
  ]);
});

test('#3135 트리와 댓글 신고의 처리 기록에 관리자 사유를 따로 넣는다', async () => {
  const audits = [];
  const client = {
    release() {},
    async query(sql, params) {
      if (sql.includes('INSERT INTO lovetree_community_moderation_audit')) audits.push({ sql, params });
      if (sql.includes('UPDATE lovetree_community_reports')) {
        return { rows: [{ report_id: params[1], share_id: 'tree', comment_id: params[1] === 'reply' ? 'comment' : null,
          status: params[2], resolved_at: date(2), created_at: date(1), reason: '신고한 글' }] };
      }
      return { rows: [], rowCount: 1 };
    }
  };
  const pool = { connect: async () => client };
  const repo = createMomentCommunityRepo(createCommunityRepo(pool), pool);
  for (const [method, reportId] of [['moderateReport', 'share'], ['moderateMomentCommentReport', 'reply']]) {
    for (const [status, visibility] of [['resolved', 'hidden'], ['dismissed', 'visible']]) {
      audits.length = 0;
      const reason = '운영자 확인 ' + status;
      await repo[method]({ productId: 'p', reportId, status, visibility, actorSubjectId: 'operator', reason });
      // 댓글 복원 기록은 앞서 직접 복원하는 길에서 쓴다.
      assert.equal(audits.length, reportId === 'reply' && visibility === 'visible' ? 1 : 2);
      for (const { sql, params } of audits) {
        assert.match(sql, /actor_subject_id,reason\)/);
        assert.equal(params.at(-1), reason);
        assert.equal(sql.includes(reason), false);
      }
    }
  }
});

test('댓글 삭제 복원과 관리자 숨김 해제는 서로 다른 저장소 동작이다', async () => {
  const calls = [];
  const pool = { query: async (sql, params) => {
    calls.push({ sql, params });
    if (sql.includes('UPDATE lovetree_community_comments')) {
      return { rows: [{ comment_id: 'c', subject_id: 'owner', status: 'visible', target_kind: 'moment' }] };
    }
    return { rows: [] };
  } };
  const repo = createCommunityRepo(pool);
  const cutoff = '2026-12-01T00:00:00.000Z';
  const owner = await repo.restoreDeletedComment({ productId: 'p', commentId: 'c', subjectId: 'owner', deletedAfter: cutoff });
  assert.equal(owner.status, 'visible');
  assert.match(calls[0].sql, /status='deleted'/);
  assert.match(calls[0].sql, /subject_id=\$3/);
  assert.match(calls[0].sql, /updated_at>=\$4/);
  assert.deepEqual(calls[0].params, ['p', 'c', 'owner', cutoff]);
  calls.length = 0;
  const admin = await repo.restoreHiddenComment({ productId: 'p', commentId: 'c', actorSubjectId: 'admin', reason: '확인' });
  assert.equal(admin.status, 'visible');
  // #2764: 숨김 해제도 댓글 행을 먼저 잠근 뒤 바꾼다.
  const update = calls.findIndex(call => /status='hidden'/.test(call.sql));
  assert.ok(update > 0, '숨김 해제 UPDATE가 있어야 한다');
  assert.ok(calls.slice(0, update).some(call => /FOR UPDATE/.test(call.sql)), '바꾸기 전에 댓글 행을 잠가야 한다');
  const audit = calls.slice(update).find(call => /lovetree_community_moderation_audit/.test(call.sql));
  assert.deepEqual(audit.params, ['p', 'c', 'admin', '확인']);
});

async function fixture(pool, rows = shares) {
  const productId = 'repo-parity-' + randomUUID();
  const seeded = rows.map(row => ({ ...row, productId, entryMomentId: 'root', view: 'book' }));
  const handles = new Map(['reader', ...new Set(rows.map(row => row.subjectId))]
    .map(id => [id, 'fan_' + id]));
  const visibilityRepo = createMemoryTreeVisibilityRepo();
  const shareRepo = { load: async ({ productId: p, shareId }) => seeded.find(row => row.productId === p && row.shareId === shareId) };
  let followRepo;
  let now = Date.parse(date(3));
  let id = 0;
  let communityRepo;
  let handleRepo;
  if (pool) {
    communityRepo = createMyNewsRepo(createMomentCommunityRepo(createCommunityRepo(pool), pool), pool);
    handleRepo = createHandleRepo(pool);
    followRepo = createFollowRepo(pool);
    for (const [subjectId, handle] of handles) await handleRepo.create({ productId, subjectId, handle, source: 'chosen' });
    for (const [subjectId, role] of roles) {
      await pool.query('INSERT INTO lovetree_product_roles(product_id, subject_id, role) VALUES ($1,$2,$3)', [productId, subjectId, role]);
    }
  } else {
    communityRepo = createMemoryCommunityRepo({
      isPrivateTree: visibilityRepo.isPrivate,
      isDiscoverOn: (p, subjectId, treeId) => seeded.some(row => row.productId === p
        && row.subjectId === subjectId && row.treeId === treeId && row.discover),
      isFollowed: (p, followerSubjectId, followeeSubjectId) => followRepo.isFollowing({ productId: p, followerSubjectId, followeeSubjectId }),
      onBlock: (p, first, second) => followRepo.dropPair({ productId: p, first, second }),
      roleFor,
      now: () => new Date(now++).toISOString()
    });
    communityRepo.seedShares(seeded);
    handleRepo = {
      subjectForHandle: async ({ productId: p, handle }) => p === productId
        ? [...handles].find(([, value]) => value === handle)?.[0] : null,
      handlesFor: async ({ productId: p, subjectIds }) => new Map(p === productId
        ? subjectIds.filter(subjectId => handles.has(subjectId)).map(subjectId => [subjectId, { handle: handles.get(subjectId) }]) : [])
    };
    followRepo = createMemoryFollowRepo({ communityRepo, handleRepo, now: () => date(3) });
  }

  for (const row of seeded) {
    const { subjectId, treeId, shareId, momentCount, status, createdAt } = row;
    if (row.publicTree) await visibilityRepo.set({ productId, subjectId, treeId, visibility: 'public' });
    if (!pool) continue;
    await pool.query(
      'INSERT INTO lovetree_shares(product_id, share_id, subject_id, tree_id, entry_moment_id, initial_view, moment_count, status, created_at)'
      + ' VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [productId, shareId, subjectId, treeId, row.entryMomentId, row.view, momentCount, status, createdAt]
    );
    if (row.publicTree) await pool.query(
      "INSERT INTO lovetree_tree_visibility(product_id, subject_id, tree_id, visibility) VALUES ($1,$2,$3,'public') ON CONFLICT DO NOTHING",
      [productId, subjectId, treeId]
    );
    if (row.discover) await pool.query(
      'INSERT INTO lovetree_tree_discover(product_id, subject_id, tree_id, discover) VALUES ($1,$2,$3,true) ON CONFLICT DO NOTHING',
      [productId, subjectId, treeId]
    );
  }
  if (rows.some(row => row.shareId === shareKey('hidden'))) {
    const reportId = 'parity-report';
    await communityRepo.createReport({
      productId, reportId, shareId: shareKey('hidden'), subjectId: 'moderator', reason: '숨김 시험', clientKey: 'hide-fixture'
    });
    await communityRepo.moderateReport({ productId, reportId, status: 'resolved', visibility: 'hidden', actorSubjectId: 'moderator' });
  }

  const service = createCommunityService({
    productId, shareRepo, communityRepo, visibilityRepo, handleRepo, followRepo,
    admin: { roleFor }, now: () => Date.parse(date(3)), makeId: () => 'parity-comment-' + String(++id).padStart(3, '0')
  });
  const follow = (followeeSubjectId, followerSubjectId = 'reader', p = productId) => ({
    productId: p, followerSubjectId, followeeSubjectId
  });
  const block = (blockerSubjectId, blockedSubjectId) => communityRepo.blockOwner({ productId, blockerSubjectId, blockedSubjectId });
  const seedFollow = async ({ productId: p, followerSubjectId, followeeSubjectId, createdAt = date(2) }) => {
    if (pool) await pool.query(
      'INSERT INTO lovetree_community_follows(product_id, follower_subject_id, followee_subject_id, created_at) VALUES ($1,$2,$3,$4)',
      [p, followerSubjectId, followeeSubjectId, createdAt]
    );
    else followRepo.seed({ productId: p, followerSubjectId, followeeSubjectId, createdAt });
  };
  // #2824: 자리 채우기는 기본으로 오래전 팔로우다 — 하루 200명 상한에 걸리지 않는다. recent=true면 방금 팔로우한 것으로 둔다.
  const seedSlots = async (first, count, recent = false) => {
    if (pool) await pool.query(
      "INSERT INTO lovetree_community_follows(product_id, follower_subject_id, followee_subject_id, created_at) SELECT $1,'reader','slot-' || n, CASE WHEN $4::boolean THEN now() ELSE '2000-01-01'::timestamptz END FROM generate_series($2::int,$3::int) n",
      [productId, first, first + count - 1, recent]
    );
    else for (let n = first; n < first + count; n++) followRepo.seed({ ...follow('slot-' + n), ...(recent ? {} : { createdAt: '2000-01-01T00:00:00.000Z' }) });
  };
  const seedComment = async ({ createdAt, ...input }) => {
    const row = { productId, body: '시험 자료', clientKey: input.commentId, ...input };
    if (!pool) now = Date.parse(createdAt);
    if (input.momentId) await communityRepo.createMomentComment(row);
    else await communityRepo.createComment(row);
    if (pool) await pool.query(
      'UPDATE lovetree_community_comments SET created_at=$3 WHERE product_id=$1 AND comment_id=$2',
      [productId, input.commentId, createdAt]
    );
  };
  // #3135: 탈퇴 대기(30일 복구 기간)를 걸고 푼다 — 운영에서는 계정 탈퇴 대기 표의 한 줄이다.
  const setPending = async (subjectId, pending) => {
    if (!pool) return communityRepo.setPendingDeletion({ productId, subjectId, pending });
    if (pending) await pool.query('INSERT INTO lovetree_account_delete_pending(product_id, subject_id, subject_hash) VALUES ($1,$2,$3)', [productId, subjectId, createHash('sha256').update(productId + subjectId).digest('hex')]);
    else await pool.query('DELETE FROM lovetree_account_delete_pending WHERE product_id=$1 AND subject_id=$2', [productId, subjectId]);
  };
  return { productId, communityRepo, followRepo, service, follow, block, seedFollow, seedSlots, seedComment, setPending };
}

async function runPair(t, run, rows = shares) {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 3 });
  t.after(() => pool.end());
  await applySchema(pool);
  const memory = await run(await fixture(null, rows));
  const postgres = await run(await fixture(pool, rows));
  assert.deepEqual(memory, postgres);
  return postgres;
}

async function errorResult(action) {
  try {
    await action();
  } catch (error) {
    if (Number.isInteger(error.status) && typeof error.code === 'string') return [error.status, error.code];
    throw error;
  }
  assert.fail('오류 응답을 기대한 요청이 성공했습니다.');
}

async function deletionRoleCases({productId,communityRepo}, pool, kind='tree') {
  const shareId=shareKey('alpha');
  const cutoff=date(1);
  const make=async id=>kind==='moment'
    ? communityRepo.createMomentComment({productId,shareId,momentId:'root',commentId:id,subjectId:'reader',body:'댓글',clientKey:id})
    : communityRepo.createComment({productId,shareId,commentId:id,subjectId:'reader',body:'댓글',clientKey:id});
  const restore=(id,subjectId)=>communityRepo.restoreDeletedComment({productId,commentId:id,subjectId,deletedAfter:cutoff});
  const list=subjectId=>kind==='moment'
    ? communityRepo.listMomentComments({productId,shareId,momentId:'root',viewerSubjectId:subjectId,deletedAfter:cutoff})
    : communityRepo.listComments({productId,shareId,limit:50,viewerSubjectId:subjectId,deletedAfter:cutoff});
  const results=[];
  for(const [id,deleter,blocked,allowed,expectedRole] of [
    ['by-author','reader','alpha','reader','author'],
    ['by-owner','alpha','reader','alpha','tree_owner']
  ]){
    await make(id);
    const deleted=await communityRepo.deleteComment({productId,commentId:id,subjectId:deleter});
    assert.equal(deleted.deletedByRole,expectedRole);
    assert.equal((await list(blocked)).some(row=>row.id===id),false);
    assert.equal((await list(allowed)).some(row=>row.id===id),true);
    assert.equal(await restore(id,blocked),null);
    assert.equal((await restore(id,allowed)).status,'visible');
    results.push(deleted.deletedByRole);
  }
  await make('legacy');
  if(pool)await pool.query("UPDATE lovetree_community_comments SET status='deleted',deleted_by_role=NULL,updated_at=$3 WHERE product_id=$1 AND comment_id=$2",[productId,'legacy',date(2)]);
  else{
    const old=await communityRepo.getComment({productId,commentId:'legacy'});
    communityRepo.seedComments([{...old,productId,status:'deleted',deletedByRole:null,updatedAt:date(2)}]);
  }
  assert.equal((await list('reader')).some(row=>row.id==='legacy'),false);
  assert.equal((await list('alpha')).some(row=>row.id==='legacy'),true);
  assert.equal(await restore('legacy','reader'),null);
  assert.equal((await restore('legacy','alpha')).status,'visible');
  results.push('legacy-owner');
  await make('admin-hidden');
  await communityRepo.deleteComment({productId,commentId:'admin-hidden',subjectId:'moderator',admin:true});
  assert.equal(await restore('admin-hidden','alpha'),null);
  assert.equal(await restore('admin-hidden','reader'),null);
  assert.equal((await communityRepo.restoreHiddenComment({productId,commentId:'admin-hidden',actorSubjectId:'moderator'})).status,'visible');
  results.push('admin-hidden');
  return results;
}

test('탈퇴 대기 여부는 계정 탈퇴 대기 표를 계정 번호로 읽는다', async () => {
  const calls = [];
  const pool = { query: async (sql, params) => { calls.push({ sql, params }); return { rows: [{ ok: 1 }] }; } };
  const repo = createCommunityRepo(pool);
  assert.equal(await repo.isPendingDeletion({ productId: 'p', subjectId: 'gone' }), true);
  assert.match(calls[0].sql, /lovetree_account_delete_pending/);
  assert.match(calls[0].sql, /subject_id=\$2/);
  assert.deepEqual(calls[0].params, ['p', 'gone']);
});

function publicBlockItems(items){
  return items.map(item=>item.unnamed?{unnamed:true,ref:item.ref}:{handle:item.handle}).sort((a,b)=>(a.handle||a.ref).localeCompare(b.handle||b.ref));
}
async function unnamedBlockStory(communityRepo,handleRepo,productId){
  await communityRepo.blockOwner({productId,blockerSubjectId:'me',blockedSubjectId:'quiet'});
  await communityRepo.blockOwner({productId,blockerSubjectId:'me',blockedSubjectId:'named'});
  await communityRepo.blockOwner({productId,blockerSubjectId:'other',blockedSubjectId:'quiet'});
  const service=createCommunityService({
    communityRepo,handleRepo,productId,shareRepo:{},workspaceRepo:{},
    admin:{roleFor:async()=>null},now:()=>Date.parse(date(3))
  });
  const mine=await service.blockedOwners('me');
  const theirs=await service.blockedOwners('other');
  const quiet=mine.items.find(item=>item.unnamed);
  const named=mine.items.find(item=>item.handle);
  assert.equal(named.handle,'fan_named');
  assert.equal(Object.hasOwn(named,'ref'),false);
  assert.equal(quiet.unnamed,true);
  assert.match(quiet.ref,/^[0-9a-f]{64}$/);
  assert.equal(JSON.stringify(mine).includes('quiet'),false);
  assert.equal(JSON.stringify(mine).includes('subjectId'),false);
  await assert.rejects(()=>service.unblockHandle('me',theirs.items.find(item=>item.unnamed).ref),error=>error.status===404&&error.code==='owner_not_found');
  await assert.rejects(()=>service.unblockHandle('me','ab'.repeat(32)),error=>error.status===404&&error.code==='owner_not_found');
  await handleRepo.remember('quiet','fan_quiet');
  const renamed=await service.blockedOwners('me');
  assert.deepEqual(renamed.items.map(item=>item.handle).sort(),['fan_named','fan_quiet']);
  assert.deepEqual(await service.unblockHandle('me',quiet.ref),{blocked:false});
  assert.equal(await communityRepo.isBlocked({productId,blockerSubjectId:'me',blockedSubjectId:'quiet'}),false);
  assert.equal(await communityRepo.isBlocked({productId,blockerSubjectId:'other',blockedSubjectId:'quiet'}),true);
  return publicBlockItems(mine.items);
}
function memoryHandles(productId){
  const handles=new Map([['named','fan_named']]);
  return {
    remember(subjectId,handle){handles.set(subjectId,handle);},
    async handlesFor({productId:p,subjectIds}){return new Map(p===productId?subjectIds.filter(id=>handles.has(id)).map(id=>[id,{handle:handles.get(id)}]):[]);},
    async subjectForHandle({productId:p,handle}){return p===productId?[...handles].find(([,value])=>value===handle)?.[0]||null:null;}
  };
}
test('별명 없는 차단은 목록에 나오고 그 사람만 열쇠로 푼다', async () => {
  const productId='memory-unnamed-block';
  const communityRepo=createMemoryCommunityRepo();
  const shown=await unnamedBlockStory(communityRepo,memoryHandles(productId),productId);
  assert.equal(shown.some(item=>item.unnamed&&item.ref),true);
  assert.equal(shown.some(item=>item.handle==='fan_named'),true);
});
test('별명 없는 차단 목록은 메모리와 PostgreSQL이 같다', {skip}, async t => {
  assertIsolatedTestDatabase(url);
  const pool=await createPool(url,{max:2});
  t.after(()=>pool.end());
  await applySchema(pool);
  const productId='repo-parity-unnamed-'+randomUUID();
  const memory=createMemoryCommunityRepo();
  const memoryShown=await unnamedBlockStory(memory,memoryHandles(productId),productId);
  const communityRepo=createCommunityRepo(pool);
  const handleRepo=createHandleRepo(pool);
  await handleRepo.create({productId,subjectId:'named',handle:'fan_named',source:'chosen'});
  handleRepo.remember=async(subjectId,handle)=>{await handleRepo.create({productId,subjectId,handle,source:'chosen'});};
  const postgresShown=await unnamedBlockStory(communityRepo,handleRepo,productId);
  assert.deepEqual(postgresShown,memoryShown);
});

test('메모리 차단은 팔로우를 양쪽으로 지우고 풀어도 되살리지 않는다', async () => {
  const communityRepo = createMemoryCommunityRepo();
  const followRepo = createMemoryFollowRepo({ communityRepo });
  const pair = (followerSubjectId, followeeSubjectId) => ({ productId: 'p', followerSubjectId, followeeSubjectId });
  followRepo.seed({ ...pair('a', 'b'), createdAt: date(1) });
  followRepo.seed({ ...pair('b', 'a'), createdAt: date(1) });
  await communityRepo.blockOwner({ productId: 'p', blockerSubjectId: 'a', blockedSubjectId: 'b' });
  assert.equal(await followRepo.isFollowing(pair('a', 'b')), false);
  assert.equal(await followRepo.isFollowing(pair('b', 'a')), false);
  await communityRepo.unblockOwner({ productId: 'p', blockerSubjectId: 'a', blockedSubjectId: 'b' });
  assert.equal(await followRepo.isFollowing(pair('a', 'b')), false, '차단은 팔로우 표에서 지운다');
  assert.equal(await followRepo.isFollowing(pair('b', 'a')), false);
});

test('메모리 댓글 저장소는 삭제 역할과 예전 기록, 관리자 숨김 해제를 분리한다', async () => {
  for(const kind of ['tree','moment'])assert.deepEqual(await deletionRoleCases(await fixture(null),null,kind),['author','tree_owner','legacy-owner','admin-hidden']);
});

test('댓글 삭제 역할과 예전 기록, 관리자 숨김 해제는 메모리와 PostgreSQL이 같다', {skip}, async t => {
  assertIsolatedTestDatabase(url);
  const pool=await createPool(url,{max:3});
  t.after(()=>pool.end());
  await applySchema(pool);
  for(const kind of ['tree','moment']){
    const memory=await deletionRoleCases(await fixture(null),null,kind);
    const pgFixture=await fixture(pool);
    try{
      const postgres=await deletionRoleCases(pgFixture,pool,kind);
      assert.deepEqual(postgres,memory);
    }finally{
      // 다음 시험이 기존 감사 제약을 다시 적용할 수 있게 이 시험이 만든 처리 기록만 치운다.
      await pool.query('DELETE FROM lovetree_community_moderation_audit WHERE product_id=$1',[pgFixture.productId]);
    }
  }
  await applySchema(pool);
});

test('삭제자 역할 마이그레이션은 옛 행을 보존하고 두 값과 NULL만 허용한다', {skip}, async t => {
  assertIsolatedTestDatabase(url);
  const pool=await createPool(url,{max:1});
  t.after(()=>pool.end());
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    await client.query('CREATE TEMP TABLE lovetree_community_comments (comment_id text PRIMARY KEY, status text NOT NULL) ON COMMIT DROP');
    await client.query("INSERT INTO lovetree_community_comments(comment_id,status) VALUES ('legacy','deleted')");
    const migration=await readFile(new URL('../server/db/migrations/community-comment-deleter-role-261215.sql',import.meta.url),'utf8');
    await client.query(migration);
    await client.query(migration);
    assert.equal((await client.query("SELECT deleted_by_role FROM lovetree_community_comments WHERE comment_id='legacy'")).rows[0].deleted_by_role,null);
    await client.query("INSERT INTO lovetree_community_comments VALUES ('author','deleted','author'),('owner','deleted','tree_owner'),('null','deleted',NULL)");
    await client.query('SAVEPOINT invalid_role');
    await assert.rejects(()=>client.query("INSERT INTO lovetree_community_comments VALUES ('bad','deleted','admin')"),error=>error.code==='23514');
    await client.query('ROLLBACK TO SAVEPOINT invalid_role');
    const rollback=await readFile(new URL('../server/db/rollbacks/community-comment-deleter-role-261215-rollback.sql',import.meta.url),'utf8');
    await client.query(rollback);
    await client.query(rollback); // 두 번 실행해도 안전하다
    assert.equal((await client.query('SELECT count(*)::int AS count FROM lovetree_community_comments')).rows[0].count,4);
  }finally{
    await client.query('ROLLBACK');
    client.release();
  }
});

test('#1924 팔로우 목록의 순서와 공개 아이디, 양방향 차단, 풀기와 빈 결과가 같다', { skip }, async t => {
  const result = await runPair(t, async ({ productId, followRepo, service, follow, seedFollow, block }) => {
    await seedFollow({ ...follow('alpha'), createdAt: date(1) });
    for (const owner of ['zeta', 'beta', 'no-handle', 'blocked']) await seedFollow(follow(owner));
    await seedFollow(follow('reader', 'blocked'));
    await block('blocked', 'reader');
    await block('reader', 'reverse');
    // 차단 뒤 남아 있는 옛 행도 팔로우 상태나 목록에 노출되지 않는다.
    await seedFollow(follow('reverse'));
    await seedFollow(follow('hidden', 'reader', productId + '-other'));
    const list = (await service.myFollows('reader')).items;
    const following = await Promise.all(['alpha', 'no-handle', 'blocked', 'reverse'].map(id => followRepo.isFollowing(follow(id))));
    assert.equal(await followRepo.isFollowing(follow('reader', 'blocked')), false);
    await service.unfollowHandle('reader', 'fan_alpha');
    await service.unfollowHandle('reader', 'fan_alpha');
    return { list, following, remaining: (await service.myFollows('reader')).items.map(row => row.handle),
      empty: (await service.myFollows('other')).items };
  });
  assert.deepEqual(result, {
    list: [{ handle: 'fan_beta', createdAt: date(2) }, { handle: 'fan_zeta', createdAt: date(2) }, { handle: 'fan_alpha', createdAt: date(1) }],
    following: [true, true, false, false], remaining: ['fan_beta', 'fan_zeta'], empty: []
  });
});

test('#1924 팔로우 저장은 중복과 기존 한도를 지키고 공개 상태와 오류 코드를 같이 판정한다', { skip }, async t => {
  const result = await runPair(t, async ({ followRepo, service, follow, block, seedSlots }) => {
    await block('blocked', 'reader');
    const requested = await Promise.all([followRepo.follow(follow('alpha')), followRepo.follow(follow('alpha'))]);
    assert.equal(typeof requested[0].createdAt, 'string');
    assert.deepEqual(requested[0], requested[1]);
    assert.deepEqual(await followRepo.follow(follow('blocked')), { blocked: true });
    for (const owner of ['hidden', 'private', 'off', 'few', 'revoked', 'unknown']) {
      assert.deepEqual(await followRepo.follow(follow(owner)), { unavailable: true }, owner);
    }
    const errors = [];
    for (const handle of ['fan_reader', 'no_such_handle', 'fan_blocked', 'fan_hidden', 'fan_private']) {
      errors.push(await errorResult(() => service.followHandle('reader', handle)));
    }
    await seedSlots(0, 499);
    assert.equal((await service.followHandle('reader', 'fan_beta')).following, true);
    await seedSlots(499, FOLLOW_LIMIT - 501);
    assert.deepEqual(await followRepo.follow(follow('alpha')), requested[0]);
    errors.push(await errorResult(() => service.followHandle('reader', 'fan_zeta')));
    return errors;
  });
  assert.deepEqual(result, [
    [400, 'cannot_follow_self'], [404, 'follow_target_not_found'], [404, 'follow_target_not_found'],
    [404, 'follow_target_not_public'], [404, 'follow_target_not_public'], [429, 'follow_limit_reached']
  ]);
});

test('#1924 트리와 순간의 공감·댓글 집계, 중복 요청, 공개 거름과 오류 코드가 같다', { skip }, async t => {
  const result = await runPair(t, async ({ productId, communityRepo, service, block }) => {
    const shareId = shareKey('alpha');
    const moment = { productId, shareId, momentId: 'root', viewerSubjectId: 'reader' };
    const empty = await service.socialStats(shareId, 'reader');
    assert.deepEqual((await service.commentsPage(shareId, 'reader')).comments, []);
    await service.react('reader', shareId, true);
    await service.react('reader', shareId, true);
    await service.react('reader', shareId, true, 'like');
    const comment = await service.comment('reader', shareId, '원래 댓글', 'same-comment');
    const repeated = await service.comment('reader', shareId, '다시 보낸 댓글', 'same-comment');
    assert.equal(repeated.id, comment.id);
    assert.equal(repeated.body, '원래 댓글');
    const reply = await service.comment('reader', shareId, '답글', 'reply', comment.id);
    const recent = await service.comment('reader', shareId, '새 댓글', 'recent');
    const treeComments = (await service.comments(shareId, 'reader')).map(row => row.id);
    assert.deepEqual(treeComments, [recent.id, comment.id, reply.id]);

    const momentEmpty = await communityRepo.momentStats(moment);
    for (const subjectId of ['reader', 'reader', 'test-actor', 'ai-actor']) {
      await communityRepo.setMomentReaction({ ...moment, subjectId, enabled: true });
      await communityRepo.createMomentComment({
        ...moment, subjectId, commentId: 'moment-comment-' + subjectId, body: '시험 댓글', clientKey: 'moment-retry'
      });
    }
    const momentStats = await communityRepo.momentStats(moment);
    const momentCommentIds = (await communityRepo.listMomentComments(moment)).map(row => row.id).sort();
    const treeStats = await service.socialStats(shareId, 'reader');
    const summary = (await communityRepo.listDiscoverableSummaries({ productId, ownerSubjectId: 'alpha', viewerSubjectId: 'reader' }))[0].stats;
    assert.equal(summary.comments, treeStats.comments);
    assert.equal(summary.hearts, treeStats.hearts);

    await block('blocked', 'reader');
    await block('reader', 'reverse');
    const errors = [];
    for (const owner of ['blocked', 'reverse', 'hidden', 'private', 'revoked', 'missing']) {
      errors.push(await errorResult(() => service.socialStats(shareKey(owner), 'reader')));
    }
    errors.push(await errorResult(() => service.react('reader', shareId, true, 'wrong')),
      await errorResult(() => service.comment('reader', shareKey('beta'), '다른 트리', 'same-comment')));
    const listed = (await communityRepo.listDiscoverableSummaries({ productId, viewerSubjectId: 'reader' }))
      .map(row => row.share.shareId).sort();
    return { empty, treeStats, summary, momentEmpty, momentStats, momentCommentIds, listed, errors };
  });
  assert.deepEqual([result.empty.hearts, result.empty.comments], [0, 0]);
  assert.deepEqual([result.treeStats.hearts, result.treeStats.comments, result.treeStats.mine], [1, 3, ['heart', 'like']]);
  assert.deepEqual(result.momentEmpty, { hearts: 0, aiHearts: 0, comments: 0, hearted: false });
  assert.deepEqual(result.momentStats, { hearts: 2, aiHearts: 1, comments: 2, hearted: true });
  assert.deepEqual(result.momentCommentIds, ['moment-comment-ai-actor', 'moment-comment-reader']);
  assert.deepEqual(result.listed, ['alpha', 'beta', 'zeta'].map(shareKey).sort());
  assert.deepEqual(result.errors, [
    [404, 'share_unviewable'], [404, 'share_unviewable'], [404, 'share_not_found'], [403, 'share_private'],
    [410, 'share_revoked'], [404, 'share_not_found'], [400, 'reaction_kind_invalid'], [409, 'idempotency_conflict']
  ]);
});

async function summaryIds(repo, scope) {
  return (await repo.listDiscoverableSummaries(scope)).map(row => row.share.shareId);
}

test('#1924 공개 트리 최신순은 댓글 시각, 공유 시각, 공유 아이디 순으로 비교한다', { skip }, async t => {
  const rows = [share('alpha'), share('beta', { createdAt: date(2) }), share('zeta', { createdAt: date(2) })];
  const result = await runPair(t, async ({ productId, communityRepo, seedComment }) => {
    const latest = () => summaryIds(communityRepo, { productId, viewerSubjectId: 'reader', sort: 'latest' });
    const byShare = await latest();
    await seedComment({ shareId: shareKey('alpha'), subjectId: 'reader', commentId: 'tree-alpha', createdAt: date(3) });
    const byComment = await latest();
    await seedComment({ shareId: shareKey('beta'), subjectId: 'reader', commentId: 'tree-beta', createdAt: date(3) });
    return [byShare, byComment, await latest()];
  }, rows);
  assert.deepEqual(result, [
    ['zeta', 'beta', 'alpha'], ['alpha', 'zeta', 'beta'], ['beta', 'alpha', 'zeta']
  ].map(ids => ids.map(shareKey)));
});

test('#1924 공개 트리는 거름과 정렬을 마친 뒤 요청한 개수만 반환한다', { skip }, async t => {
  const rows = [
    share('private', { publicTree: false, createdAt: date(3) }), share('alpha'), share('beta', { createdAt: date(2) })
  ];
  const result = await runPair(t, async ({ productId, communityRepo }) => {
    const scope = { productId, viewerSubjectId: 'reader' };
    return [
      await summaryIds(communityRepo, { ...scope, limit: 1 }),
      await summaryIds(communityRepo, { ...scope, limit: 0 })
    ];
  }, rows);
  assert.deepEqual(result, [[shareKey('beta')], []]);
});

test('#1924 같은 트리의 최근 공개 행에서 공감과 댓글을 집계한다', { skip }, async t => {
  const newest = shareKey('alpha-new');
  const rows = [
    share('alpha'),
    share('alpha', { shareId: shareKey('alpha-alt'), createdAt: date(2) }),
    share('alpha', { shareId: newest, createdAt: date(2) }),
    share('alpha', { shareId: shareKey('alpha-revoked'), createdAt: date(3), status: 'revoked' })
  ];
  const result = await runPair(t, async ({ productId, communityRepo, seedComment }) => {
    await communityRepo.setReaction({ productId, shareId: newest, subjectId: 'reader', enabled: true });
    await seedComment({ shareId: newest, subjectId: 'reader', commentId: 'new-tree-comment', createdAt: date(3) });
    const summaries = await communityRepo.listDiscoverableSummaries({ productId, viewerSubjectId: 'reader' });
    return summaries.map(({ share, stats }) => ({ id: share.shareId, hearts: stats.hearts, comments: stats.comments }));
  }, rows);
  assert.deepEqual(result, [{ id: newest, hearts: 1, comments: 1 }]);
});

test('#1924 순간 댓글은 시험 계정 글을 거른 뒤 요청한 개수와 답글 순서를 지킨다', { skip }, async t => {
  const result = await runPair(t, async ({ productId, communityRepo, seedComment }) => {
    const scope = { shareId: shareKey('alpha'), momentId: 'root' };
    await seedComment({ ...scope, commentId: 'older', subjectId: 'reader', createdAt: date(1) });
    await seedComment({ ...scope, commentId: 'newer', subjectId: 'reader', createdAt: date(2) });
    await seedComment({ ...scope, commentId: 'test-parent', subjectId: 'test-actor', createdAt: date(3) });
    await seedComment({ ...scope, commentId: 'test-reply', parentId: 'newer', subjectId: 'test-actor', createdAt: date(4) });
    await seedComment({ ...scope, commentId: 'late-reply', parentId: 'newer', subjectId: 'ai-actor', createdAt: date(6) });
    await seedComment({ ...scope, commentId: 'early-reply', parentId: 'newer', subjectId: 'reader', createdAt: date(5) });
    await seedComment({ ...scope, commentId: 'unlisted-reply', parentId: 'test-parent', subjectId: 'reader', createdAt: date(7) });
    const list = async limit => (await communityRepo.listMomentComments({ ...scope, productId, limit }))
      .map(({ id, aiTester }) => [id, aiTester]);
    return [await list(0), await list(1), await list(2)];
  });
  assert.deepEqual(result, [
    [],
    [['newer', false], ['early-reply', false], ['late-reply', true]],
    [['newer', false], ['older', false], ['early-reply', false], ['late-reply', true]]
  ]);
});

test('#2547 PostgreSQL·메모리: 모든 답글이 차단된 지운 댓글은 트리와 순간의 첫 자리를 차지하지 않는다', { skip }, async t => {
  const result = await runPair(t, async ({ productId, communityRepo, seedComment, block }) => {
    const shareId = shareKey('alpha');
    for (const [prefix, momentId] of [['tree', null], ['moment', 'root']]) {
      const scope = { shareId, ...(momentId ? { momentId } : {}) };
      await seedComment({ ...scope, commentId: prefix+'-older', subjectId: 'alpha', createdAt: date(1) });
      await seedComment({ ...scope, commentId: prefix+'-parent', subjectId: 'alpha', createdAt: date(2) });
      await seedComment({ ...scope, commentId: prefix+'-reply', parentId: prefix+'-parent', subjectId: 'beta', createdAt: date(3) });
      await communityRepo.deleteComment({ productId, commentId: prefix+'-parent', subjectId: 'alpha' });
    }
    await block('beta', 'reader');
    const opts = {productId, shareId, limit:1};
    const ids = rows => rows.map(({id})=>id);
    return [
      ids(await communityRepo.listComments({...opts, viewerSubjectId:'reader'})),
      ids(await communityRepo.listMomentComments({...opts, momentId:'root', viewerSubjectId:'reader'})),
      ids(await communityRepo.listComments(opts)),
      ids(await communityRepo.listMomentComments({...opts, momentId:'root'}))
    ];
  });
  assert.deepEqual(result,[['tree-older'],['moment-older'],['tree-parent','tree-reply'],['moment-parent','moment-reply']]);
});

// #2351 3단계(대표 결정 12-10): 정지·영구 정지 중인 회원이 남긴 공감·즐겨찾기는 남의 숫자에서 빠지고, 풀리면 다시 센다.
// 공개 숨김과 같은 경계(suspendedOwnerSql)를 쓰므로 쓰기 제한은 빼지 않는다. 본인 표시(favored·hearted·mine)는 그대로다.
test('#2351 정지 회원의 공감·즐겨찾기는 숫자에서 빠지고 풀면 다시 센다(메모리와 PostgreSQL이 같다)', { skip }, async t => {
  // 제재·처리 기록 행을 남기지 않는다 — 다음 시험이 schema.sql을 다시 적용할 때 처리 기록 허용값 검사가 이 행들 때문에 깨진다.
  t.after(async () => {
    const pool = await createPool(url, { max: 1 });
    try {
      await pool.query("DELETE FROM lovetree_community_member_sanctions WHERE product_id LIKE 'repo-parity-%'");
      await pool.query("DELETE FROM lovetree_community_moderation_audit WHERE product_id LIKE 'repo-parity-%' AND target_type = 'member'");
    } finally { await pool.end(); }
  });
  const result = await runPair(t, async ({ productId, communityRepo }) => {
    const shareId = shareKey('alpha');
    const moment = { productId, shareId, momentId: 'root' };
    for (const subjectId of ['reader', 'beta']) {
      await communityRepo.setFavorite({ productId, shareId, subjectId, enabled: true });
      await communityRepo.setReaction({ productId, shareId, subjectId, enabled: true });
      await communityRepo.setMomentReaction({ ...moment, subjectId, enabled: true });
    }
    const read = async viewerSubjectId => {
      const stats = await communityRepo.stats({ productId, shareId, viewerSubjectId });
      const summary = (await communityRepo.listDiscoverableSummaries({ productId, ownerSubjectId: 'alpha', viewerSubjectId }))[0].stats;
      const momentStats = await communityRepo.momentStats({ ...moment, viewerSubjectId });
      return {
        favorites: stats.favorites, hearts: stats.hearts, heartKind: stats.reactions.heart, listFavorites: summary.favorites, listHearts: summary.hearts,
        momentHearts: momentStats.hearts, favored: stats.favored, hearted: stats.hearted, mine: stats.mine, momentHearted: momentStats.hearted
      };
    };
    const sanction = kind => communityRepo.applySanction({ productId, subjectId: 'reader', kind, reason: '시험', actorSubjectId: 'admin' });
    const before = await read('beta');
    await sanction('suspend_permanent');
    const during = await read('beta');
    const duringOwn = await read('reader');
    await sanction('lift');
    const after = await read('beta');
    await sanction('restrict_write');
    const restricted = await read('beta');
    return { before, during, duringOwn, after, restricted };
  });
  const counts = row => [row.favorites, row.hearts, row.heartKind, row.listFavorites, row.listHearts, row.momentHearts];
  assert.deepEqual(counts(result.before), [2, 2, 2, 2, 2, 2]);
  assert.deepEqual(counts(result.during), [1, 1, 1, 1, 1, 1], '정지 중에는 정지 회원 몫이 빠진다');
  assert.deepEqual(counts(result.duringOwn), [1, 1, 1, 1, 1, 1], '본인에게도 남의 숫자는 같다');
  assert.deepEqual([result.duringOwn.favored, result.duringOwn.hearted, result.duringOwn.mine, result.duringOwn.momentHearted], [true, true, ['heart'], true], '본인 표시는 그대로');
  assert.deepEqual(counts(result.after), [2, 2, 2, 2, 2, 2], '풀리면 다시 센다');
  assert.deepEqual(counts(result.restricted), [2, 2, 2, 2, 2, 2], '쓰기 제한은 숫자를 빼지 않는다');
});

test('#2824 팔로우 저장은 하루 200명 상한을 같은 오류 코드로 알린다', { skip }, async t => {
  const result = await runPair(t, async ({ service, seedSlots }) => {
    await seedSlots(0, FOLLOW_DAILY_LIMIT - 1, true);
    const allowed = (await service.followHandle('reader', 'fan_beta')).following;
    return [allowed, await errorResult(() => service.followHandle('reader', 'fan_zeta'))];
  });
  assert.deepEqual(result, [true, [429, 'follow_daily_limit_reached']]);
});

test('#3135 탈퇴 대기인 회원이 남에게 남긴 소식 줄 · 팔로우 목록의 아이디 · 댓글은 가리고 수는 그대로 두며, 취소하면 처음과 같다(메모리와 PostgreSQL이 같다)', { skip }, async t => {
  const result = await runPair(t, async ({ productId, communityRepo, service, follow, seedFollow, block, setPending }) => {
    const shareId = shareKey('alpha'), moment = { productId, shareId, momentId: 'root' }, targets = { 'same-local-tree': ['root'] };
    // beta 가 alpha 의 트리에 마음 · 담기 · 댓글 · 답글을 남기고 alpha 를 팔로우한다. zeta 도 댓글과 답글을 남긴다.
    await service.react('beta', shareId, true);
    await service.favorite('beta', shareId, true);
    const leaving = await service.comment('beta', shareId, '떠나는 사람의 댓글', 'beta-comment');
    const staying = await service.comment('zeta', shareId, '남는 사람의 댓글', 'zeta-comment');
    await service.comment('zeta', shareId, '떠나는 사람 아래 답글', 'zeta-reply', leaving.id);
    await service.comment('beta', shareId, '떠나는 사람의 답글', 'beta-reply', staying.id);
    for (const subjectId of ['beta', 'zeta']) {
      await communityRepo.setMomentReaction({ ...moment, subjectId, enabled: true });
      await communityRepo.createMomentComment({ ...moment, subjectId, commentId: 'moment-' + subjectId, body: subjectId + ' 의 순간 댓글', clientKey: 'moment-' + subjectId });
    }
    // alpha 와 reader 는 beta 를 팔로우한다. reverse 는 beta 를 차단했다.
    for (const row of [follow('alpha', 'beta'), follow('beta', 'alpha'), follow('beta'), follow('zeta')]) await seedFollow(row);
    await block('reverse', 'beta');
    const news = async subjectId => {
      const input = { productId, subjectId, targets, hideAi: false };
      const lines = await communityRepo.listMyNewsLines({ ...input, limit: 50 });
      const events = {};
      for (const line of lines) events[line.kind + ' ' + line.targetKind] = (events[line.kind + ' ' + line.targetKind] || 0) + line.count;
      return {
        events, fromLeaving: lines.some(line => line.actorSubjectIds.includes('beta') || /떠나는 사람의|beta 의/.test(line.lastBody || '')),
        // 하루(KST) 묶음이 달라져도 줄 수와 안 읽은 수는 같은 묶음을 센다.
        unreadMatches: await communityRepo.unreadNewsCount({ ...input, after: null }) === lines.length,
        trees: await communityRepo.treeNewsCounts({ ...input, afterByTree: null })
      };
    };
    const talks = async () => {
      const out = {};
      // 손님 · 다른 회원 · 팔로우한 회원 · 차단한 회원
      for (const viewerSubjectId of [null, 'zeta', 'reader', 'reverse']) out[viewerSubjectId || 'guest'] = [
        (await communityRepo.listComments({ productId, shareId, limit: 50, viewerSubjectId })).map(row => row.body).sort(),
        (await communityRepo.listMomentComments({ ...moment, viewerSubjectId })).map(row => row.body).sort()
      ];
      return out;
    };
    const look = async () => ({
      alpha: await news('alpha'), zeta: await news('zeta'), talks: await talks(),
      // 고치지 않은 댓글은 만든 때와 고친 때가 같다(다르면 화면이 "수정됨"을 붙인다).
      untouched: [...await communityRepo.listComments({ productId, shareId, limit: 50, viewerSubjectId: null }), ...await communityRepo.listMomentComments({ ...moment, viewerSubjectId: null })].every(row => row.createdAt === row.updatedAt),
      follows: [(await service.myFollows('alpha')).items.map(row => row.handle), (await service.myFollows('reader')).items.map(row => row.handle).sort()],
      counts: [(await service.socialStats(shareId, 'reader')).comments, (await service.socialStats(shareId, 'reader')).hearts, (await communityRepo.momentStats({ ...moment, viewerSubjectId: 'reader' })).comments, (await communityRepo.momentStats({ ...moment, viewerSubjectId: 'reader' })).hearts]
    });
    const before = await look();
    await setPending('beta', true);
    const during = await look();
    await setPending('beta', false);
    return { before, during, after: await look() };
  });
  const { before, during, after } = result;
  assert.deepEqual(after, before, '취소하면 처음과 같다');
  assert.deepEqual(before.alpha.events, { 'comment tree': 4, 'comment moment': 2, 'heart tree': 2 - 1, 'heart moment': 2, 'favorite tree': 1, 'follow member': 1 });
  assert.deepEqual(before.zeta.events, { 'reply tree': 1, 'follow member': 1 }, '떠나는 사람의 답글과 reader 의 팔로우');
  assert.deepEqual(before.follows, [['fan_beta'], ['fan_beta', 'fan_zeta']]);
  assert.equal(before.untouched, true, '흐르는 시계에서도 새 댓글의 두 시각이 같다');
  for (const viewer of ['guest', 'zeta', 'reader']) assert.deepEqual(before.talks[viewer], [['남는 사람의 댓글', '떠나는 사람 아래 답글', '떠나는 사람의 답글', '떠나는 사람의 댓글'], ['beta 의 순간 댓글', 'zeta 의 순간 댓글']], viewer);
  assert.deepEqual(before.talks.reverse, [['남는 사람의 댓글'], ['zeta 의 순간 댓글']], '차단한 회원은 처음부터 그 사람의 댓글을 보지 않는다');
  // 대기 중: 그 회원의 줄과 아이디와 댓글이 빠진다. 그 댓글 아래에 달린 남의 답글도 부모와 함께 빠진다(정지 회원과 같은 규칙).
  assert.deepEqual(during.alpha.events, { 'comment tree': 2, 'comment moment': 1, 'heart moment': 1 });
  assert.deepEqual(during.zeta.events, { 'follow member': 1 });
  assert.deepEqual([during.alpha.fromLeaving, during.zeta.fromLeaving, before.alpha.fromLeaving, before.zeta.fromLeaving], [false, false, true, true]);
  for (const phase of [before, during]) assert.deepEqual([phase.alpha.unreadMatches, phase.zeta.unreadMatches], [true, true], '안 읽은 수는 보이는 줄 수와 같다');
  assert.deepEqual(during.alpha.trees, { 'same-local-tree': { heart: 1, comment: 3, favorite: 0 } });
  assert.deepEqual(during.follows, [[], ['fan_zeta']]);
  for (const viewer of ['guest', 'zeta', 'reader', 'reverse']) assert.deepEqual(during.talks[viewer], [['남는 사람의 댓글'], ['zeta 의 순간 댓글']], viewer);
  assert.deepEqual(during.counts, before.counts, '마음과 댓글의 수는 그대로다');
});

test('#3135 정지 · 영구 정지 · 강제 탈퇴 중인 회원은 내 팔로우 목록에서 빠지고 풀리면 돌아오며, 팔로워 수는 총계도 순위도 팔로워 목록과 같은 사람을 센다(메모리와 PostgreSQL이 같다)', { skip }, async t => {
  t.after(async () => {
    const pool = await createPool(url, { max: 1 });
    try {
      await pool.query("DELETE FROM lovetree_community_member_sanctions WHERE product_id LIKE 'repo-parity-%'");
      await pool.query("DELETE FROM lovetree_community_moderation_audit WHERE product_id LIKE 'repo-parity-%' AND target_type = 'member'");
    } finally { await pool.end(); }
  });
  const FAR = '2099-01-01T00:00:00.000Z', PAST = '2020-01-01T00:00:00.000Z';
  const result = await runPair(t, async ({ productId, communityRepo, followRepo, service, follow, seedFollow, block, setPending }) => {
    // reader 가 alpha · beta · zeta 를 팔로우한다.
    for (const owner of ['alpha', 'beta', 'zeta']) await seedFollow(follow(owner));
    // alpha 를 팔로우하는 사람: reader · beta · zeta. 세지 않을 사람도 둔다 — 공개 아이디가 없는 사람, 시험 계정, 차단 뒤 남은 옛 행.
    await block('alpha', 'blocked');
    for (const who of ['beta', 'zeta', 'nohandle', 'testfan', 'blocked']) await seedFollow(follow('alpha', who));
    const apply = (kind, endsAt = null) => communityRepo.applySanction({ productId, subjectId: 'beta', kind, reason: '시험', endsAt, actorSubjectId: 'admin' });
    const look = async () => {
      const listed = await publicFollowers({ productId, followRepo, communityRepo, admin: { roleFor }, followeeSubjectId: 'alpha', viewerSubjectId: null });
      return {
        mine: (await service.myFollows('reader')).items.map(row => row.handle).sort(),
        followers: [...listed.handles].sort(), listCount: listed.count,
        totalCount: (await followRepo.countsByFollowee({ productId })).get('alpha') || 0,
        // 순위와 기록 창이 쓰는 수(전체 기간)도 같은 사람을 센다.
        rankCount: (await communityRepo.rankFollowCounts({ productId })).find(row => row.subjectId === 'alpha')?.followers || 0,
        // 행은 그대로다 — 가려져 있어도 팔로우 상태는 남아 있다.
        still: await followRepo.isFollowing(follow('beta'))
      };
    };
    const out = [['처음', await look()]];
    for (const [label, kind, endsAt] of [['경고', 'warn', null], ['쓰기 제한', 'restrict_write', FAR], ['정지', 'suspend', FAR], ['영구 정지', 'suspend_permanent', null], ['강제 탈퇴', 'force_withdraw', null], ['기간 지난 정지', 'suspend', PAST]]) {
      await apply('lift'); await apply(kind, endsAt);
      out.push([label, await look()]);
    }
    await apply('suspend', FAR); await apply('lift'); out.push(['풀림', await look()]);
    await setPending('beta', true); out.push(['탈퇴 대기', await look()]);
    await setPending('beta', false); out.push(['탈퇴 취소', await look()]);
    return out;
  }, [...shares, share('testfan')]);
  const shown = { mine: ['fan_alpha', 'fan_beta', 'fan_zeta'], followers: ['fan_beta', 'fan_reader', 'fan_zeta'], listCount: 3, totalCount: 3, rankCount: 3, still: true };
  const hidden = { mine: ['fan_alpha', 'fan_zeta'], followers: ['fan_reader', 'fan_zeta'], listCount: 2, totalCount: 2, rankCount: 2, still: true };
  assert.deepEqual(result.map(([label]) => label), ['처음', '경고', '쓰기 제한', '정지', '영구 정지', '강제 탈퇴', '기간 지난 정지', '풀림', '탈퇴 대기', '탈퇴 취소']);
  for (const [label, seen] of result) assert.deepEqual(seen, ['정지', '영구 정지', '강제 탈퇴', '탈퇴 대기'].includes(label) ? hidden : shown, label);
});

test('#3135 제재 표나 탈퇴 대기 표가 아직 없는 구간에서는 없는 표의 조건만 빼고 팔로우 목록과 팔로워 수를 전처럼 읽는다', async () => {
  const SANCTIONS = 'lovetree_community_member_sanctions', PENDING = 'lovetree_account_delete_pending';
  for (const [label, missing, tries] of [['둘 다 있음', [], 1], ['탈퇴 대기 표 없음', [PENDING], 2], ['제재 표 없음', [SANCTIONS], 3], ['둘 다 없음', [SANCTIONS, PENDING], 4]]) {
    for (const read of ['list', 'countsByFollowee']) {
      // 없는 표를 읽는 질의만 실패하는 DB
      const asked = [];
      const pool = { connect: async () => ({}), query: async (sql) => {
        asked.push([sql.includes(SANCTIONS), sql.includes(PENDING)]);
        if (missing.some(table => sql.includes(table))) throw Object.assign(new Error('relation does not exist'), { code: '42P01' });
        return { rows: read === 'list' ? [{ handle: 'fan_kept', created_at: new Date(date(2)) }] : [{ followee_subject_id: 'owner', n: 2 }] };
      } };
      const repo = createFollowRepo(pool);
      const got = read === 'list' ? await repo.list({ productId: 'p', followerSubjectId: 'me' }) : [...await repo.countsByFollowee({ productId: 'p' })];
      assert.deepEqual(got, read === 'list' ? [{ handle: 'fan_kept', createdAt: date(2) }] : [['owner', 2]], label + ' ' + read);
      assert.equal(asked.length, tries, label + ' ' + read + ': 묻는 횟수');
      assert.deepEqual(asked.at(-1), [!missing.includes(SANCTIONS), !missing.includes(PENDING)], label + ' ' + read + ': 있는 표의 조건은 남긴다');
    }
  }
  // 다른 까닭의 실패와 다른 표가 없는 실패는 그대로 난다
  for (const code of ['08006', '42P01']) {
    const broken = { connect: async () => ({}), query: async () => { throw Object.assign(new Error('down'), { code }); } };
    await assert.rejects(() => createFollowRepo(broken).list({ productId: 'p', followerSubjectId: 'me' }), error => error.code === code);
    await assert.rejects(() => createFollowRepo(broken).countsByFollowee({ productId: 'p' }), error => error.code === code);
  }
});
