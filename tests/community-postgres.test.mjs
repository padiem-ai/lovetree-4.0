import {ApiError} from '../server/errors.js';
import {createFollowRepo} from '../server/db/follows-postgres.js';
import {ROLE_AI_CUSTOMER,ROLE_TESTER,createAdminRoleService} from '../server/admin-roles.js';
import {createAdminRoleRepo} from '../server/db/admin-roles-postgres.js';
import {createDiscoverListing} from '../server/db/discover-postgres.js';
import {createDiscoverProjectionRepo} from '../server/db/discover-projection-postgres.js';
import {createWorkspaceService} from '../server/workspace-service.js';
import {createMyNewsRepo} from '../server/db/my-news-postgres.js';
import {createMyNewsService} from '../server/my-news-service.js';
import test from 'node:test';import assert from 'node:assert/strict';
import {applySchema,createPool,createWorkspaceRepo} from '../server/db/postgres.js';
import {createAccountRepo} from '../server/db/account-postgres.js';
import {subjectHash} from '../server/account-service.js';
import {createTree,addMoment} from '../src/domain.js';
import {createShareRepo} from '../server/db/shares-postgres.js';
import {createShareService,createShareHandler} from '../server/share-service.js';
import {createShareShowPendingRepo} from '../server/db/share-show-pending-postgres.js';
import {createStageIndexRepo} from '../server/db/stage-index-postgres.js';
import {createStageVoteRepo} from '../server/db/stage-votes-postgres.js';
import {hasRealCustomersFromEnv} from '../server/db/ranking-policy-sql.js';
import {createCommunityHandler,createCommunityService} from '../server/community-service.js';
import {createMomentCommunityHandler,createMomentCommunityService} from '../server/moment-community-service.js';
import {lockVideo} from '../server/db/stage-assignments-postgres.js';
import {stageKeyForMoment} from '../src/stage-key.js';
import {listVisibleStageMoments} from '../server/db/stage-visibility-sql.js';
import {createCommunityRepo} from '../server/db/community-postgres.js';
import {AI_MODERATION_ACTOR,aiModerationDayRange} from '../server/ai-auto-moderation.js';
import {createHandleRepo} from '../server/db/handles-postgres.js';
import {createMomentCommunityRepo} from '../server/db/moment-community-postgres.js';
import {createTreeVisibilityRepo} from '../server/db/tree-visibility-postgres.js';
import {createTreeDiscoverRepo} from '../server/db/tree-discover-postgres.js';
import {createStatsRepo} from '../server/db/stats-postgres.js';
import {createMemoryStatsRepo} from '../server/testing/memory-stats-repo.js';
import {createMemoryAccountRepo} from '../server/testing/memory-account-repo.js';
import {createMemoryWorkspaceRepo} from '../server/testing/memory-workspace-repo.js';
import {createMemoryShareRepo} from '../server/testing/memory-share-repo.js';
import {createMemoryTreeVisibilityRepo} from '../server/testing/memory-tree-visibility-repo.js';
import {createModelAdminRoleStore} from '../server/testing/model-admin-role-store.js';
import {assertIsolatedTestDatabase} from '../server/testing/isolated-test-database.js';
const DATABASE_URL=process.env.LOVETREE_TEST_DATABASE_URL??'',skip=DATABASE_URL?false:'isolated PostgreSQL unavailable';
const suffix=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,9);
const stageTestUrl = 'https://youtu.be/AbC123xyZ_0';


test('#1843 공개 아이디로 고른 주인을 SQL 조회에서 먼저 거르고 공개 판정·상한을 보존한다',async()=>{
 const calls=[];
 const pool={query:async(sql,params)=>{calls.push({sql,params});return {rows:[]};}};
 const repo=createCommunityRepo(pool);
 await repo.listDiscoverableSummaries({productId:'test',viewerSubjectId:null,ownerSubjectId:'owner-internal',limit:240,sort:'latest',weekSince:'2026-11-30T00:00:00Z',weekUntil:'2026-12-07T00:00:00Z'});
 assert.equal(calls.length,1);
 assert.deepEqual(calls[0].params,['test',null,240,'owner-internal','2026-11-30T00:00:00Z','2026-12-07T00:00:00Z']);
 assert.match(calls[0].sql,/AND \(\$4::text IS NULL OR s\.subject_id=\$4\)/);
 for(const fragment of ["s.status='active'","s.moment_count>=2","d.discover=true","lovetree_community_hidden_shares","v.visibility='public'","lovetree_community_blocks","LIMIT $3"])assert.ok(calls[0].sql.includes(fragment),fragment);
 assert.match(calls[0].sql,/v.voted_at >= \$5/);
 assert.match(calls[0].sql,/v.voted_at < \$6/);
 calls.length=0;
 await repo.listDiscoverable({productId:'test',viewerSubjectId:null,limit:240,ownerSubjectId:'owner-internal'});
 assert.equal(calls[0].params[3],'owner-internal');
 assert.match(calls[0].sql,/AND \(\$4::text IS NULL OR s\.subject_id=\$4\)/);
});

test('#1845 공개 순간 SQL은 후보 상한 전에 주인을 거르고 기존 공개 조건을 유지한다',async()=>{
 const calls=[];
 const pool={query:async(sql,params)=>{calls.push({sql,params});return {rows:[]};}};
 const repo=createCommunityRepo(pool);
 await repo.listPublicTagShares({productId:'test',viewerSubjectId:'viewer',treeShareId:'picked-share',ownerSubjectId:'internal-owner'});
 assert.deepEqual(calls[0].params,['test','viewer',400,'picked-share','internal-owner',null]);
 assert.match(calls[0].sql,/WITH picked AS \([\s\S]*AND \(\$5::text IS NULL OR s\.subject_id=\$5\)[\s\S]*\)\s*SELECT s\.\* FROM picked/);
 // #2440 2단계: 나라를 고르면 여섯 번째 인자로 서버에서만 거른다(미지정이면 null로 전 세계).
 assert.match(calls[0].sql,/AND \(\$6::text IS NULL OR s\.owner_country_code=\$6\)/);
 calls.length=0;
 await repo.listPublicTagShares({productId:'test',viewerSubjectId:'viewer',countryCode:'kr'});
 assert.equal(calls[0].params[5],'kr');
 for(const fragment of ["s.status='active'","d.discover=true","lovetree_community_hidden_shares","v.visibility='public'","lovetree_community_blocks","LIMIT $3"])assert.ok(calls[0].sql.includes(fragment),fragment);
});

async function publishStageTestTree(pool, productId, subjectId, clips) {
  const input = { title: '순간', emotion: '설렘' };
  let tree = createTree({ subject: '공연', ...input, ...clips[0] });
  // 계정별로 복원한 트리·순간은 서로 같은 로컬 ID를 가질 수 있다.
  tree.id = 'same-tree';
  tree.moments[0].id = 'm0';
  for (let i = 1; i < Math.max(3, clips.length); i++) {
    tree = addMoment(tree, { ...input, ...clips[i] }, 'm0');
    tree.moments[i].id = 'm' + i;
  }
  const shareId = ('share-' + subjectId).padEnd(24, 'x');
  await pool.query('INSERT INTO lovetree_workspaces(product_id,subject_id,doc) VALUES($1,$2,$3)',
    [productId, subjectId, { version: 1, trees: [tree] }]);
  await createShareRepo(pool).create({ productId, subjectId, treeId: tree.id, shareId,
    entryMomentId: 'm0', view: 'book', momentCount: tree.moments.length });
  // 2026-11-30(#1813): 새 트리는 나만 보기다 — 공유한 트리는 공개 행이 있어야 보인다.
  await createTreeVisibilityRepo(pool).set({ productId, subjectId, treeId: tree.id, visibility: 'public' });
  await createTreeDiscoverRepo(pool).set({ productId, subjectId, treeId: tree.id, discover: true });
  return { tree, shareId };
}

test('공개 무대 백필은 기준 구간을 고정하고 재실행·동시 등록에도 같은 ID를 보존한다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 4 });
  try {
    await applySchema(pool);
    const productId = 'lt-' + suffix();
    const repo = createStageIndexRepo(pool);
    const clip = (startSeconds, endSeconds) => ({ url: stageTestUrl, startSeconds, endSeconds });
    const bookmark = { url: stageTestUrl + '?t=42s' };
    await publishStageTestTree(pool, productId, 'a-middle', [clip(14, 26), bookmark]);
    await publishStageTestTree(pool, productId, 'b-last', [clip(18, 30), { url: stageTestUrl, startSeconds: 42 }]);
    await publishStageTestTree(pool, productId, 'z-first', [clip(10, 22), clip(10, 22)]);
    const readIds = async () => new Map((await listVisibleStageMoments(pool, { productId }))
      .map(row => [row.subject_id + '/' + row.moment_id, row.stage_id]));
    const audit = () => repo.audit({ productId });
    assert.deepEqual(await audit(), { expected: 6, actual: 0, missing: 6, extra: 0, invalidTrees: 0 });
    await repo.reconcile({ productId });
    assert.deepEqual(await audit(), { expected: 6, actual: 6, missing: 0, extra: 0, invalidTrees: 0 });
    const ids = await readIds();
    assert.equal(ids.size, 6);
    assert.equal(ids.get('z-first/m0'), ids.get('z-first/m1'));
    assert.equal(ids.get('z-first/m0'), ids.get('a-middle/m0'), '시작 초 순서로 등록한 고정 기준과 정확히 절반 겹친다');
    assert.notEqual(ids.get('z-first/m0'), ids.get('b-last/m0'), '가운데 구간을 거쳐 연쇄 병합하지 않는다');
    assert.equal(ids.get('a-middle/m1'), ids.get('b-last/m1'), '옛 URL의 책갈피는 같은 초의 저장된 책갈피와 같다');
    assert.notEqual(ids.get('a-middle/m1'), ids.get('a-middle/m0'));
    assert.deepEqual(await repo.reconcile({ productId }), { owners: 3, inserted: 0, updated: 0, removed: 0, invalidTrees: 0 });
    assert.deepEqual(await readIds(), ids);
    await pool.query('UPDATE lovetree_workspaces SET revision=revision+1 WHERE product_id=$1 AND subject_id=$2',
      [productId, 'a-middle']);
    assert.deepEqual(await audit(), { expected: 6, actual: 6, missing: 2, extra: 2, invalidTrees: 0 });
    await repo.reconcile({ productId, subjectId: 'a-middle' });
    assert.deepEqual(await audit(), { expected: 6, actual: 6, missing: 0, extra: 0, invalidTrees: 0 });

    const newClip = { url: 'https://youtu.be/ZZZ123xyZ_0', startSeconds: 0, endSeconds: 10 };
    for (const owner of ['concurrent-a', 'concurrent-b']) await publishStageTestTree(pool, productId, owner, [newClip]);
    await Promise.all(['concurrent-a', 'concurrent-b'].map(subjectId => repo.reconcile({ productId, subjectId })));
    const concurrentIds = await readIds();
    assert.ok(concurrentIds.get('concurrent-a/m0'));
    assert.equal(concurrentIds.get('concurrent-a/m0'), concurrentIds.get('concurrent-b/m0'));
    await repo.reconcile({ productId });
    assert.deepEqual(await readIds(), concurrentIds);
    const { rows } = await pool.query(`SELECT
      (SELECT count(*)::int FROM lovetree_stages WHERE product_id=$1) AS stages,
      (SELECT count(*)::int FROM lovetree_stage_assignments WHERE product_id=$1) AS assignments,
      (SELECT count(*)::int FROM lovetree_community_votes WHERE product_id=$1) AS votes`, [productId]);
    assert.deepEqual(rows, [{ stages: 4, assignments: 5, votes: 0 }]);
  } finally { await pool.end(); }
});

test('첫 무대 등록이 영상 잠금을 기다리는 동안 소개를 철회하면 영구 배정을 만들지 않는다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 3 });
  try {
    await applySchema(pool);
    const productId = 'lt-' + suffix(), subjectId = 'owner';
    const { tree } = await publishStageTestTree(pool, productId, subjectId, [{ url: stageTestUrl }]);
    const blocker = await pool.connect();
    let pending, failure;
    try {
      await blocker.query('BEGIN');
      await lockVideo(blocker, productId, stageKeyForMoment(tree.moments[0]));
      const pid = (await blocker.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
      pending = createStageIndexRepo(pool).reconcile({ productId, subjectId }).catch(error => { failure = error; });
      // 실제로 두 번째 세션이 이 영상 잠금에서 대기하는 것을 확인한 뒤 소개를 끈다.
      const deadline = Date.now() + 5000;
      for (;;) {
        if (failure) throw failure;
        const waiting = await pool.query(
          `SELECT EXISTS(SELECT 1 FROM pg_locks l WHERE NOT l.granted AND l.locktype='advisory'
             AND $1::int = ANY(pg_blocking_pids(l.pid))) AS waiting`, [pid]
        );
        if (waiting.rows[0].waiting) break;
        assert.ok(Date.now() < deadline, '첫 등록이 영상 잠금에 도달해야 한다');
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      await createTreeDiscoverRepo(pool).set({ productId, subjectId, treeId: tree.id, discover: false });
    } finally {
      await blocker.query('ROLLBACK');
      blocker.release();
      await pending;
    }
    if (failure) throw failure;
    const { rows } = await pool.query(`SELECT
      (SELECT count(*)::int FROM lovetree_stages WHERE product_id=$1) AS stages,
      (SELECT count(*)::int FROM lovetree_stage_assignments WHERE product_id=$1) AS assignments,
      (SELECT count(*)::int FROM lovetree_stage_moments WHERE product_id=$1) AS moments`, [productId]);
    assert.deepEqual(rows[0], { stages: 0, assignments: 0, moments: 0 });
  } finally { await pool.end(); }
});

test('공개 무대 읽기는 원본 revision·소개·공개·별칭 숨김·차단·역할을 요청마다 확인한다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 3 });
  try {
    await applySchema(pool);
    const productId = 'lt-' + suffix();
    const repo = createStageIndexRepo(pool);
    const shares = createShareRepo(pool);
    const discover = createTreeDiscoverRepo(pool);
    const visibility = createTreeVisibilityRepo(pool);
    const context = { productId, subjectId: 'owner', treeId: 'same-tree' };
    const clip = { url: stageTestUrl };
    const { tree, shareId } = await publishStageTestTree(pool, productId, 'owner', [clip]);
    await publishStageTestTree(pool, productId, 'honor', [clip]);
    await publishStageTestTree(pool, productId, 'tester', [clip]);
    await publishStageTestTree(pool, productId, 'unlisted', [{ url: 'https://youtu.be/XyZ123abc_1' }]);
    await discover.set({ ...context, subjectId: 'unlisted', discover: false });
    await pool.query(`INSERT INTO lovetree_product_roles(product_id,subject_id,role)
      VALUES($1,'honor','ai_customer'),($1,'tester','tester')`, [productId]);
    const alias = 'owner-alias'.padEnd(24, 'x');
    await shares.create({ ...context, shareId: alias, entryMomentId: 'm0', view: 'book', momentCount: 3 });
    await repo.reconcile({ productId });
    assert.equal((await pool.query('SELECT stage_id FROM lovetree_stages WHERE product_id=$1 AND video_id=$2',
      [productId, 'XyZ123abc_1'])).rowCount, 0, '링크로만 공유한 영상은 무대 등록부에도 넣지 않는다');
    const visible = (options = {}) => listVisibleStageMoments(pool, { productId, ...options });
    const owners = async (options) => (await visible(options)).map(row => row.subject_id).sort();
    const initial = await visible();
    assert.deepEqual(initial.map(row => row.subject_id).sort(), ['honor', 'owner']);
    const stageId = initial.find(row => row.subject_id === 'owner').stage_id;
    // #1813: 자동 행 우선이 사라졌다 — 같은 트리에서는 가장 나중에 만든 공유 행이 대표다(별칭을 나중에 만들었다).
    assert.equal(initial.find(row => row.subject_id === 'owner').share_id, alias);
    assert.equal(initial.find(row => row.subject_id === 'honor').ai_tester, true);
    assert.deepEqual(await owners({ stageId }), ['honor', 'owner']);
    assert.deepEqual(await visible({ stageId: 'missing' }), []);

    const community = createCommunityRepo(pool);
    await community.blockOwner({ productId, blockerSubjectId: 'viewer-a', blockedSubjectId: 'owner' });
    await community.blockOwner({ productId, blockerSubjectId: 'owner', blockedSubjectId: 'viewer-b' });
    for (const viewerSubjectId of ['viewer-a', 'viewer-b']) assert.deepEqual(await owners({ viewerSubjectId }), ['honor']);
    await pool.query(`INSERT INTO lovetree_community_hidden_shares(product_id,share_id,hidden_by) VALUES($1,$2,'admin')`, [productId, alias]);
    assert.deepEqual(await owners(), ['honor'], '대표가 아닌 공유 주소를 숨겨도 같은 트리 모든 주소가 빠진다');
    await pool.query('DELETE FROM lovetree_community_hidden_shares WHERE product_id=$1 AND share_id=$2', [productId, alias]);
    await shares.revoke({ ...context, shareId });
    assert.equal((await visible()).find(row => row.subject_id === 'owner').share_id, alias);
    await shares.revoke({ ...context, shareId: alias });
    assert.deepEqual(await owners(), ['honor']);
    await shares.updateMomentCount({ ...context, momentCount: 3 });
    assert.equal((await shares.load({ productId, shareId })).status, 'revoked', '#1046: 저장 뒤 순간 수 갱신도 주인이 내린 행을 되살리지 않는다');
    assert.deepEqual(await owners(), ['honor'], '#1046: 옛 주소는 여전히 공개되지 않는다');
    // #1046: 다시 공유는 공유 창에서 직접 켤 때만 — 새 주소로 만든다.
    const resharedId = 'owner-reshared'.padEnd(24, 'x');
    await shares.create({ ...context, shareId: resharedId, entryMomentId: 'm0', view: 'book', momentCount: 3 });
    await visibility.set({ ...context, visibility: 'private' });
    assert.deepEqual(await owners(), ['honor']);
    await visibility.set({ ...context, visibility: 'public' });
    await discover.set({ ...context, discover: false });
    assert.deepEqual(await owners(), ['honor']);
    await repo.reconcile(context);
    await discover.set({ ...context, discover: true });
    await repo.reconcile(context);
    assert.deepEqual(await owners({ stageId }), ['honor', 'owner']);

    const replaceTree = (value) => pool.query(
      'UPDATE lovetree_workspaces SET revision=revision+1, doc=$2 WHERE product_id=$1 AND subject_id=$3',
      [productId, { version: 1, trees: [value] }, context.subjectId]);
    await replaceTree(tree);
    assert.deepEqual(await owners(), ['honor'], '미갱신 소속은 같은 내용이어도 현재 revision이 아니면 숨긴다');
    const sharing = createShareService({ productId, shareRepo: shares, workspaceRepo: createWorkspaceRepo(pool), stageIndex: repo, pendingShowSync: createShareShowPendingRepo(pool) });
    await sharing.afterSave(context.subjectId);
    await sharing.waitForShowSync();
    assert.deepEqual(await owners({ stageId }), ['honor', 'owner']);
    await replaceTree({ ...tree, moments: tree.moments.slice(0, 1) });
    await repo.reconcile(context);
    assert.deepEqual(await owners(), ['honor'], '공유 행의 moment_count가 아직 3이어도 원본이 1이면 제외한다');
  } finally { await pool.end(); }
});
test('community rows are independent, idempotent and auditable',{skip},async()=>{
 assertIsolatedTestDatabase(DATABASE_URL);const pool=await createPool(DATABASE_URL,{max:3});
 try{
  await applySchema(pool);const repo=createCommunityRepo(pool),tag=suffix(),productId='lt-'+tag,shareId=('s'+tag).padEnd(24,'x').slice(0,24);
  await pool.query(`INSERT INTO lovetree_shares(product_id,share_id,subject_id,tree_id,entry_moment_id,initial_view,discoverable,moment_count) VALUES($1,$2,$3,'tree','moment','book',true,3)`,[productId,shareId,'owner-'+tag]);
  // 2026-11-16 대표 결정: 소개가 켜진 트리만 목록에 나온다(기본 꺼짐) — 시드 뒤 켠다.
  await pool.query(`INSERT INTO lovetree_tree_discover(product_id,subject_id,tree_id,discover) VALUES($1,$2,'tree',true)`,[productId,'owner-'+tag]);
  await pool.query(`INSERT INTO lovetree_tree_visibility(product_id,subject_id,tree_id,visibility) VALUES($1,$2,'tree','public')`,[productId,'owner-'+tag]);
  assert.equal((await repo.listDiscoverable({productId})).length,1);
  await repo.setFavorite({productId,shareId,subjectId:'reader',enabled:true});await repo.setFavorite({productId,shareId,subjectId:'reader',enabled:true});
  await repo.setReaction({productId,shareId,subjectId:'reader',enabled:true});
  assert.deepEqual(await repo.stats({productId,shareId,viewerSubjectId:'reader'}),{favorites:1,hearts:1,comments:0,favored:true,hearted:true,reactions:{heart:1,like:0,love:0,laugh:0,wow:0,sad:0,angry:0},mine:['heart']});
  const first=await repo.createComment({productId,commentId:'comment-'+tag,shareId,subjectId:'reader',body:'hello',clientKey:'comment-key-'+tag});
  const replay=await repo.createComment({productId,commentId:'other-'+tag,shareId,subjectId:'reader',body:'changed',clientKey:'comment-key-'+tag});
  assert.equal(replay.id,first.id);assert.equal(replay.body,'hello');
  const concurrent=await Promise.all([repo.createComment({productId,commentId:'parallel-a-'+tag,shareId,subjectId:'reader',body:'same',clientKey:'parallel-key-'+tag}),repo.createComment({productId,commentId:'parallel-b-'+tag,shareId,subjectId:'reader',body:'same',clientKey:'parallel-key-'+tag})]);assert.equal(concurrent[0].id,concurrent[1].id);
  const report=await repo.createReport({productId,reportId:'report-'+tag,shareId,subjectId:'reader',reason:'check',clientKey:'report-key-'+tag});
  assert.equal((await repo.moderateReport({productId,reportId:report.id,status:'resolved',visibility:'hidden',actorSubjectId:'admin'})).hidden,true);
  assert.equal((await repo.listDiscoverable({productId})).length,0);
  assert.equal((await repo.moderateReport({productId,reportId:report.id,status:'dismissed',visibility:'visible',actorSubjectId:'admin'})).hidden,false);
  const {rows}=await pool.query(`SELECT count(*)::int AS n FROM lovetree_community_moderation_audit WHERE product_id=$1`,[productId]);assert.equal(rows[0].n,4);
  const service=createCommunityService({communityRepo:repo,shareRepo:createShareRepo(pool),workspaceRepo:createWorkspaceRepo(pool),productId,admin:{roleFor:async()=>null}});
  await assert.rejects(()=>service.report('reader',shareId,'','report-key-'+tag+'-empty'),e=>e.status===400&&e.code==='report_reason_required');
  const exact500=await service.report('reader',shareId,'가'.repeat(500),'report-key-'+tag+'-exact500');
  assert.equal((await repo.listReports({productId,limit:100})).find(r=>r.id===exact500.id).reason.length,500);
  await assert.rejects(()=>service.report('reader',shareId,'가'.repeat(501),'report-key-'+tag+'-too-long'),e=>e.status===400&&e.code==='report_reason_required');
  await assert.rejects(()=>service.tagMoments({tag:'',viewerSubjectId:null}),e=>e.status===400&&e.code==='tag_invalid');
  await repo.blockOwner({productId,blockerSubjectId:'reader',blockedSubjectId:'owner-'+tag});
  assert.equal((await repo.listDiscoverable({productId,viewerSubjectId:'reader'})).length,0);
 }finally{await pool.end();}
});
test('탈퇴하면 해당 제품에서 내 무대 소속·담기·표만 지워지고 공유 무대와 구간 배정은 보존된다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 2 });
  try {
    await applySchema(pool);
    const productId = 'lt-' + suffix();
    const otherProductId = productId + '-other';
    const videoId = 'aBcDeFgHiJ1';
    const stages = new Map();
    for (const [product, members] of [[productId, ['leaving', 'remaining']], [otherProductId, ['leaving']]]) {
      const { rows } = await pool.query(
        `INSERT INTO lovetree_stages(product_id, platform, video_id, kind)
         VALUES ($1, 'youtube', $2, 'whole') RETURNING stage_id`, [product, videoId]
      );
      const stageId = rows[0].stage_id;
      stages.set(product, stageId);
      await pool.query(
        `INSERT INTO lovetree_stage_assignments(product_id, key_version, platform, video_id, kind, stage_id)
         VALUES ($1, 1, 'youtube', $2, 'whole', $3)`, [product, videoId, stageId]
      );
      for (const subject of members) {
        const tree = createTree({ subject: '무대', title: '공연', emotion: '설렘', url: 'https://youtu.be/' + videoId });
        await pool.query(
          'INSERT INTO lovetree_workspaces(product_id, subject_id, doc) VALUES ($1, $2, $3)',
          [product, subject, { version: 1, trees: [tree] }]
        );
        await pool.query(
          `INSERT INTO lovetree_stage_moments(product_id, subject_id, tree_id, moment_id, stage_id, source_revision)
           VALUES ($1, $2, $3, $4, $5, 1)`, [product, subject, tree.id, tree.moments[0].id, stageId]
        );
        await pool.query(
          `INSERT INTO lovetree_community_votes(product_id, target_kind, target_id, subject_id)
           VALUES ($1, 'stage', $2, $3)`, [product, stageId, subject]
        );
        await pool.query(
          'INSERT INTO lovetree_stage_saves(product_id, stage_id, subject_id) VALUES ($1, $2, $3)',
          [product, stageId, subject]
        );
      }
    }

    const { tables } = await createAccountRepo(pool).deleteAll({
      productId, subjectId: 'leaving', subjectHash: subjectHash('leaving')
    });
    for (const table of ['lovetree_stage_moments', 'lovetree_stage_saves', 'lovetree_community_votes']) {
      assert.equal(tables[table], 1, table);
      for (const [product, remainingSubject] of [[productId, 'remaining'], [otherProductId, 'leaving']]) {
        const { rows } = await pool.query(`SELECT subject_id FROM ${table} WHERE product_id = $1`, [product]);
        assert.deepEqual(rows, [{ subject_id: remainingSubject }], table);
      }
    }
    for (const table of ['lovetree_stages', 'lovetree_stage_assignments']) {
      for (const [product, stageId] of stages) {
        const { rows } = await pool.query(`SELECT stage_id FROM ${table} WHERE product_id = $1`, [product]);
        assert.deepEqual(rows, [{ stage_id: stageId }], table);
      }
    }
  } finally {
    await pool.end();
  }
});
test('browse reaction counts keep every kind and deletes remove only the requested kind',{skip},async()=>{
 assertIsolatedTestDatabase(DATABASE_URL);const pool=await createPool(DATABASE_URL,{max:3});
 try{
  await applySchema(pool);const repo=createCommunityRepo(pool),tag=suffix(),productId='lt-'+tag,shareId=('r'+tag).padEnd(24,'x').slice(0,24);
  await pool.query(`INSERT INTO lovetree_shares(product_id,share_id,subject_id,tree_id,entry_moment_id,initial_view,discoverable,moment_count) VALUES($1,$2,$3,'tree','moment','book',true,3)`,[productId,shareId,'owner-'+tag]);
  await pool.query(`INSERT INTO lovetree_tree_discover(product_id,subject_id,tree_id,discover) VALUES($1,$2,'tree',true)`,[productId,'owner-'+tag]);
  await pool.query(`INSERT INTO lovetree_tree_visibility(product_id,subject_id,tree_id,visibility) VALUES($1,$2,'tree','public')`,[productId,'owner-'+tag]);
  const card=async viewer=>{const rows=await repo.listDiscoverableSummaries({productId,viewerSubjectId:viewer});return rows.find(row=>row.share.shareId===shareId);};
  await repo.setReaction({productId,shareId,subjectId:'reader-a',kind:'like',enabled:true});
  const first=await card('reader-a');
  assert.deepEqual(first.stats.reactions,{heart:0,like:1,love:0,laugh:0,wow:0,sad:0,angry:0});
  assert.deepEqual(first.stats.mine,['like']);
  await repo.setReaction({productId,shareId,subjectId:'reader-b',kind:'heart',enabled:true});
  await repo.setReaction({productId,shareId,subjectId:'reader-a',kind:'love',enabled:true});
  const both=await card('reader-a');
  assert.equal(both.stats.reactions.heart,1);assert.equal(both.stats.reactions.like,1);assert.equal(both.stats.reactions.love,1);
  assert.deepEqual([...both.stats.mine].sort(),['like','love']);
  await repo.setReaction({productId,shareId,subjectId:'reader-a',kind:'like',enabled:false});
  const afterDelete=await card('reader-a');
  assert.deepEqual(afterDelete.stats.reactions,{heart:1,like:0,love:1,laugh:0,wow:0,sad:0,angry:0});
  assert.deepEqual(afterDelete.stats.mine,['love']);
  await repo.setReaction({productId,shareId,subjectId:'reader-a',kind:'love',enabled:false});
  await repo.setReaction({productId,shareId,subjectId:'reader-a',kind:'like',enabled:true});
  const switched=await card('reader-a');
  assert.deepEqual(switched.stats.mine,['like']);
  assert.equal(switched.stats.reactions.like,1);assert.equal(switched.stats.reactions.love,0);
  await repo.setReaction({productId,shareId,subjectId:'reader-a',kind:'heart',enabled:true});
  await repo.setReaction({productId,shareId,subjectId:'reader-a',kind:'heart',enabled:false});
  const heartOff=await card('reader-a');
  assert.deepEqual(heartOff.stats.mine,['like']);
  assert.equal(heartOff.stats.reactions.heart,1);
 }finally{await pool.end();}
});
test('#538 둘러보기 SQL: 소개 켬 + 순간 최소 수 이상·트리당 한 행·비공개 제외·숨김은 트리 단위(261116 대표 결정)',{skip},async()=>{
 assertIsolatedTestDatabase(DATABASE_URL);const pool=await createPool(DATABASE_URL,{max:3});
 try{
  await applySchema(pool);const repo=createCommunityRepo(pool),visibility=createTreeVisibilityRepo(pool),discover=createTreeDiscoverRepo(pool),tag=suffix(),productId='lt-'+tag;
  const insert=async(shareId,subjectId,treeId,{origin='owner',momentCount=3,discoverable=false,visible=true})=>{
   await pool.query(`INSERT INTO lovetree_shares(product_id,share_id,subject_id,tree_id,entry_moment_id,initial_view,discoverable,origin,moment_count) VALUES($1,$2,$3,$4,'moment','book',$5,$6,$7)`,
    [productId,shareId,subjectId,treeId,discoverable,origin,momentCount]);
   if(visible)await visibility.set({productId,subjectId,treeId,visibility:'public'});
  };
  const sid=prefix=>(prefix+tag).padEnd(24,'x').slice(0,24);
  const listedTrees=async()=>(await repo.listDiscoverable({productId})).map(row=>row.treeId).sort();
  await insert(sid('auto3'),'own-a','tree-a',{});await discover.set({productId,subjectId:'own-a',treeId:'tree-a',discover:true}); // 켬 → 나온다
  await insert(sid('own3'),'own-b','tree-b',{origin:'owner',discoverable:true});await discover.set({productId,subjectId:'own-b',treeId:'tree-b',discover:true}); // 옛 스위치 행도 소개 표가 켜져야 나온다
  await insert(sid('two'),'own-c','tree-c',{momentCount:1});await discover.set({productId,subjectId:'own-c',treeId:'tree-c',discover:true}); // 1개 → 안 나온다
  await insert(sid('off'),'own-f','tree-f',{});                             // 기본 꺼짐 → 안 나온다
  await insert(sid('priv'),'own-d','tree-d',{});await discover.set({productId,subjectId:'own-d',treeId:'tree-d',discover:true}); // 켜도 비공개는 안 나온다
  await visibility.set({productId,subjectId:'own-d',treeId:'tree-d',visibility:'private'});
  await insert(sid('dupO'),'own-e','tree-e',{origin:'owner',discoverable:true});await discover.set({productId,subjectId:'own-e',treeId:'tree-e',discover:true}); // 같은 트리에
  await insert(sid('dupA'),'own-e','tree-e',{});                            // 같은 트리의 둘째 행 → 한 행만
  assert.deepEqual(await listedTrees(),['tree-a','tree-b','tree-e'],'1개·비공개·소개 꺼짐은 빠지고 트리당 한 행만');
  const dup=(await repo.listDiscoverable({productId})).find(row=>row.treeId==='tree-e');
  assert.equal(dup.shareId,sid('dupA'),'트리당 가장 나중에 만든 행을 고른다');
  // 숨김은 트리 단위: 자동 행을 숨겨도 같은 트리의 옛 행으로 다시 나오지 않는다.
  await pool.query(`INSERT INTO lovetree_community_hidden_shares(product_id,share_id,hidden_by) VALUES($1,$2,'admin')`,[productId,sid('dupA')]);
  assert.deepEqual(await listedTrees(),['tree-a','tree-b']);
  // 고객이 끄면 빠지고, 다시 켜면 돌아온다(무료 — 재실행 안전).
  await discover.set({productId,subjectId:'own-a',treeId:'tree-a',discover:false});
  assert.deepEqual(await listedTrees(),['tree-b'],'끄면 목록에서 빠진다');
  await discover.set({productId,subjectId:'own-a',treeId:'tree-a',discover:true});
  assert.deepEqual(await listedTrees(),['tree-a','tree-b'],'다시 켜면 목록에 돌아온다');
 }finally{await pool.end();}
});

// #655 2차: 운영센터 전체 숫자의 집계 질의. 실제 PostgreSQL 이 메모리 모형과 같은 숫자를 내는지 함께 본다.
test('운영센터 전체 숫자 집계: 계정·트리·순간·공개·둘러보기·AI 테스터를 한 번의 집계로 세고 메모리 모형과 같다',{skip},async()=>{
 assertIsolatedTestDatabase(DATABASE_URL);const pool=await createPool(DATABASE_URL,{max:3});
 try{
  await applySchema(pool);const tag=suffix(),productId='lt-'+tag;
  const REAL_ONE='sub_a'+tag,REAL_TWO='sub_b'+tag,AI_ONE='sub_c'+tag;
  const recent=new Date(Date.now()-3600e3).toISOString(),old='2026-05-01T00:00:00.000Z';
  const tree=(id,subject,moments,createdAt=old)=>({id,subject,title:'나무 '+id,coverMomentId:'',coverDesign:'',inbox:false,createdAt,updatedAt:createdAt,
    moments:moments.map((createdAt,index)=>({id:`${id}-m${index}`,parentId:null,links:[],title:'순간',note:'',emotion:'설렘',date:'2026-05-01',url:'',createdAt}))});
  const docs=new Map([
    [REAL_ONE,{version:1,trees:[tree('t1','윤슬',[recent,old]),tree('t2','윤슬',[old])]}],
    [REAL_TWO,{version:1,trees:[tree('t3','윤슬',[recent],recent)]}],
    [AI_ONE,{version:1,trees:[tree('t4','윤슬',[old,old,old])]}]
  ]);
  for(const [subjectId,doc] of docs)await pool.query('INSERT INTO lovetree_workspaces(product_id,subject_id,doc) VALUES($1,$2,$3::jsonb)',[productId,subjectId,JSON.stringify(doc)]);
  // AI 테스터 역할과 공유 행. '계정'과 '새 계정'은 로그인 표(lovetree_account_emails)의
  // created_at(첫 로그인 시각 = 가입일)으로 가른다 — 문서를 하나도 안 쓴 로그인만 계정도 센다.
  await pool.query("INSERT INTO lovetree_product_roles(product_id,subject_id,role) VALUES($1,$2,'ai_customer')",[productId,AI_ONE]);
  const LOGIN_ONLY='sub_d'+tag;
  // #671: 레인 시험 계정 표식 tester — 실제 사용자와 갈라 센다.
  const TESTER_ONE='sub_e'+tag;
  await pool.query("INSERT INTO lovetree_product_roles(product_id,subject_id,role) VALUES($1,$2,'tester')",[productId,TESTER_ONE]);
  const login=(subjectId,createdAt)=>pool.query('INSERT INTO lovetree_account_emails(product_id,subject_id,email,created_at) VALUES($1,$2,$3,$4)',[productId,subjectId,subjectId+'@example.test',createdAt]);
  await login(REAL_ONE,old);
  await login(REAL_TWO,old);
  await login(AI_ONE,old);
  await login(LOGIN_ONLY,recent);
  await login(TESTER_ONE,recent);
  await pool.query('INSERT INTO lovetree_workspaces(product_id,subject_id,doc) VALUES($1,$2,$3::jsonb)',[productId,TESTER_ONE,JSON.stringify({version:1,trees:[{id:'t5',createdAt:recent,moments:[{id:'t5-m0',createdAt:recent},{id:'t5-m1',createdAt:recent}]}]})]);
  const share=(shareId,subjectId,treeId,momentCount,createdDaysAgo)=>pool.query(
    `INSERT INTO lovetree_shares(product_id,share_id,subject_id,tree_id,entry_moment_id,initial_view,origin,moment_count,created_at)
     VALUES($1,$2,$3,$4,$5,'book','owner',$6,now()-($7||' days')::interval)`,[productId,shareId,subjectId,treeId,treeId+'-m0',momentCount,String(createdDaysAgo)]);
  await share(('s1'+tag).padEnd(24,'x').slice(0,24),REAL_ONE,'t1',3,30);
  await share(('s2'+tag).padEnd(24,'x').slice(0,24),REAL_ONE,'t2',1,30);
  await share(('s3'+tag).padEnd(24,'x').slice(0,24),AI_ONE,'t4',3,30);
  await share(('s4'+tag).padEnd(24,'x').slice(0,24),REAL_TWO,'t3',3,0);
  // 2026-11-16 대표 결정: 소개 켬 트리만 둘러보기 숫자에 센다 — t1·t4는 켜고, t2(1개)도 켜 보아 순간 수 조건을 함께 본다.
  await pool.query(`INSERT INTO lovetree_tree_discover(product_id,subject_id,tree_id,discover) VALUES($1,$2,'t1',true),($1,$3,'t4',true),($1,$2,'t2',true)`,[productId,REAL_ONE,AI_ONE]);
  await pool.query(`INSERT INTO lovetree_tree_visibility(product_id,subject_id,tree_id,visibility) VALUES($1,$2,'t1','public'),($1,$2,'t2','public'),($1,$3,'t4','public')`,[productId,REAL_ONE,AI_ONE]);
  // 비공개 트리는 공유 행이 있어도 공개·둘러보기에서 빠진다.
  await pool.query("INSERT INTO lovetree_tree_visibility(product_id,subject_id,tree_id,visibility) VALUES($1,$2,'t3','private')",[productId,REAL_TWO]);

  const stats=await createStatsRepo(pool).aggregate({productId,since:new Date(Date.now()-7*86400e3).toISOString()});
  // #743: 트리 계열 카드의 펼침 내역에 쓰는 제목 목록(최대 20)도 같은 집계에서 온다 — 제목만 싣는다.
  // t5는 제목이 없어 목록에서 빠진다(빈 이름을 지어내지 않는다). 순서는 제목·id 순(두 구현 같은 규칙).
  assert.deepEqual(stats,{
    accountsReal:3,accountsAi:1,accountsTester:1,accountsNewReal:1,accountsNewAi:0,accountsNewTester:1,
    treesReal:3,treesAi:1,treesTester:1,
    momentsReal:4,momentsAi:3,momentsTester:2,momentsNewReal:2,momentsNewAi:0,momentsNewTester:2,
    publicReal:2,publicAi:1,publicTester:0,
    featuredReal:1,featuredAi:1,featuredTester:0,
    treesTitles:['나무 t1','나무 t2','나무 t3','나무 t4'],
    publicTitles:['나무 t1','나무 t2','나무 t4'],
    featuredTitles:['나무 t1','나무 t4'],
    // #2407: 이 시험 자료에는 seen·탈퇴 행이 없어 접속자·탈퇴는 모두 0이다(메모리 모형과 같은 뜻).
    activeToday:0,activeWindow:0,withdrawalsRequested:0,withdrawalsCompleted:0
  });

  // 같은 자료를 메모리 저장소로도 쌓아 두 구현이 같은 숫자를 내는지 본다(계약이 갈라지면 여기서 걸린다).
  const workspaceRepo=createMemoryWorkspaceRepo();
  let writes=0;
  for(const [subjectId,doc] of docs)await workspaceRepo.commit({productId,subjectId,doc,expectedRevision:0,clientKey:'k'+(++writes),requestHash:'a'.repeat(64)});
  const accountRepo=createMemoryAccountRepo();
  for(const [subjectId,createdAt] of [[REAL_ONE,old],[REAL_TWO,old],[AI_ONE,old],[LOGIN_ONLY,recent],[TESTER_ONE,recent]]){
    await accountRepo.upsertEmail({productId,subjectId,email:subjectId+'@example.test',at:createdAt});
  }
  const shareRepo=createMemoryShareRepo({now:Date.now()-30*86400e3});
  for(const [subjectId,treeId,momentCount,daysAgo] of [[REAL_ONE,'t1',3,30],[REAL_ONE,'t2',1,30],[AI_ONE,'t4',3,30],[REAL_TWO,'t3',3,0]]){
    await shareRepo.create({productId,subjectId,shareId:'m'+subjectId+treeId,treeId,entryMomentId:treeId+'-m0',view:'book',momentCount});
  }
  const roleStore=createModelAdminRoleStore();
  await roleStore.assign({productId,subjectId:AI_ONE,role:'ai_customer'});
  await roleStore.assign({productId,subjectId:TESTER_ONE,role:'tester'});
  await workspaceRepo.commit({productId,subjectId:TESTER_ONE,doc:{version:1,trees:[{id:'t5',createdAt:recent,moments:[{id:'t5-m0',createdAt:recent},{id:'t5-m1',createdAt:recent}]}]},expectedRevision:0,clientKey:'k-tester',requestHash:'b'.repeat(64)});
  const visibilityRepo=createMemoryTreeVisibilityRepo();
  await visibilityRepo.set({productId,subjectId:REAL_TWO,treeId:'t3',visibility:'private'});
  for(const [subjectId,treeId] of [[REAL_ONE,'t1'],[REAL_ONE,'t2'],[AI_ONE,'t4']])await visibilityRepo.set({productId,subjectId,treeId,visibility:'public'});
  const memory=await createMemoryStatsRepo({workspaceRepo,shareRepo,accountRepo,roleStore,visibilityRepo}).aggregate({productId,since:new Date(Date.now()-7*86400e3).toISOString()});
  assert.deepEqual(memory,stats);
 }finally{await pool.end();}
});

const week = { since: '2026-11-15T15:00:00.000Z', until: '2026-11-22T15:00:00.000Z' };
const video = (i) => 'V' + String(i).padStart(10, '0');
const clip = (i, fields = {}) => ({ url: 'https://youtu.be/' + video(i), ...fields });

async function voteFixture(t) {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 5 });
  t.after(() => pool.end());
  await applySchema(pool);
  const productId = 'lt-' + suffix();
  const addTree = async (label, clips) => {
    const subjectId = 'private-owner-' + label, shareId = ('public-' + label).padEnd(24, 'x');
    const input = { subject: '공연', emotion: '설렘', title: '장면 ' + label, note: 'unpublished-note' };
    let tree = createTree({ ...input, ...clips[0] });
    for (let i = 1; i < Math.max(3, clips.length); i++) tree = addMoment(tree, { ...input, ...clips[i] }, tree.moments[0].id);
    tree.title = '책 ' + label;
    await pool.query('INSERT INTO lovetree_workspaces(product_id,subject_id,doc) VALUES($1,$2,$3)',
      [productId, subjectId, { version: 1, trees: [tree] }]);
    const source = { productId, subjectId, treeId: tree.id, momentId: tree.moments[0].id, shareId };
    await createShareRepo(pool).create({ ...source, entryMomentId: source.momentId, view: 'book', momentCount: tree.moments.length });
    await createTreeVisibilityRepo(pool).set({ productId, subjectId, treeId: tree.id, visibility: 'public' });
    await createTreeDiscoverRepo(pool).set({ ...source, discover: true });
    return source;
  };
  const index = async () => {
    await createStageIndexRepo(pool).reconcile({ productId });
    const { rows } = await pool.query('SELECT video_id,stage_id FROM lovetree_stages WHERE product_id=$1', [productId]);
    return new Map(rows.map(row => [row.video_id, row.stage_id]));
  };
  const addVotes = (kind, target, subjects, at = week.since) => pool.query(`INSERT INTO lovetree_community_votes
    (product_id,target_kind,target_id,subject_id,voted_at) SELECT $1,$2,$3,s,$4::timestamptz FROM unnest($5::text[]) AS s`,
    [productId, kind, target, at, subjects]);
  return { pool, productId, addTree, index, addVotes, repo: createStageVoteRepo(pool) };
}

test('같은 무대를 다른 트리에서 동시에 담고 해제해도 최초 표·시각은 하나다', { skip }, async (t) => {
  const { pool, productId, addTree, index, addVotes, repo } = await voteFixture(t);
  const sourceA = await addTree('a', [clip(0), clip(0)]), sourceB = await addTree('b', [clip(0)]);
  const stageId = (await index()).get(video(0));
  for (const { shareId, momentId } of [sourceA, sourceB]) {
    assert.deepEqual(await repo.resolveMoment({ productId, shareId, momentId }), { stageId });
  }
  const subjectId = 'reader';
  const options = { productId, stageId, subjectId, ...week, votedAt: week.since };
  const vote = (enabled) => repo.setVote({ ...options, enabled });
  const original = () => pool.query(`SELECT voted_at::text FROM lovetree_community_votes
    WHERE product_id=$1 AND target_kind='stage' AND target_id=$2 AND subject_id=$3`, [productId, stageId, subjectId]);
  for (const result of await Promise.all([vote(true), vote(true), vote(true)])) {
    assert.deepEqual(result, { saved: true, voted: true, weeklyVoters: null });
  }
  const { rows } = await original();
  assert.equal(rows.length, 1);
  await Promise.all([vote(false), vote(true), vote(false)]);
  await vote(false);
  const unsaved = await repo.detail({ ...options, viewerSubjectId: subjectId });
  assert.equal(unsaved.saved, false);
  assert.equal(unsaved.voted, true);
  await addVotes('stage', stageId, ['new-a', 'new-b'], week.until);
  const resaved = await repo.setVote({ ...options, enabled: true, since: week.until,
    until: '2026-11-29T15:00:00Z', votedAt: week.until });
  assert.equal(resaved.weeklyVoters, null, '다음 주의 두 표에 재담기를 더하지 않는다');
  assert.deepEqual((await original()).rows, rows);
  assert.equal((await repo.detail({ ...options, viewerSubjectId: subjectId })).saved, true);
  await createAccountRepo(pool).deleteAll({ productId, subjectId, subjectHash: subjectHash(subjectId) });
  assert.equal(await vote(true), null, '탈퇴 전에 인증했던 요청을 늦게 쓰더라도 표를 되살리지 않는다');
  assert.equal((await original()).rowCount, 0);
  assert.equal((await pool.query('SELECT 1 FROM lovetree_stage_saves WHERE product_id=$1 AND subject_id=$2',
    [productId, subjectId])).rowCount, 0);
});

test('실제 가입 기록으로 7일 직전 PUT은 403, 정확히 7일인 PUT은 최초 시각을 남긴다', { skip }, async (t) => {
  const { pool, productId, addTree, index, addVotes, repo } = await voteFixture(t);
  await addTree('age', [clip(0)]);
  const stageId = (await index()).get(video(0)), subjectId = 'reader';
  const accounts = createAccountRepo(pool);
  await accounts.upsertEmail({ productId, subjectId, email: subjectId + '@' + 'example.invalid' });
  const signedUp = await accounts.createdAtFor({ productId, subjectId });
  let at = signedUp.getTime() + 7 * 86400000 - 1;
  const service = createCommunityService({ productId, stageVoteRepo: repo, signupAtFor: accounts.createdAtFor, now: () => at });
  const handle = createCommunityHandler({ productId, service, authenticate: async () => ({ productId, subjectId }) });
  const put = () => handle({ method: 'PUT', path: '/api/community/stages/' + stageId + '/vote', headers: {} });
  const counts = async () => (await pool.query(`SELECT
    (SELECT count(*)::int FROM lovetree_stage_saves WHERE product_id=$1) AS saved,
    (SELECT count(*)::int FROM lovetree_community_votes WHERE product_id=$1) AS votes`, [productId])).rows[0];
  const denied = await put();
  assert.equal(denied.status, 403);
  assert.equal(denied.body.error.code, 'vote_too_new');
  assert.deepEqual(await counts(), { saved: 0, votes: 0 });
  at++;
  await addVotes('stage', stageId, ['prior-a', 'prior-b'], new Date(at));
  const accepted = await put();
  assert.equal(accepted.status, 200);
  assert.deepEqual(accepted.body, { saved: true, voted: true, weeklyVoters: 3 });
  assert.deepEqual(await counts(), { saved: 1, votes: 3 });
  const { rows } = await pool.query('SELECT voted_at FROM lovetree_community_votes WHERE product_id=$1 AND subject_id=$2', [productId, subjectId]);
  assert.equal(rows[0].voted_at.getTime(), at);
});

test('무대 담기 커밋이 실패하면 담기 상태와 최초 표가 함께 롤백된다', { skip }, async (t) => {
  const { pool, productId, addTree, index } = await voteFixture(t);
  await addTree('rollback', [clip(0)]);
  const stageId = (await index()).get(video(0));
  // 같은 PostgreSQL 세션에서 커밋 직전에 오류를 발생시킨다. 다른 시험의 표·트리거에는 손대지 않는다.
  const failingPool = {
    query: pool.query.bind(pool),
    async connect() {
      const client = await pool.connect();
      return { release: () => client.release(), async query(sql, params) {
        if (sql === 'COMMIT') await client.query('SELECT 1 / 0');
        return client.query(sql, params);
      } };
    }
  };
  const voting = createStageVoteRepo(failingPool);
  await assert.rejects(voting.setVote({ productId, stageId, subjectId: 'reader', enabled: true, ...week }), { code: '22012' });
  for (const table of ['lovetree_stage_saves', 'lovetree_community_votes']) {
    assert.equal((await pool.query(`SELECT 1 FROM ${table} WHERE product_id=$1`, [productId])).rowCount, 0);
  }
});

test('같은 사람의 투표 잠금 대기 중 공개 근거가 회수되면 쓰지 않는다', { skip }, async (t) => {
  const { pool, productId, addTree, index, repo } = await voteFixture(t);
  const source = await addTree('withdrawn', [clip(0)]);
  const stageId = (await index()).get(video(0)), subjectId = 'reader';
  const blocker = await pool.connect();
  let pending, error;
  try {
    await blocker.query('BEGIN');
    await blocker.query("SELECT pg_advisory_xact_lock(hashtext('lovetree-stage-vote'),hashtext($1))",
      [JSON.stringify([productId, subjectId, stageId])]);
    const { pid } = (await blocker.query('SELECT pg_backend_pid() AS pid')).rows[0];
    pending = repo.setVote({ productId, stageId, subjectId, enabled: true, ...week }).catch(e => { error = e; });
    const deadline = Date.now() + 5000;
    for (;;) {
      if (error) throw error;
      const { rows } = await pool.query(`SELECT EXISTS(SELECT 1 FROM pg_locks l WHERE NOT l.granted
        AND l.locktype='advisory' AND $1::int=ANY(pg_blocking_pids(l.pid))) AS waiting`, [pid]);
      if (rows[0].waiting) break;
      assert.ok(Date.now() < deadline, '투표 요청이 같은 주체·무대의 잠금을 기다려야 한다');
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    await createTreeDiscoverRepo(pool).set({ ...source, discover: false });
  } finally {
    await blocker.query('ROLLBACK');
    blocker.release();
    await pending;
  }
  if (error) throw error;
  assert.equal(await pending, null);
  await repo.setVote({ productId, stageId, subjectId, enabled: false, ...week });
  for (const table of ['lovetree_stage_saves', 'lovetree_community_votes']) {
    assert.equal((await pool.query(`SELECT 1 FROM ${table} WHERE product_id=$1`, [productId])).rowCount, 0);
  }
});

test('이번 주 인기 무대는 월요일 KST 경계·3표 문턱·동률과 10개 상한을 지킨다', { skip }, async (t) => {
  const { productId, addTree, index, addVotes, repo } = await voteFixture(t);
  await addTree('rank', [clip(0), ...Array.from({ length: 12 }, (_, i) => clip(i))]);
  const ids = await index(), first = ids.get(video(0)), small = ids.get(video(11));
  await addVotes('stage', first, ['before'], '2026-11-15T14:59:59.999Z');
  await addVotes('stage', first, ['start', 'monday', 'tuesday']);
  await addVotes('stage', first, ['end'], '2026-11-22T14:59:59.999Z');
  await addVotes('stage', first, ['next-week'], week.until);
  await addVotes('tree', first, ['tree-voter']);
  const ties = Array.from({ length: 10 }, (_, i) => ids.get(video(i + 1))).sort();
  for (const id of ties) await addVotes('stage', id, ['reader-a', 'reader-b', 'reader-c']);
  await addVotes('stage', small, ['reader-a', 'reader-b']);
  const items = await repo.popular({ productId, ...week });
  assert.deepEqual(items.map(x => [x.stageId, x.weeklyVoters]), [[first, 4], ...ties.slice(0, 9).map(id => [id, 3])]);
  const hidden = await repo.detail({ productId, stageId: small, ...week });
  assert.equal(hidden.weeklyVoters, null);
  assert.equal(hidden.publicTreeCount, null);
});

test('무대 상세는 볼 수 있는 대표만 보여 주고 현재 트리의 모든 별칭을 목록에서 뺀다', { skip }, async (t) => {
  const { pool, productId, addTree, index, repo } = await voteFixture(t);
  const sources = [];
  for (let i = 0; i < 14; i++) sources.push(await addTree(String(i).padStart(2, '0'), [
    clip(0, { startSeconds: 10 + (i ? 4 : 0), endSeconds: 22 + (i ? 4 : 0) })
  ]));
  const [first, second, third] = sources;
  // 무대 대표는 공유 주소가 가장 작은 트리다. 별칭이 트리 0의 대표로 남도록 트리 0 쪽 이름을 쓴다(#1813).
  const alias = 'public-00-alias'.padEnd(24, 'x');
  const shares = createShareRepo(pool);
  await shares.create({ ...first, shareId: alias, entryMomentId: first.momentId, view: 'book', momentCount: 3 });
  const stageId = (await index()).get(video(0));
  const options = { productId, stageId, ...week };
  assert.deepEqual(await repo.resolveMoment({ productId, shareId: alias, momentId: first.momentId }), { stageId });
  const detail = await repo.detail({ ...options, currentShareId: alias });
  assert.equal(detail.publicTreeCount, 14);
  assert.deepEqual(detail.displayRange, { startSeconds: 10, endSeconds: 22 });
  assert.deepEqual(detail.trees.map(x => x.shareId), sources.slice(1, 13).map(x => x.shareId));
  assert.equal(detail.nextCursor, detail.trees[11].shareId);
  const page2 = await repo.detail({ ...options, currentShareId: alias, afterShareId: detail.nextCursor });
  assert.deepEqual(page2.trees.map(x => x.shareId), [sources[13].shareId]);
  assert.equal(page2.nextCursor, null);
  assert.doesNotMatch(JSON.stringify(detail), /private-owner-|unpublished-note|subject_id|voted_at/);
  await shares.revoke({ ...first, shareId: alias });
  assert.equal(await repo.resolveMoment({ productId, shareId: alias, momentId: first.momentId }), null);
  await pool.query(`INSERT INTO lovetree_community_hidden_shares(product_id,share_id,hidden_by)
    VALUES($1,$2,'moderator')`, [productId, alias]);
  const community = createCommunityRepo(pool);
  await community.blockOwner({ productId, blockerSubjectId: second.subjectId, blockedSubjectId: 'viewer' });
  await community.blockOwner({ productId, blockerSubjectId: 'viewer', blockedSubjectId: third.subjectId });
  const visible = await repo.detail({ ...options, viewerSubjectId: 'viewer' });
  assert.equal(visible.publicTreeCount, 11);
  assert.deepEqual(visible.displayRange, { startSeconds: 14, endSeconds: 26 });
  assert.doesNotMatch(JSON.stringify(visible), /장면 00|책 00/);
  assert.equal(await repo.resolveMoment({ ...first, viewerSubjectId: 'viewer' }), null);
  assert.equal(await repo.resolveMoment({ ...third, viewerSubjectId: 'viewer' }), null);
  await pool.query('DELETE FROM lovetree_tree_discover WHERE product_id=$1', [productId]);
  assert.equal(await repo.detail(options), null);
  assert.deepEqual(await repo.popular({ productId, ...week }), []);
});

test('명예회원 제외 설정은 순위의 공개자와 투표자를 구분하고 개인의 담기 상태를 보존한다', { skip }, async (t) => {
  const { pool, productId, addTree, index, addVotes } = await voteFixture(t);
  const regular = await addTree('regular', [clip(0), clip(2)]);
  const honor = await addTree('honor', [clip(1), clip(2)]);
  await pool.query(`INSERT INTO lovetree_product_roles(product_id,subject_id,role)
    VALUES ($1,$2,'ai_customer'), ($1,'honor-voter','ai_customer')`, [productId, honor.subjectId]);
  const ids = await index(), regularStage = ids.get(video(0)), honorStage = ids.get(video(1)), mixedStage = ids.get(video(2));
  for (const [target, voters] of [[regularStage, ['a', 'b', 'honor-voter']], [honorStage, ['a', 'b', 'c']],
    [mixedStage, ['a', 'b', 'c', 'honor-voter']]]) await addVotes('stage', target, voters);
  await pool.query('INSERT INTO lovetree_stage_saves(product_id,stage_id,subject_id) VALUES($1,$2,$3)',
    [productId, regularStage, 'honor-voter']);
  await addVotes('tree', regular.shareId, ['a', 'b', 'honor-voter']);
  await addVotes('tree', honor.shareId, ['a', 'b', 'c']);
  for (const [env, expected] of [[{}, false], [{ LOVETREE_HAS_REAL_CUSTOMERS: '1' }, true]]) {
    const hasRealCustomers = hasRealCustomersFromEnv(env);
    assert.equal(hasRealCustomers, expected);
    const stages = createStageVoteRepo(pool, { hasRealCustomers });
    const items = await stages.popular({ productId, ...week });
    const counts = Object.fromEntries(items.map(x => [x.stageId, x.weeklyVoters]));
    assert.deepEqual(counts, hasRealCustomers ? { [mixedStage]: 3 } : { [regularStage]: 3, [honorStage]: 3, [mixedStage]: 4 });
    const detail = await stages.detail({ productId, stageId: regularStage, viewerSubjectId: 'honor-voter', ...week });
    assert.deepEqual([detail.saved, detail.voted, detail.weeklyVoters], [true, true, hasRealCustomers ? null : 3]);
    const publicHonor = await stages.detail({ productId, stageId: honorStage, ...week });
    assert.equal(publicHonor.trees[0].aiTester, true);
    const trees = createCommunityRepo(pool, { hasRealCustomers });
    const cards = await trees.listDiscoverableSummaries({ productId, sort: 'popular', weekSince: week.since });
    const treeCounts = Object.fromEntries(cards.map(row => [row.share.shareId, row.stats.weeklyFavorites]));
    assert.deepEqual(treeCounts, hasRealCustomers ? { [regular.shareId]: 2 } : { [regular.shareId]: 3, [honor.shareId]: 3 });
    const weekly = await trees.weeklyVoteCounts({ productId, targetKind: 'tree', since: week.since });
    assert.equal(weekly[regular.shareId], hasRealCustomers ? 2 : 3);
  }
});

// B-08(#1064): 트리 id는 화면이 정하므로 계정끼리 겹칠 수 있다(복원 기록). 둘러보기 질의는
// (계정, 트리)로 묶어 한 행을 고르고 숨김도 (계정, 트리) 범위로만 판정한다.
test('같은 tree_id를 가진 두 계정은 둘 다 소개되고 한쪽 숨김이 다른 쪽에 번지지 않는다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 4 });
  try {
    await applySchema(pool);
    const productId = 'lt-' + suffix();
    const treeId = 'same-tree-' + suffix();
    const shares = createShareRepo(pool);
    const discover = createTreeDiscoverRepo(pool);
    const shareIds = {};
    for (const subjectId of ['owner-a', 'owner-b']) {
      const shareId = ('share-' + subjectId + '-' + suffix()).slice(0, 40);
      await pool.query('INSERT INTO lovetree_workspaces(product_id,subject_id,doc) VALUES($1,$2,$3)',
        [productId, subjectId, { version: 1, trees: [{ id: treeId, moments: [{ id: 'm0' }, { id: 'm1' }, { id: 'm2' }] }] }]);
      await shares.create({ productId, subjectId, shareId, treeId, entryMomentId: 'm0', view: 'book', momentCount: 3 });
      await createTreeVisibilityRepo(pool).set({ productId, subjectId, treeId, visibility: 'public' });
      await discover.set({ productId, subjectId, treeId, discover: true });
      shareIds[subjectId] = shareId;
    }
    const repo = createCommunityRepo(pool);
    // summaries는 {share:{…}} 모양, listDiscoverable은 행 자체(shareRow)를 돌려준다 — 도우미를 나눠 쓴다.
    const subjectsOf = rows => rows.map(row => row.share.subjectId).sort();
    const subjectIdsOf = rows => rows.map(row => row.subjectId).sort();
    // 두 계정 모두 목록에 나온다 — tree_id 겹침으로 한쪽이 가려지지 않는다.
    assert.deepEqual(subjectsOf(await repo.listDiscoverableSummaries({ productId, limit: 10 })), ['owner-a', 'owner-b']);
    assert.deepEqual(subjectIdsOf(await repo.listDiscoverable({ productId, limit: 10 })), ['owner-a', 'owner-b']);
    assert.deepEqual(await repo.discoverTotals({ productId }), { trees: 2, moments: 6 });
    // #1273 5번: 같은 자료에서 목록 수와 집계 수가 같은 기준으로 나온다.
    assert.equal((await repo.discoverTotals({ productId })).trees, (await repo.listDiscoverableSummaries({ productId, limit: 10 })).length);
    // 한쪽 숨김 — 그 계정만 목록에서 내려가고 같은 tree_id의 다른 계정에 번지지 않는다.
    await pool.query('INSERT INTO lovetree_community_hidden_shares(product_id,share_id,hidden_by) VALUES($1,$2,$3)',
      [productId, shareIds['owner-a'], 'moderator']);
    assert.deepEqual(subjectsOf(await repo.listDiscoverableSummaries({ productId, limit: 10 })), ['owner-b']);
    assert.deepEqual(subjectIdsOf(await repo.listDiscoverable({ productId, limit: 10 })), ['owner-b']);
    assert.deepEqual(await repo.discoverTotals({ productId }), { trees: 1, moments: 3 });
    // 숨김 제거 — 두 계정이 다시 나온다.
    await pool.query('DELETE FROM lovetree_community_hidden_shares WHERE product_id=$1', [productId]);
    assert.deepEqual(subjectsOf(await repo.listDiscoverableSummaries({ productId, limit: 10 })), ['owner-a', 'owner-b']);
  } finally {
    await pool.end();
  }
});

test('#1544 Postgres에서도 숨긴 공유 직접 읽기는 없는 공유와 같은 404다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 4 });
  const productId = 'lt-' + suffix();
  try {
    await applySchema(pool);
    const { shareId, tree } = await publishStageTestTree(pool, productId, 'owner', [{ url: stageTestUrl }]);
    const repo = createCommunityRepo(pool);
    const service = createShareService({
      shareRepo: createShareRepo(pool),
      workspaceRepo: createWorkspaceRepo(pool),
      communityRepo: repo,
      productId
    });
    const handle = createShareHandler({
      authenticate: async () => ({ productId, subjectId: 'owner' }),
      service,
      productId
    });
    const read = (id) => handle({ method: 'GET', path: '/api/public/shares/' + id, headers: {}, body: '' });
    const missing = await read('m'.repeat(24));
    assert.equal(missing.status, 404);
    assert.equal((await read(shareId)).status, 200);
    assert.equal(await repo.isHiddenShare({ productId, shareId, subjectId: 'owner', treeId: tree.id }), false);
    await pool.query('INSERT INTO lovetree_community_hidden_shares(product_id,share_id,hidden_by) VALUES($1,$2,$3)', [productId, shareId, 'moderator']);
    assert.equal(await repo.isHiddenShare({ productId, shareId, subjectId: 'owner', treeId: tree.id }), true);
    const hidden = await read(shareId);
    assert.equal(hidden.status, 404);
    assert.deepEqual(hidden.body, missing.body, '응답 본문이 없는 공유와 같다');
    assert.deepEqual(hidden.headers, missing.headers, '응답 머리말이 없는 공유와 같다');
    await pool.query('DELETE FROM lovetree_community_hidden_shares WHERE product_id=$1 AND share_id=$2', [productId, shareId]);
    assert.equal((await read(shareId)).status, 200, '숨김을 풀면 200');
  } finally {
    await pool.query('DELETE FROM lovetree_community_hidden_shares WHERE product_id=$1', [productId]);
    await pool.end();
  }
});

test('공개 피드는 같은 트리의 다른 별칭 숨김도 따라 트리 전체를 제외한다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 3 });
  const productId = 'lt-' + suffix();
  const subjectId = 'owner-' + suffix();
  const autoId = ('auto' + suffix()).padEnd(24, 'a').slice(0, 24);
  const aliasId = ('alias' + suffix()).padEnd(24, 'b').slice(0, 24);
  try {
    await applySchema(pool);
    let tree = createTree({
      subject: '공개 피드', title: '숨김 트리', emotion: '설렘', date: '2026-11-28',
      url: 'https://www.youtube.com/shorts/abcdef12345',
      mediaMetadata: { title: '가짜 쇼츠', channel: '가짜 채널', vertical: true, width: 1080, height: 1920 }
    }, '2026-11-28T00:00:00.000Z');
    tree = { ...tree, moments: tree.moments.map(moment => ({ ...moment, keywords: ['가수:테스트'] })) };
    tree = addMoment(tree, { subject: '공개 피드', title: '둘째', emotion: '설렘', date: '2026-11-28', url: '' }, tree.moments[0].id, '2026-11-28T00:00:00.000Z');
    tree = addMoment(tree, { subject: '공개 피드', title: '셋째', emotion: '설렘', date: '2026-11-28', url: '' }, tree.moments[0].id, '2026-11-28T00:00:00.000Z');
    await pool.query('INSERT INTO lovetree_workspaces(product_id, subject_id, doc) VALUES($1, $2, $3)', [productId, subjectId, { version: 1, trees: [tree] }]);
    const shares = createShareRepo(pool);
    await shares.create({ productId, shareId: aliasId, subjectId, treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', momentCount: 3 });
    // 트리당 대표 행은 가장 나중에 만든 행이다 — 대표를 autoId로 두려고 나중에 만든다(#1813: 자동 행은 더 만들지 않는다).
    await shares.create({ productId, shareId: autoId, subjectId, treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', momentCount: 3 });
    await createTreeVisibilityRepo(pool).set({ productId, subjectId, treeId: tree.id, visibility: 'public' });
    await createTreeDiscoverRepo(pool).set({ productId, subjectId, treeId: tree.id, discover: true });
    const repo = createCommunityRepo(pool);
    const handleRepo = createHandleRepo(pool);
    await handleRepo.create({ productId, subjectId, handle: 'public_fan', source: 'chosen' });
    const service = createCommunityService({
      productId, communityRepo: repo, shareRepo: shares,
      workspaceRepo: createWorkspaceRepo(pool), visibilityRepo: createTreeVisibilityRepo(pool), handleRepo
    });
    assert.deepEqual((await repo.listPublicTagShares({ productId, viewerSubjectId: null })).map(row => row.shareId), [autoId]);
    assert.equal((await service.moments({ viewerSubjectId: null, shareId: autoId })).items.length, 1);
    assert.deepEqual((await service.moments({ ownerHandle: 'PUBLIC_FAN' })).items.map(item=>item.owner),[{handle:'public_fan'}]);
    assert.deepEqual((await service.moments({ ownerHandle: 'public_fan', viewerSubjectId: subjectId })).items,[]);
    assert.equal((await service.tagMoments({ tag: '가수:테스트', viewerSubjectId: null })).items.length, 1);
    assert.equal((await service.discover({ query: '숨김 트리' })).items.length, 1);
    assert.equal((await service.discover({ sort: 'popular' })).items.length, 1);

    await pool.query('INSERT INTO lovetree_community_hidden_shares(product_id, share_id, hidden_by) VALUES($1, $2, $3)', [productId, aliasId, 'moderator']);
    assert.equal(await repo.isHiddenShare({ productId, shareId: autoId, subjectId, treeId: tree.id }), true);
    assert.deepEqual(await repo.listPublicTagShares({ productId, viewerSubjectId: null }), []);
    assert.deepEqual((await service.moments({ viewerSubjectId: null, shareId: autoId })).items, []);
    assert.deepEqual((await service.moments({ ownerHandle: 'public_fan' })).items, []);
    assert.deepEqual((await service.tagMoments({ tag: '가수:테스트', viewerSubjectId: null })).items, []);
    assert.deepEqual(await repo.listDiscoverable({ productId, viewerSubjectId: null }), []);
    assert.deepEqual(await repo.listDiscoverableSummaries({ productId, viewerSubjectId: null, sort: 'popular' }), []);
    assert.deepEqual((await service.discover({ query: '숨김 트리' })).items, []);
    assert.deepEqual((await service.discover({ sort: 'popular' })).items, []);
  } finally {
    await pool.query('DELETE FROM lovetree_community_hidden_shares WHERE product_id=$1', [productId]);
    await pool.query('DELETE FROM lovetree_account_handles WHERE product_id=$1', [productId]);
    await pool.end();
  }
});

test('PostgreSQL에서 숨긴 공유의 커뮤니티 결과와 저장 행을 보호한다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool=await createPool(DATABASE_URL,{max:4}),productId='lt-'+suffix();
  try {
    await applySchema(pool);
    const {shareId}=await publishStageTestTree(pool,productId,'owner',[{url:stageTestUrl}]);
    const communityRepo=createMomentCommunityRepo(createCommunityRepo(pool),pool),shareRepo=createShareRepo(pool),workspaceRepo=createWorkspaceRepo(pool);
    const authenticate=async request=>({productId,subjectId:request.headers?.account||'viewer'});
    const treeService=createCommunityService({communityRepo,shareRepo,workspaceRepo,productId});
    const momentService=createMomentCommunityService({communityRepo,shareRepo,workspaceRepo,productId});
    const treeHandler=createCommunityHandler({authenticate,service:treeService,productId});
    const handle=createMomentCommunityHandler({authenticate,service:momentService,productId,fallback:treeHandler});
    const request=(method,path,body,key)=>handle({method,path,headers:{account:'viewer',...(body?{'content-type':'application/json'}:{}),...(key?{'idempotency-key':key}:{})},body:body?JSON.stringify(body):''});
    const base='/api/community/shares/'+shareId;
    const treeComment=await request('POST',base+'/comments',{body:'기존 댓글'},'pg-tree-comment-0001');
    assert.equal(treeComment.status,201);
    const momentComment=await request('POST',base+'/moments/m0/comments',{body:'기존 순간 댓글'},'pg-moment-comment-0001');
    assert.equal(momentComment.status,201);
    const counts=async()=>({
      comments:Number((await pool.query('SELECT count(*) AS n FROM lovetree_community_comments WHERE product_id=$1 AND share_id=$2',[productId,shareId])).rows[0].n),
      reactions:Number((await pool.query('SELECT count(*) AS n FROM lovetree_community_reactions WHERE product_id=$1 AND share_id=$2',[productId,shareId])).rows[0].n),
      reports:Number((await pool.query('SELECT count(*) AS n FROM lovetree_community_reports WHERE product_id=$1 AND share_id=$2',[productId,shareId])).rows[0].n)
    });
    await pool.query('INSERT INTO lovetree_community_hidden_shares(product_id,share_id,hidden_by) VALUES($1,$2,$3)',[productId,shareId,'moderator']);
    const before=await counts();
    const routes=[
      ['GET',base+'/comments'],
      ['POST',base+'/comments',{body:'새 댓글'},'pg-tree-comment-0002'],
      ['PUT',base+'/reaction',{kind:'heart'}],
      ['POST',base+'/report',{reason:'관리 검토'},'pg-tree-report-0001'],
      ['PATCH','/api/community/comments/'+treeComment.body.comment.id,{body:'수정'}],
      ['DELETE','/api/community/comments/'+treeComment.body.comment.id],
      ['GET',base+'/moments/m0'],
      ['GET',base+'/moments/m0/comments'],
      ['POST',base+'/moments/m0/comments',{body:'새 순간 댓글'},'pg-moment-comment-0002'],
      ['PUT',base+'/moments/m0/reaction',{kind:'heart'}],
      ['DELETE',base+'/moments/m0/reaction'],
      ['PATCH','/api/community/comments/'+momentComment.body.comment.id,{body:'수정'}],
      ['DELETE','/api/community/comments/'+momentComment.body.comment.id],
      ['POST',base+'/moments/m0/comments/'+momentComment.body.comment.id+'/report',{reason:'관리 검토'},'pg-moment-report-0001']
    ];
    for(const [method,path,body,key] of routes) {
      const response=await request(method,path,body,key);
      assert.equal(response.status,404,method+' '+path);
    }
    assert.deepEqual(await counts(),before,'기존 저장 행 수 유지');
  } finally {
    await pool.query('DELETE FROM lovetree_community_hidden_shares WHERE product_id=$1',[productId]);
    await pool.end();
  }
});

for(const [kind,batch] of [['기존',false],['묶음',true]]){
 test('PostgreSQL '+kind+' 공개 순간 통계 읽기는 순간·트리·차단·숨김·로그아웃 경계를 지킨다',{skip},async()=>{
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool=await createPool(DATABASE_URL,{max:3}),productId='lt-'+suffix();
  try{
   await applySchema(pool);
   const {shareId,tree}=await publishStageTestTree(pool,productId,'owner',[{url:stageTestUrl}]);
   let queries=0;
   const db={query:(...args)=>{queries+=1;return pool.query(...args);},connect:()=>pool.connect()};
   const visibilityRepo=createTreeVisibilityRepo(db);
   const communityRepo=createMomentCommunityRepo(createCommunityRepo(db),db);
   const service=createMomentCommunityService({productId,workspaceRepo:createWorkspaceRepo(db),shareRepo:createShareRepo(db),visibilityRepo,communityRepo});
   const authenticate=async request=>{
    const subjectId=request.headers.account;
    if(!subjectId)throw new ApiError(401,'unauthenticated','로그인이 필요해요.');
    return {productId,subjectId};
   };
   const handle=createMomentCommunityHandler({authenticate,service,productId});
   const privateTree=createTree({subject:'나만 보기',title:'비공개 순간',emotion:'설렘'});
   const momentId=tree.moments[0].id,privateId=privateTree.moments[0].id;
   await pool.query('UPDATE lovetree_workspaces SET doc=$3 WHERE product_id=$1 AND subject_id=$2',[productId,'owner',{version:1,trees:[tree,privateTree]}]);
   const listPath='/api/community/shares/'+shareId+'/moments';
   const read=(account,id=momentId)=>handle({method:'GET',path:batch?listPath:listPath+'/'+id,headers:{account}});
   const stats=response=>batch?response.body.stats.find(row=>row.momentId===momentId):response.body;

   await pool.query("INSERT INTO lovetree_product_roles(product_id,subject_id,role,granted_by) VALUES($1,'tester',$2,'fixture'),($1,'honor',$3,'fixture')",[productId,ROLE_TESTER,ROLE_AI_CUSTOMER]);
   const scope={productId,shareId};
   for(const subjectId of ['viewer','tester','honor']){
    await communityRepo.setMomentReaction({...scope,momentId,subjectId,enabled:true});
    await communityRepo.createMomentComment({...scope,momentId,subjectId,commentId:subjectId,clientKey:subjectId,body:'시험 댓글'});
   }
   await communityRepo.setMomentReaction({...scope,momentId:privateId,subjectId:'viewer',enabled:true});
   await communityRepo.createMomentComment({...scope,momentId,subjectId:'visitor',commentId:'hidden',clientKey:'hidden',body:'숨긴 댓글'});
   await pool.query("UPDATE lovetree_community_comments SET status='hidden' WHERE product_id=$1 AND comment_id='hidden'",[productId]);

   queries=0;
   const guest=await read();
   assert.equal(queries,7,'공유·숨김·숨긴 순간·공개·문서·순간 통계·AI 받기 설정(#2246)을 각각 한 번만 묻는다 (#2351)');
   assert.equal(guest.status,200);
   const expected={hearts:2,aiHearts:1,comments:2,hearted:false};
   if(batch){
    assert.match(guest.headers['cache-control'],/no-store/);
    assert.deepEqual(guest.body.stats.map(row=>row.momentId),tree.moments.map(moment=>moment.id));
    assert.deepEqual(stats(guest),{momentId,...expected});
   }else{
    assert.deepEqual(stats(guest),expected);
    assert.equal((await read(null,privateId)).body.error.code,'moment_not_found');
   }
   for(const account of ['viewer','tester'])assert.equal(stats(await read(account)).hearted,true);
   const visibility={productId,subjectId:'owner',treeId:tree.id};
   await visibilityRepo.set({...visibility,visibility:'private'});
   assert.equal((await read()).body.error.code,'share_private');
   await visibilityRepo.set({...visibility,visibility:'public'});
   await communityRepo.blockOwner({productId,blockerSubjectId:'viewer',blockedSubjectId:'owner'});
   await communityRepo.blockOwner({productId,blockerSubjectId:'owner',blockedSubjectId:'blocked'});
   for(const account of ['viewer','blocked'])assert.equal((await read(account)).body.error.code,'share_unviewable');
   assert.deepEqual((await read()).body,guest.body);
   await communityRepo.upsertViewerHide({...scope,subjectId:'visitor',kind:'tree',itemId:shareId,title:'시험 트리',hiddenAt:new Date().toISOString()});
   assert.equal((await communityRepo.listViewerHides({productId,subjectId:'visitor'}))[0].id,shareId);
   assert.deepEqual((await read('visitor')).body,guest.body);
   await pool.query('INSERT INTO lovetree_community_hidden_shares(product_id,share_id,hidden_by) VALUES($1,$2,$3)',[productId,shareId,'moderator']);
   for(const account of [null,'visitor'])assert.equal((await read(account)).body.error.code,'share_not_found');
  }finally{
   await pool.end();
  }
 });
}

test('#1549 공개 순간 목록의 잘못된 값은 Postgres에서도 빈 목록으로 처리된다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 3 });
  try {
    await applySchema(pool);
    const productId = 'lt-' + suffix();
    const service = createCommunityService({
      productId,
      communityRepo: createCommunityRepo(pool),
      shareRepo: createShareRepo(pool),
      workspaceRepo: createWorkspaceRepo(pool),
      visibilityRepo: createTreeVisibilityRepo(pool)
    });
    const handle = createCommunityHandler({ productId, service, authenticate: async () => null });
    for (const query of ['limit=abc', 'exclude=,,,', 'shareId=bad']) {
      const response = await handle({ method: 'GET', path: '/api/public/moments', headers: {}, query: new URLSearchParams(query) });
      assert.equal(response.status, 200, query);
      assert.deepEqual(response.body.items, [], query);
    }
  } finally {
    await pool.end();
  }
});

test('공유 상태와 차단 관계를 소식 집계와 즐겨찾기 목록에 함께 적용한다', {skip}, async()=>{
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool=await createPool(DATABASE_URL,{max:3});
  try {
    await applySchema(pool);
    const productId='lt-'+suffix();
    const {tree,shareId}=await publishStageTestTree(pool,productId,'alice',[{url:stageTestUrl}]);
    const communityRepo=createMyNewsRepo(createCommunityRepo(pool),pool);
    const news=createMyNewsService({communityRepo,workspaceRepo:createWorkspaceRepo(pool),productId});
    const viewer={productId,subjectId:'bob'}, owner={productId,subjectId:'alice',treeId:tree.id};
    await communityRepo.setFavorite({...viewer,shareId,enabled:true});
    assert.deepEqual(await communityRepo.listFavorites(viewer),[shareId]);
    await createTreeVisibilityRepo(pool).set({...owner,visibility:'public'});
    assert.equal((await news.unread('alice')).unreadCount,1);
    assert.equal((await news.list('alice')).lines[0].shareId,shareId);
    const row=await communityRepo.createComment({...viewer,shareId,commentId:'comment',body:'공개 댓글',clientKey:'owner-delete'});
    assert.equal(await communityRepo.deleteComment({productId,subjectId:'third',commentId:row.id}),null);
    assert.equal((await communityRepo.deleteComment({...owner,commentId:row.id})).status,'deleted');
    assert.deepEqual((await news.list('bob')).lines,[]);
    const visibility=createTreeVisibilityRepo(pool);
    await visibility.set({...owner,visibility:'private'});
    assert.deepEqual((await news.list('alice')).lines,[]);
    assert.deepEqual(await communityRepo.listFavorites(viewer),[]);
    await visibility.set({...owner,visibility:'public'});
    assert.deepEqual(await communityRepo.listFavorites(viewer),[shareId]);
    await communityRepo.blockOwner({productId,blockerSubjectId:'alice',blockedSubjectId:'bob'});
    assert.deepEqual((await news.list('alice')).lines,[]);
    assert.deepEqual(await communityRepo.listFavorites(viewer),[]);
  } finally { await pool.end(); }
});

// #2840: 팔로우 소식 줄 — 실제 PostgreSQL에서 팔로우 표의 created_at으로 팔로워마다 한 줄, AI 숨김·안 읽은 수·끊었다 다시 팔로우 한 줄.
test('#2840 PostgreSQL 내 소식은 팔로우 표에서 팔로워마다 한 줄을 만들고 AI 범위·끊었다 다시 팔로우를 지킨다', {skip}, async()=>{
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool=await createPool(DATABASE_URL,{max:3});
  const productId='lt-'+suffix();
  let clock=Date.parse('2026-12-01T02:00:00.000Z');
  try {
    await applySchema(pool);
    const communityRepo=createMyNewsRepo(createCommunityRepo(pool),pool);
    const alice='alice-'+productId,bob='bob-'+productId,ai='ai-'+productId,tester='tester-'+productId;
    const handles={[alice]:'alice_pg',[bob]:'bob_pg',[ai]:'ai_pg',[tester]:'tester_pg'};
    const handleRepo={
      subjectForHandle:async({handle})=>Object.entries(handles).find(([,value])=>value===handle)?.[0]||null,
      handlesFor:async({subjectIds})=>new Map(subjectIds.filter(id=>handles[id]).map(id=>[id,{handle:handles[id],email:id+'@example.test',displayName:'비공개 이름'}]))
    };
    const news=createMyNewsService({communityRepo,workspaceRepo:createWorkspaceRepo(pool),productId,now:()=>clock,handleRepo});
    await pool.query(`INSERT INTO lovetree_product_roles(product_id,subject_id,role) VALUES($1,$2,'ai_customer'),($1,$3,'tester')`,[productId,ai,tester]);
    const follow=(follower,at)=>pool.query(`INSERT INTO lovetree_community_follows(product_id,follower_subject_id,followee_subject_id,created_at) VALUES($1,$2,$3,$4)`,[productId,follower,alice,at]);
    const at1='2026-12-01T01:00:00.000Z',at2='2026-12-02T01:00:00.000Z';
    await follow(bob,at1); await follow(ai,at1); await follow(tester,at1);
    assert.equal((await news.unread(alice)).unreadCount,2,'사람·AI 팔로우 두 줄만 센다(시험 계정 제외)');
    const list=await news.list(alice);
    const follows=lines=>lines.filter(line=>line.kind==='follow');
    const first=follows(list.lines);
    assert.equal(first.length,2);
    const byHandle=Object.fromEntries(first.map(line=>[line.actorHandles[0],line]));
    assert.deepEqual(Object.keys(byHandle).sort(),['ai_pg','bob_pg']);
    for(const line of first){
      assert.equal(line.day,'2026-12-01');
      assert.equal(line.targetKind,'member');
      assert.equal(line.count,1);
      assert.equal(line.shareId,'');
      assert.equal(line.treeId,'');
      assert.equal(line.momentId,'');
      assert.equal(line.owner,undefined);
      assert.ok(line.id.startsWith('follow|')&&!line.id.includes(productId),'줄 id 에 내부 계정 ID 가 없다');
    }
    assert.equal(byHandle.ai_pg.aiCount,1);
    assert.equal(byHandle.bob_pg.aiCount,0);
    assert.ok(!JSON.stringify(list).includes('@example.test'));
    assert.equal((await news.unread(alice)).unreadCount,0,'목록을 열면 0');
    // 받는 범위: 댓글 빼기는 팔로우 줄을 남기고, 안 받음은 AI 팔로우 줄을 숨긴다.
    await communityRepo.setAiReactionSettings({productId,subjectId:alice,scope:'no_comments'});
    assert.deepEqual(follows((await news.list(alice)).lines).map(line=>line.actorHandles[0]).sort(),['ai_pg','bob_pg']);
    await communityRepo.setAiReactionSettings({productId,subjectId:alice,receiveAi:false});
    assert.deepEqual(follows((await news.list(alice)).lines).map(line=>line.actorHandles[0]),['bob_pg'],'안 받음은 AI 팔로우 줄을 숨긴다');
    await communityRepo.setAiReactionSettings({productId,subjectId:alice,receiveAi:true,scope:'all'});
    // 끊었다 다시 팔로우하면 다음 날 새 시각 한 줄이다(쌓이지 않는다).
    await pool.query('DELETE FROM lovetree_community_follows WHERE product_id=$1 AND follower_subject_id=$2 AND followee_subject_id=$3',[productId,bob,alice]);
    clock=Date.parse('2026-12-02T02:00:00.000Z');
    await follow(bob,at2);
    assert.equal((await news.unread(alice)).unreadCount,1,'새 팔로우 한 줄만 안 읽음');
    const again=follows((await news.list(alice)).lines);
    assert.deepEqual(again.map(line=>line.actorHandles[0]).sort(),['ai_pg','bob_pg'],'같은 사람은 한 줄');
    assert.equal(again.find(line=>line.actorHandles[0]==='bob_pg').day,'2026-12-02');
    // 차단하면 팔로우 행이 지워져 줄도 안 읽은 수도 없다(남은 AI 줄은 이미 읽음).
    await communityRepo.blockOwner({productId,blockerSubjectId:alice,blockedSubjectId:bob});
    assert.deepEqual(follows((await news.list(alice)).lines).map(line=>line.actorHandles[0]),['ai_pg']);
    assert.equal((await news.unread(alice)).unreadCount,0);
  } finally { await pool.end(); }
});

// #2351 3단계(대표 결정 12-10): 정지 중인 회원이 남긴 담기·♡는 내 소식 줄과 안 읽은 수에서도 빠지고, 풀리면 돌아온다.
test('#2351 정지 회원의 담기·♡는 내 소식에서 빠지고 풀면 돌아온다', {skip}, async()=>{
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool=await createPool(DATABASE_URL,{max:3});
  const productId='lt-'+suffix();
  try {
    await applySchema(pool);
    const {tree,shareId}=await publishStageTestTree(pool,productId,'alice',[{url:stageTestUrl}]);
    const base=createCommunityRepo(pool);
    const communityRepo=createMyNewsRepo(createMomentCommunityRepo(base,pool),pool);
    const news=createMyNewsService({communityRepo,workspaceRepo:createWorkspaceRepo(pool),productId});
    await createTreeVisibilityRepo(pool).set({productId,subjectId:'alice',treeId:tree.id,visibility:'public'});
    await communityRepo.setFavorite({productId,shareId,subjectId:'bob',enabled:true});
    await communityRepo.setReaction({productId,shareId,subjectId:'bob',enabled:true});
    const count=async()=>(await news.list('alice')).lines.filter(line=>line.kind==='favorite'||line.kind==='heart').length;
    assert.equal(await count(),2);
    await communityRepo.applySanction({productId,subjectId:'bob',kind:'suspend',reason:'스팸',endsAt:new Date(Date.now()+86400000).toISOString(),actorSubjectId:'admin'});
    assert.equal(await count(),0);
    assert.equal((await news.unread('alice')).unreadCount,0);
    await communityRepo.applySanction({productId,subjectId:'bob',kind:'lift',actorSubjectId:'admin'});
    assert.equal(await count(),2);
  } finally {
    // 제재·처리 기록 행을 남기지 않는다 — 다음 시험이 schema.sql을 다시 적용할 때 처리 기록 허용값 검사가 이 행들 때문에 깨진다.
    await pool.query('DELETE FROM lovetree_community_member_sanctions WHERE product_id=$1',[productId]).catch(()=>{});
    await pool.query('DELETE FROM lovetree_community_moderation_audit WHERE product_id=$1',[productId]).catch(()=>{});
    await pool.end();
  }
});

test('PostgreSQL에서 댓글은 작성자·트리 주인·운영자만 지우고 운영자는 숨김과 감사 기록을 남긴다', {skip}, async()=>{
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool=await createPool(DATABASE_URL,{max:4}),productId='lt-'+suffix();
  try {
    await applySchema(pool);
    const {shareId}=await publishStageTestTree(pool,productId,'owner',[{url:stageTestUrl}]);
    // 다른 트리 주인과 그의 공유 경로 — 남의 트리 댓글을 지울 수 없고, 다른 공유 경로로 부르면 404다.
    const neighbor=await publishStageTestTree(pool,productId,'neighbor',[{url:stageTestUrl}]);
    const communityRepo=createMyNewsRepo(createMomentCommunityRepo(createCommunityRepo(pool),pool),pool);
    const shareRepo=createShareRepo(pool),workspaceRepo=createWorkspaceRepo(pool);
    const admin={roleFor:async({subjectId})=>subjectId==='admin'?'admin':null};
    const authenticate=async request=>({productId,subjectId:request.headers.account});
    const treeHandler=createCommunityHandler({authenticate,service:createCommunityService({communityRepo,shareRepo,workspaceRepo,productId,admin}),productId});
    const handle=createMomentCommunityHandler({authenticate,service:createMomentCommunityService({communityRepo,shareRepo,workspaceRepo,productId,admin}),productId,fallback:treeHandler});
    const news=createMyNewsService({communityRepo,workspaceRepo,productId});
    const request=(method,path,account,body,key)=>handle({method,path,headers:{account,...(body?{'content-type':'application/json'}:{}),...(key?{'idempotency-key':key}:{})},body:body?JSON.stringify(body):''});
    const base='/api/community/shares/'+shareId;
    const scopes={tree:base+'/comments',moment:base+'/moments/m0/comments'};
    // 댓글과 다른 공유·다른 순간·다른 종류(트리↔순간)의 경로.
    const wrong={
      tree:['/api/community/shares/'+neighbor.shareId+'/comments/',base+'/moments/m0/comments/'],
      moment:['/api/community/shares/'+neighbor.shareId+'/moments/m0/comments/',base+'/moments/m1/comments/',base+'/comments/']
    };
    const statusOf=async id=>(await pool.query('SELECT status FROM lovetree_community_comments WHERE product_id=$1 AND comment_id=$2',[productId,id])).rows[0]?.status;
    const hides=async()=>(await pool.query("SELECT target_type,target_id,action,actor_subject_id FROM lovetree_community_moderation_audit WHERE product_id=$1 AND action='hide_comment' ORDER BY id",[productId])).rows;
    const post=async(kind,account,key)=>{
      const made=await request('POST',scopes[kind],account,{body:'지우는 권한 시험'},key);
      assert.equal(made.status,201,kind+' '+account);
      return made.body.comment.id;
    };
    for(const kind of ['tree','moment']){
      const target=await post(kind,'bob','pg-perm-'+kind+'-target'),before=(await hides()).length;
      const removeBy=(account,id=target)=>request('DELETE',scopes[kind]+'/'+id,account);
      assert.ok((await news.list('owner')).lines.some(line=>line.kind==='comment'&&line.targetKind===kind),kind+' 댓글은 주인의 소식이다');
      // 목록의 canDelete는 작성자·트리 주인·운영자만 true이고, canEdit는 작성자만 true다.
      for(const [account,expected] of [['bob',true],['owner',true],['admin',true],['neighbor',false],['eve',false]]){
        const listed=await request('GET',scopes[kind],account);
        assert.equal(listed.status,200,kind+' '+account);
        const [comment]=listed.body.comments;
        assert.equal(comment.canDelete,expected,kind+' '+account);
        assert.equal(comment.canEdit,account==='bob',kind+' '+account);
      }
      // 제3자(다른 트리의 주인 포함)는 403, 다른 경로는 주인·운영자도 404 — 어느 쪽이든 댓글은 그대로 남는다.
      for(const account of ['eve','neighbor'])assert.equal((await removeBy(account)).status,403,kind+' '+account);
      for(const prefix of wrong[kind])for(const account of ['owner','admin'])
        assert.equal((await request('DELETE',prefix+target,account)).status,404,kind+' '+account+' '+prefix);
      assert.equal(await statusOf(target),'visible');
      assert.equal((await hides()).length,before);
      // 운영자: 남의 댓글은 'hidden'으로 숨기고 감사 기록('hide_comment')을 남긴다.
      assert.equal((await removeBy('admin')).status,200,kind);
      assert.equal(await statusOf(target),'hidden');
      assert.deepEqual((await hides()).slice(before).map(row=>[row.target_type,row.target_id,row.actor_subject_id]),[['comment',target,'admin']]);
      assert.equal((await removeBy('admin')).status,404,kind+' 이미 숨긴 댓글');
      // 트리 주인과 작성자는 'deleted'이고 감사 기록은 늘지 않는다. 운영자가 쓴 자기 댓글도 같다.
      for(const [account,author] of [['owner','bob'],['bob','bob'],['admin','admin']]){
        const id=await post(kind,author,'pg-perm-'+kind+'-'+account);
        assert.equal((await removeBy(account,id)).status,200,kind+' '+account);
        assert.equal(await statusOf(id),'deleted',kind+' '+account);
      }
      assert.equal((await hides()).length,before+1);
    }
    // 숨김·삭제 어느 쪽도 쓴 사람과 주인의 내 소식에 남지 않는다.
    for(const account of ['owner','bob'])assert.deepEqual((await news.list(account)).lines,[],account);
  } finally { await pool.end(); }
});

const discoverSubject = n => 'sub_' + n.toString(16).padStart(20, '0');
const discoverShare = n => 'discover_' + String(n).padStart(20, '0');
const discoverTree = ({ id = 'tree', title = '정원 기록', emotion = '설렘', artist = '별빛정원', note = '' } = {}) => {
  const input = { subject: '무대', title: '첫 순간', note, emotion };
  let tree = createTree(input);
  tree = addMoment(tree, { ...input, title: '둘째 순간' }, tree.moments[0].id);
  tree = addMoment(tree, { ...input, title: '셋째 순간' }, tree.moments[0].id);
  tree.moments[0].keywords = ['가수:' + artist, '가수:별채널 Official'];
  tree.moments[1].keywords = ['가수:' + artist];
  return { ...tree, id, title };
};

function discoverPgSetup(pool, productId, now = Date.now) {
  const listing = createDiscoverListing(pool, { hasRealCustomers: true, now });
  const projection = createDiscoverProjectionRepo(pool, { onCommitted: listing.invalidateCounts });
  const adminStore = createAdminRoleRepo(pool, { discoverProjection: projection });
  const admin = createAdminRoleService({ productId, store: adminStore });
  const handleRepo = createHandleRepo(pool);
  const workspaceRepo = createWorkspaceRepo(pool);
  const shareRepo = createShareRepo(pool);
  const visibilityRepo = createTreeVisibilityRepo(pool);
  const discoverRepo = createTreeDiscoverRepo(pool);
  const communityRepo = createCommunityRepo(pool, { hasRealCustomers: true, discoverProjection: projection });
  const service = createCommunityService({ productId, admin, handleRepo, workspaceRepo, shareRepo,
    communityRepo, visibilityRepo, now, discoverListing: listing, followRepo: createFollowRepo(pool) });
  const shareService = createShareService({ productId, shareRepo, workspaceRepo, visibilityRepo, discoverRepo,
    discoverProjection: projection, pendingShowSync: createShareShowPendingRepo(pool) });
  return { listing, projection, adminStore, handleRepo, workspaceRepo, shareRepo, communityRepo, service, shareService };
}

test('#1876 검색과 가수 칩은 전체 공개 트리를 세고, 같은 날의 최신순과 인기순 커서는 끝까지 이어진다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 3 });
  const productId = 'discover-' + suffix();
  let currentTime = Date.parse('2026-12-02T00:00:00Z');
  const owner = discoverSubject(1), viewer = discoverSubject(99);
  const early = '2026-10-01T00:00:00Z', late = '2026-11-01T00:00:00Z';
  const option = { viewerSubjectId: viewer };
  try {
    await applySchema(pool);
    const { projection, communityRepo, service } = discoverPgSetup(pool, productId, () => currentTime);
    const first = discoverTree({ title: '고요한 오래된무대 %_ Σ', artist: 'ＢＡＮＤ.' });
    const other = discoverTree({ id: 'other', title: '다른 오래된무대', artist: 'Band', emotion: '기쁨' });
    const workspaces = [[owner, [first, other]]];
    const shares = [];
    const add = (number, subject, tree = first, at = late, extra = {}) => {
      shares.push({ share_id: discoverShare(number), subject_id: subject, tree_id: tree.id, entry: tree.moments[0].id,
        at, count: 3, visibility: 'public', discover: true, status: 'active', ...extra });
    };
    add(1, owner, first, early);
    add(2, owner, first, early);
    add(3, owner, other, early);
    for (let i = 100; i < 345; i++) {
      const who = discoverSubject(i);
      const tree = discoverTree();
      workspaces.push([who, [tree]]);
      add(i, who, tree);
    }
    const exclusions = {
      5: { visibility: 'private' }, 6: { discover: false }, 7: { count: 1 },
      8: { status: 'revoked' }, 9: {}, 10: {}, 11: {}, 12: {}, 13: {}, 14: {}, 15: {}
    };
    for (const [n, extra] of Object.entries(exclusions)) {
      const id = Number(n);
      const who = id === 14 ? 'unverified-owner' : discoverSubject(id);
      const tree = discoverTree({ title: '공개 조건 확인 ' + id, artist: '다른가수' });
      if (id === 7) { tree.moments.pop(); tree.moments.pop(); }
      workspaces.push([who, id === 13 ? [{ ...tree, moments: [] }] : [tree]]);
      add(id, who, tree, late, extra);
      if (id === 9) add(90, who, tree, early, { status: 'revoked' });
    }
    await pool.query(`INSERT INTO lovetree_workspaces(product_id,subject_id,doc)
      SELECT $1, subject_id,doc FROM jsonb_to_recordset($2) AS d(subject_id text,doc jsonb)`,
      [productId, JSON.stringify(workspaces.map(([subject_id,trees])=>({subject_id,doc:{version:1,trees}})))]);
    const data = JSON.stringify(shares);
    await pool.query(`INSERT INTO lovetree_shares(product_id,share_id,subject_id,tree_id,entry_moment_id,initial_view,created_at,moment_count,status)
      SELECT $1, share_id,subject_id,tree_id,entry,'book',at,count,status
      FROM jsonb_to_recordset($2) AS d(share_id text,subject_id text,tree_id text,entry text,at timestamptz,count int,status text)`,
      [productId,data]);
    await pool.query(`INSERT INTO lovetree_tree_visibility(product_id,subject_id,tree_id,visibility)
      SELECT DISTINCT $1,subject_id,tree_id,visibility FROM jsonb_to_recordset($2) AS d(subject_id text,tree_id text,visibility text)`,[productId,data]);
    await pool.query(`INSERT INTO lovetree_tree_discover(product_id,subject_id,tree_id,discover)
      SELECT DISTINCT $1,subject_id,tree_id,discover FROM jsonb_to_recordset($2) AS d(subject_id text,tree_id text,discover boolean)`,[productId,data]);
    await pool.query(`INSERT INTO lovetree_account_handles(product_id,subject_id,handle,source)
      VALUES($1,$2,'garden_one','chosen')`,[productId,owner]);
    await pool.query(`INSERT INTO lovetree_product_roles(product_id,subject_id,role)
      VALUES($1,$2,'tester'),($1,$3,'ai_customer')`,[productId,discoverSubject(12),discoverSubject(15)]);
    await pool.query(`INSERT INTO lovetree_community_hidden_shares(product_id,share_id,hidden_by) VALUES($1,$2,$3)`,
      [productId,discoverShare(90),viewer]);
    await communityRepo.blockOwner({productId,blockerSubjectId:viewer,blockedSubjectId:discoverSubject(10)});
    await communityRepo.blockOwner({productId,blockerSubjectId:discoverSubject(11),blockedSubjectId:viewer});
    // 공동 1위와 0표 모두 날짜가 같은 공유를 여럿 둔다.
    await pool.query(`INSERT INTO lovetree_community_votes(product_id,target_kind,target_id,subject_id,voted_at)
      SELECT $1,'tree',share_id,$2,'2026-12-01' FROM unnest($3::text[]) AS share_id`,
      [productId,viewer,[2,100,101,102].map(discoverShare)]);

    const preview = await projection.backfill({ productId });
    assert.ok(preview.shares > 240);
    assert.equal((await service.discover({ ...option, query: '고요한' })).totalVisible, 0, '빈 요약은 기존 240개 조회를 쓴다');
    await projection.refreshSubject({ productId, subjectId: owner });
    assert.equal((await service.discover({ ...option, query: '고요한' })).totalVisible, 0, '부분 백필 중에도 기존 조회를 쓴다');
    const fill = await projection.backfill({ productId, apply: true });
    assert.equal(fill.indexed + fill.skipped, preview.shares);

    const exact = await service.discover({ ...option, query: '%_ σ', emotion: '설렘', artistGroup: 'band', ownerHandle: 'Garden_One' });
    assert.deepEqual(exact.items.map(item=>item.shareId),[discoverShare(2)]);
    assert.equal(exact.totalVisible,1);
    assert.deepEqual(exact.owner,{handle:'garden_one',treeCount:2,exploreUrl:'#explore?owner=garden_one'});
    assert.deepEqual(exact.items[0].owner,{handle:'garden_one'});
    assert.equal(exact.items[0].stats.weeklyFavorites,1);
    assert.deepEqual(exact.groups,[{value:'ＢＡＮＤ.',count:1}]);
    assert.deepEqual(exact.groupsAll,exact.groups);
    assert.equal((await service.discover({...option,ownerHandle:'unknown_handle'})).owner.treeCount,0);

    const chipCounts = await service.discover({ ...option, query:'오래된무대', artistGroup:'없는가수', ownerHandle:'garden_one' });
    assert.equal(chipCounts.totalVisible,0);
    assert.equal(chipCounts.owner.treeCount,2);
    assert.deepEqual(chipCounts.groupsAll,[{value:'Band',count:2}]);
    const rankingChips = await service.discover({ ...option, query:'오래된무대', sort:'popular' });
    assert.deepEqual(rankingChips.groupsAll,[{value:'ＢＡＮＤ.',count:2}]);

    for (const sort of ['latest','popular']) {
      const expected = Array.from({length:245},(_,i)=>discoverShare(i+100)).reverse();
      if (sort==='latest') expected.push(discoverShare(15),discoverShare(3),discoverShare(2));
      else {
        const ranked = [102,101,100,2].map(discoverShare);
        expected.splice(0,expected.length,...ranked,...expected.filter(id=>!ranked.includes(id)),discoverShare(3));
      }
      const seen = [];
      let cursor = '';
      do {
        const page = await service.discover({ ...option, sort, cursor });
        assert.equal(page.totalVisible,expected.length);
        assert.ok(page.items.length<=12);
        seen.push(...page.items.map(item=>item.shareId));
        assert.ok(seen.length<=expected.length);
        cursor = page.nextCursor;
      } while (cursor);
      assert.deepEqual(seen,expected);
    }

    const followed = { ...option, followOnly:true, query:'오래된무대' };
    assert.equal((await service.discover(followed)).totalVisible,0);
    await service.followHandle(viewer,'garden_one');
    assert.equal((await service.discover(followed)).totalVisible,2);
    assert.deepEqual((await service.discover({followOnly:true,query:'오래된무대'})).items,[]);
    assert.deepEqual((await service.discover({...followed,viewerSubjectId:discoverSubject(4)})).items,[]);
    await service.unfollowHandle(viewer,'garden_one');
    assert.equal((await service.discover(followed)).totalVisible,0);
    const guest = await service.discover({ query:'공개 조건 확인' });
    assert.deepEqual(guest.items.map(item=>item.shareId),[15,11,10].map(discoverShare));
    assert.equal(guest.items[0].aiTester,true);
    // #2318 보충: 트리 보기 응답에도 순환 재료(previews)가 실린다 — 색인 경로에서도 카드 순환이 돈다.
    const treeViewPage = await service.discover({ ...option, query:'오래된무대', view:'tree' });
    assert.ok(treeViewPage.items.length>0,'트리 보기 항목이 있다');
    assert.ok(treeViewPage.items.every(item=>item.previews?.board&&item.previews?.map),'트리 보기에도 순환 미리보기가 있다: '+JSON.stringify(treeViewPage.items.map(item=>item.shareId)));
    assert.deepEqual((await service.discover({...option,query:'공개 조건 확인',sort:'popular'})).items,[]);
    // 외부 변경이 캐시에 반영되는 상한은 60초. 카드의 공개 판정은 매번 현재 자료를 확인한다.
    await pool.query('DELETE FROM lovetree_tree_visibility WHERE product_id=$1 AND subject_id=$2 AND tree_id=$3',[productId,owner,first.id]);
    assert.deepEqual((await service.discover({ ...option, query:'오래된무대', sort:'popular' })).items.map(item=>item.shareId),[discoverShare(3)]);
    currentTime += 60_000;
    assert.equal((await service.discover({ ...option, query:'오래된무대', sort:'popular' })).totalVisible,1);
  } finally { await pool.end(); }
});

test('#1876 공유와 문서를 갱신하고 실패 시 닫으며 댓글, 주간 표, 역할과 탈퇴를 순위에 반영한다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 4 });
  const productId='discover-update-'+suffix(), owner=discoverSubject(1), voter=discoverSubject(2), neighbor=discoverSubject(3);
  let now = Date.now();
  try {
    await applySchema(pool);
    const { service, shareService, projection, listing, workspaceRepo, communityRepo, adminStore } = discoverPgSetup(pool,productId,()=>now);
    const workspace = createWorkspaceService({ repo: workspaceRepo, productId,
      onCommit: ({subjectId,changedTreeIds})=>shareService.afterSave(subjectId,changedTreeIds) });
    const tree = discoverTree({ title:'첫 공개 기록', note:'가'.repeat(159)+'😀' });
    const second = discoverTree({ title:'또 다른 공개 기록' });
    const save = (subjectId, nextTree, expectedRevision) => workspace.write({ productId,subjectId }, {
      state:{version:1,trees:nextTree?[nextTree]:[]},expectedRevision,clientKey:'discover-write-'+expectedRevision
    });
    // #2990: 소개를 먼저 켜면 서버가 기본 링크를 만들어 버린다 — 이 시험은 주인이 고른 링크 하나만 두도록 링크를 먼저 만든다.
    const publish = async (id, selected) => {
      const entry = { treeId:selected.id, view:'book' };
      await shareService.setTreeVisibility(id,selected.id,'public');
      const { previewToken } = await shareService.projection(id,entry);
      const shareId = (await shareService.create(id,{...entry,previewToken})).share.id;
      await shareService.setTreeDiscover(id,selected.id,true);
      return shareId;
    };
    await projection.backfill({productId,apply:true});
    await save(owner,tree,0);
    await save(neighbor,second,0);
    await shareService.waitForShowSync();
    const firstId = await publish(owner,tree);
    const secondId = await publish(neighbor,second);
    const read = (query,sort='latest')=>service.discover({query,sort});
    assert.equal((await read('첫 공개 기록')).items[0].shareId,firstId);
    // 160자 상한으로 잘린 UTF-16 단위도 기존 JS 검색과 저장 카드의 의미를 보존한다.
    const split = await read('가'.repeat(79)+'😀');
    assert.equal(split.items[0].shareId,firstId);
    assert.equal(split.items[0].summary.length,160);
    await shareService.setTreeVisibility(owner,tree.id,'private');
    assert.equal((await read('첫 공개 기록')).totalVisible,0);
    await shareService.setTreeVisibility(owner,tree.id,'public');
    await shareService.setTreeDiscover(owner,tree.id,false);
    assert.equal((await read('첫 공개 기록')).totalVisible,0);
    await shareService.setTreeDiscover(owner,tree.id,true);
    assert.equal((await read('첫 공개 기록')).totalVisible,1);
    await save(owner,{...tree,title:'갱신된 기록'},1);
    await shareService.waitForShowSync();
    assert.equal((await read('첫 공개 기록')).totalVisible,0);
    assert.equal((await read('갱신된 기록')).items[0].shareId,firstId);
    const failed = createDiscoverProjectionRepo(pool,{
      project:()=>{ throw new Error('projection failed'); }, onCommitted:listing.invalidateCounts
    });
    await assert.rejects(failed.refreshSubject({productId,subjectId:owner}),/projection failed/);
    assert.equal((await read('갱신된 기록')).totalVisible,0);
    assert.equal((await workspaceRepo.load({productId,subjectId:owner})).revision,2);
    await projection.refreshSubject({productId,subjectId:owner});

    await Promise.all([
      communityRepo.recordVote({productId,targetId:firstId,targetKind:'tree',subjectId:voter}),
      communityRepo.recordVote({productId,targetId:firstId,targetKind:'tree',subjectId:neighbor})
    ]);
    now = (await pool.query('SELECT max(voted_at) AS at FROM lovetree_community_votes WHERE product_id=$1',[productId])).rows[0].at.getTime();
    const popular = async ()=>(await read('', 'popular')).items;
    assert.equal((await popular())[0].shareId,firstId);
    assert.equal((await popular())[0].stats.weeklyFavorites,2);
    await adminStore.assign({productId,subjectId:voter,role:'ai_customer',grantedBy:neighbor});
    assert.equal((await popular())[0].stats.weeklyFavorites,1);
    await adminStore.revoke({productId,subjectId:voter,revokedBy:neighbor});
    assert.equal((await popular())[0].stats.weeklyFavorites,2);
    now += 7*24*60*60_000;
    assert.ok((await popular()).every(item=>item.stats.weeklyFavorites===0));
    now -= 7*24*60*60_000;
    const addComment = async (id,subjectId) => communityRepo.createComment({ productId,shareId:firstId,
      commentId:id,subjectId,clientKey:'discover-comment-'+id,body:'공개 댓글' });
    const comment = await addComment('tree-comment',voter);
    assert.equal((await read('')).items[0].lastActivityAt,comment.createdAt);
    await communityRepo.deleteComment({ productId,commentId:comment.id,subjectId:neighbor,admin:true });
    assert.equal((await read('')).items[0].shareId,secondId);
    await addComment('tree-voter-comment',voter);
    await createAccountRepo(pool,{discoverProjection:projection}).deleteAll({productId,subjectId:voter,subjectHash:subjectHash(voter)});
    assert.equal((await read('')).items[0].shareId,secondId);
    assert.equal((await popular())[0].stats.weeklyFavorites,1);
    await shareService.revoke(owner,firstId);
    assert.equal((await read('갱신된 기록')).totalVisible,0);
    const removed = await createAccountRepo(pool,{discoverProjection:projection}).deleteAll({
      productId,subjectId:neighbor,subjectHash:subjectHash(neighbor)
    });
    assert.equal(removed.tables.lovetree_discover_projection,1);
    assert.deepEqual((await read('')).items,[]);
    const {rows:[counts]}=await pool.query(`SELECT
      (SELECT count(*)::int FROM lovetree_discover_projection WHERE product_id=$1) AS cards,
      (SELECT count(*)::int FROM lovetree_discover_week_rank WHERE product_id=$1) AS ranks`,[productId]);
    assert.deepEqual(counts,{cards:0,ranks:0});
  } finally { await pool.end(); }
});

test('#2351 AI 판단 예약 잠금 키가 실제 PostgreSQL에서 오류 없이 judging 행을 남긴다', {skip}, async ()=>{
 assertIsolatedTestDatabase(DATABASE_URL);
 const pool=await createPool(DATABASE_URL,{max:2});
 const productId='lt-'+suffix();
 try{
  await applySchema(pool);
  const repo=createCommunityRepo(pool);
  const targetId='comment-'+suffix();
  const reason=JSON.stringify({v:1,source:'ai_auto',attempt:'attempt-test2351',state:'judging',verdict:'unavailable',category:'none',confidence:null,contentHash:'a'.repeat(64),shareId:'share-test2351',treeId:'tree-test2351'});
  const {dayStart,dayEnd}=aiModerationDayRange(new Date());
  const reserved=await repo.reserveAiModerationAttempt({productId,targetType:'comment',targetId,actorSubjectId:AI_MODERATION_ACTOR,reason,dayStart,dayEnd,dailyLimit:100});
  assert.equal(reserved.reserved,true);
  const {rows}=await pool.query('SELECT action,reason FROM lovetree_community_moderation_audit WHERE product_id=$1 AND target_id=$2',[productId,targetId]);
  assert.equal(rows.length,1);
  assert.equal(rows[0].action,'dismissed');
  assert.equal(JSON.parse(rows[0].reason).state,'judging');
 } finally {
  await pool.query('DELETE FROM lovetree_community_moderation_audit WHERE product_id=$1',[productId]).catch(()=>{});
  await pool.end();
 }
});

// #2990: 실제 PostgreSQL — 공유 주소 없는 새 공개 트리에서 소개를 켜면 서버가 링크를 만들어 목록·내 공개 트리에 나오고,
// 마지막 링크를 취소하면 소개가 꺼져 목록·서재 표시에서 빠진다. 순간 0개 공개 트리도 순간이 생긴 저장에서 링크가 만들어진다.
test('#2990 PostgreSQL에서도 소개 켠 공개 트리의 링크 자동 생성·마지막 링크 취소·순간이 생긴 저장의 링크 생성을 지킨다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 4 });
  const productId = 'lt-2990-' + suffix();
  // 공개 목록의 역할 판정은 sub_ + 16진수 모양의 확인된 신원만 받는다.
  const subjectId = 'sub_' + (Date.now().toString(16) + Math.random().toString(16).slice(2)).padEnd(20, '0').slice(0, 20);
  try {
    await applySchema(pool);
    const listing = createDiscoverListing(pool, { hasRealCustomers: true });
    const projection = createDiscoverProjectionRepo(pool, { onCommitted: listing.invalidateCounts });
    const admin = createAdminRoleService({ productId, store: createAdminRoleRepo(pool, { discoverProjection: projection }) });
    const workspaceRepo = createWorkspaceRepo(pool);
    const shareRepo = createShareRepo(pool);
    const visibilityRepo = createTreeVisibilityRepo(pool);
    const discoverRepo = createTreeDiscoverRepo(pool);
    const communityRepo = createCommunityRepo(pool, { hasRealCustomers: true, discoverProjection: projection });
    const communityService = createCommunityService({ productId, admin, workspaceRepo, shareRepo, communityRepo, visibilityRepo, discoverListing: listing });
    const shareService = createShareService({ productId, shareRepo, workspaceRepo, visibilityRepo, discoverRepo, communityRepo, admin,
      discoverProjection: projection, pendingShowSync: createShareShowPendingRepo(pool),
      exploreListed: input => communityService.discoverListed(input) });
    const workspace = createWorkspaceService({ repo: workspaceRepo, productId,
      onCommit: ({ subjectId: who, changedTreeIds }) => shareService.afterSave(who, changedTreeIds) });
    const me = { productId, subjectId };
    const save = (trees, expectedRevision, key) => workspace.write(me, { state: { version: 1, trees: trees || [] }, expectedRevision, clientKey: key });
    const activeShares = async () => (await shareRepo.list({ productId, subjectId, activeOnly: true })).filter(row => row.status === 'active');
    const listedIds = async () => (await communityService.discover({ viewerSubjectId: null, limit: 12 })).items.map(item => item.shareId);

    // 1) 쉬운 추가·첫 여정과 같은 길: 공개로만 바꾸고 공유 주소는 만들지 않는다.
    const tree = discoverTree({ title: '2990 자동 링크' });
    await save([tree], 0, 'k-2990-1');
    await shareService.waitForShowSync();
    await shareService.setTreeVisibility(subjectId, tree.id, 'public');
    assert.deepEqual(await activeShares(), [], '공개로만 바꾼 새 트리에는 공유 주소가 없다');
    assert.deepEqual((await communityService.myPublicTrees(subjectId)).trees, [], '공유 주소가 없으면 내 공개 트리에도 없다');
    const on = await shareService.setTreeDiscover(subjectId, tree.id, true);
    assert.deepEqual(on, { treeId: tree.id, discover: true, listed: true, pending: false }, '켜면 목록에 나온다');
    const made = await activeShares();
    assert.equal(made.length, 1, '서버가 공유 주소를 하나 만든다');
    assert.equal(made[0].view, 'book', '처음 열 보기는 기본값 책');
    assert.equal(made[0].entryMomentId, tree.moments[0].id, '처음 보여 줄 순간은 첫 순간');
    assert.deepEqual((await communityService.myPublicTrees(subjectId)).trees,
      [{ treeId: tree.id, shareId: made[0].shareId, url: '/t/' + made[0].shareId }], '내 공개 트리 목록에 나온다');
    assert.deepEqual(await listedIds(), [made[0].shareId], '둘러보기 목록에 나온다');

    // 2) 마지막 살아 있는 링크를 취소하면 소개도 꺼진다.
    const revoked = await shareService.revoke(subjectId, made[0].shareId);
    assert.equal(revoked.status, 'revoked');
    assert.equal(revoked.discoverStopped, true, '소개도 껐다는 표시');
    assert.equal((await discoverRepo.get({ productId, subjectId, treeId: tree.id })).discover, false, '소개가 꺼진다');
    assert.deepEqual(await shareService.getTreeDiscover(subjectId, tree.id), { treeId: tree.id, discover: false, listed: false, pending: false });
    assert.deepEqual(await listedIds(), [], '둘러보기에서 빠진다');
    assert.deepEqual((await communityService.myPublicTrees(subjectId)).trees, [], '내 공개 트리에서도 빠진다');

    // 3) 다시 켜면 새 링크로 돌아온다.
    const again = await shareService.setTreeDiscover(subjectId, tree.id, true);
    assert.equal(again.discover, true);
    const back = await activeShares();
    assert.equal(back.length, 1);
    assert.notEqual(back[0].shareId, made[0].shareId, '취소한 주소가 아니라 새 주소다');
    assert.deepEqual(await listedIds(), [back[0].shareId], '둘러보기에 다시 나온다');

    // 4) 순간 0개 공개 트리 → 소개 켬(아직 안 보임) → 순간이 생긴 저장에서 링크가 만들어진다.
    const emptyBase = discoverTree({ id: 'tree-2990-empty', title: '2990 빈 트리' });
    const empty = { ...emptyBase, coverMomentId: '', moments: [] };
    await save([tree, empty], 1, 'k-2990-2');
    await shareService.waitForShowSync();
    await shareService.setTreeVisibility(subjectId, empty.id, 'public');
    assert.deepEqual(await shareService.setTreeDiscover(subjectId, empty.id, true),
      { treeId: empty.id, discover: true, listed: false, pending: true }, '순간이 없으면 링크 없이 아직 안 보임');
    assert.deepEqual((await activeShares()).filter(row => row.treeId === empty.id), [], '순간이 없으면 링크를 만들지 않는다');
    assert.deepEqual(await listedIds(), [back[0].shareId], '빈 트리는 목록에 없다');
    let grown = addMoment(empty, { subject: '무대', title: '첫 순간', note: '', emotion: '설렘' }, null);
    await save([tree, grown], 2, 'k-2990-3');
    await shareService.waitForShowSync();
    const created = (await activeShares()).filter(row => row.treeId === empty.id);
    assert.equal(created.length, 1, '순간이 처음 생긴 저장에서 링크를 만든다');
    assert.equal(created[0].view, 'book');
    assert.equal(created[0].momentCount, 1);
    assert.deepEqual(await shareService.getTreeDiscover(subjectId, empty.id),
      { treeId: empty.id, discover: true, listed: false, pending: true }, '순간 1개는 아직 안 보임');
    grown = addMoment(grown, { subject: '무대', title: '둘째 순간', note: '', emotion: '설렘' }, grown.moments[0].id);
    await save([tree, grown], 3, 'k-2990-4');
    await shareService.waitForShowSync();
    grown = addMoment(grown, { subject: '무대', title: '셋째 순간', note: '', emotion: '설렘' }, grown.moments[0].id);
    await save([tree, grown], 4, 'k-2990-5');
    await shareService.waitForShowSync();
    const filled = (await activeShares()).filter(row => row.treeId === empty.id);
    assert.deepEqual(filled.map(row => row.shareId), [created[0].shareId], '이미 만든 링크 하나 그대로다');
    assert.equal(filled[0].momentCount, 3);
    assert.deepEqual(await shareService.getTreeDiscover(subjectId, empty.id),
      { treeId: empty.id, discover: true, listed: true, pending: false }, '서재 표시가 켜진다');
    assert.ok((await listedIds()).includes(created[0].shareId), '둘러보기 목록에 나온다');
  } finally {
    await pool.end();
  }
});

test('PostgreSQL: 순간·댓글 신고 되돌리기는 직접 보이기와 같게 풀고 삭제·제재·탈퇴 대기는 되살리지 않으며 운영자만 처리 기록을 남긴다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 4 }), productId = 'lt-' + suffix();
  try {
    await applySchema(pool);
    const { tree, shareId } = await publishStageTestTree(pool, productId, 'owner', [{ url: stageTestUrl }, { url: stageTestUrl }, { url: stageTestUrl }]);
    const communityRepo = createMomentCommunityRepo(createCommunityRepo(pool), pool);
    const shareRepo = createShareRepo(pool), workspaceRepo = createWorkspaceRepo(pool);
    const admin = { roleFor: async ({ subjectId }) => subjectId === 'admin' ? 'admin' : null };
    const service = createCommunityService({ communityRepo, shareRepo, workspaceRepo, productId, admin });
    const shares = createShareService({ shareRepo, workspaceRepo, communityRepo, productId, admin });
    const adminPrincipal = { productId, subjectId: 'admin' };
    const auditRows = async () => (await pool.query('SELECT target_type,target_id,action,actor_subject_id,reason FROM lovetree_community_moderation_audit WHERE product_id=$1 ORDER BY id', [productId])).rows;

    const momentId = tree.moments[1].id;
    const momentReport = await service.reportMoment('bob', shareId, momentId, '순간 신고', 'pg-undo-moment');
    assert.equal((await service.moderate(adminPrincipal, momentReport.id, { status: 'resolved', visibility: 'hidden', reason: '가림' })).hidden, true);
    assert.ok(!(await shares.read(shareId, {})).tree.moments.some((row) => row.id === momentId));
    await assert.rejects(() => service.moderate({ productId, subjectId: 'bob' }, momentReport.id, { status: 'dismissed', visibility: 'visible', reason: '남의 처리' }), (error) => error.status === 403 && error.code === 'admin_forbidden');
    assert.ok(!(await shares.read(shareId, {})).tree.moments.some((row) => row.id === momentId));
    assert.equal((await service.moderate(adminPrincipal, momentReport.id, { status: 'dismissed', visibility: 'visible', reason: '되돌림' })).hidden, false);
    assert.ok((await shares.read(shareId, {})).tree.moments.some((row) => row.id === momentId));
    let rows = await auditRows();
    assert.ok(rows.some((row) => row.action === 'restore_moment' && row.target_id === momentId && row.actor_subject_id === 'admin' && row.reason === '되돌림'));
    assert.ok(rows.some((row) => row.action === 'dismissed' && row.target_id === momentReport.id && row.actor_subject_id === 'admin'));

    const targetMoment = tree.moments[0].id;
    const comment = await communityRepo.createMomentComment({ productId, commentId: 'pg-undo-c1', shareId, momentId: targetMoment, subjectId: 'carol', body: '되돌릴 댓글', clientKey: 'pg-ck-undo-1' });
    const commentReport = await communityRepo.createReport({ productId, reportId: 'pg-undo-report-c1', shareId, subjectId: 'bob', reason: '댓글 신고', clientKey: 'pg-key-undo-c1', commentId: comment.id });
    assert.equal((await service.moderate(adminPrincipal, commentReport.id, { status: 'resolved', visibility: 'hidden', reason: '가림' })).hidden, true);
    const listed = async () => communityRepo.listMomentComments({ productId, shareId, momentId: targetMoment, viewerSubjectId: 'dave' });
    assert.equal((await listed()).some((row) => row.id === comment.id), false);
    await assert.rejects(() => service.moderate({ productId, subjectId: 'bob' }, commentReport.id, { status: 'dismissed', visibility: 'visible', reason: '남의 처리' }), (error) => error.status === 403 && error.code === 'admin_forbidden');
    assert.equal((await listed()).some((row) => row.id === comment.id), false);
    assert.equal((await service.moderate(adminPrincipal, commentReport.id, { status: 'dismissed', visibility: 'visible', reason: '댓글 되돌림' })).hidden, false);
    assert.equal((await listed()).some((row) => row.id === comment.id), true);
    rows = await auditRows();
    assert.ok(rows.some((row) => row.action === 'restore_comment' && row.target_id === comment.id && row.actor_subject_id === 'admin' && row.reason === '댓글 되돌림'));
    assert.ok(rows.some((row) => row.action === 'dismissed' && row.target_id === commentReport.id && row.actor_subject_id === 'admin'));

    const deleted = await communityRepo.createMomentComment({ productId, commentId: 'pg-undo-c2', shareId, momentId: targetMoment, subjectId: 'carol', body: '스스로 지운 댓글', clientKey: 'pg-ck-undo-2' });
    const deletedReport = await communityRepo.createReport({ productId, reportId: 'pg-undo-report-c2', shareId, subjectId: 'bob', reason: '댓글 신고', clientKey: 'pg-key-undo-c2', commentId: deleted.id });
    await communityRepo.deleteComment({ productId, commentId: deleted.id, subjectId: 'carol' });
    await service.moderate(adminPrincipal, deletedReport.id, { status: 'dismissed', visibility: 'visible', reason: '되돌림' });
    assert.equal((await pool.query('SELECT status FROM lovetree_community_comments WHERE product_id=$1 AND comment_id=$2', [productId, deleted.id])).rows[0].status, 'deleted');
    assert.equal((await listed()).some((row) => row.id === deleted.id), false);

    const suspended = await communityRepo.createMomentComment({ productId, commentId: 'pg-undo-c3', shareId, momentId: targetMoment, subjectId: 'dave', body: '정지 회원 댓글', clientKey: 'pg-ck-undo-3' });
    const suspendedReport = await communityRepo.createReport({ productId, reportId: 'pg-undo-report-c3', shareId, subjectId: 'bob', reason: '댓글 신고', clientKey: 'pg-key-undo-c3', commentId: suspended.id });
    await service.moderate(adminPrincipal, suspendedReport.id, { status: 'resolved', visibility: 'hidden', reason: '가림' });
    await communityRepo.applySanction({ productId, subjectId: 'dave', kind: 'suspend', reason: '정지', endsAt: '2099-01-01T00:00:00.000Z', actorSubjectId: 'admin' });
    await service.moderate(adminPrincipal, suspendedReport.id, { status: 'dismissed', visibility: 'visible', reason: '되돌림' });
    assert.equal((await listed()).some((row) => row.id === suspended.id), false);

    const pending = await communityRepo.createMomentComment({ productId, commentId: 'pg-undo-c4', shareId, momentId: targetMoment, subjectId: 'erin', body: '탈퇴 대기 댓글', clientKey: 'pg-ck-undo-4' });
    const pendingReport = await communityRepo.createReport({ productId, reportId: 'pg-undo-report-c4', shareId, subjectId: 'bob', reason: '댓글 신고', clientKey: 'pg-key-undo-c4', commentId: pending.id });
    await service.moderate(adminPrincipal, pendingReport.id, { status: 'resolved', visibility: 'hidden', reason: '가림' });
    await pool.query('INSERT INTO lovetree_account_delete_pending(product_id,subject_id,subject_hash) VALUES($1,$2,$3)', [productId, 'erin', 'e'.repeat(64)]);
    await service.moderate(adminPrincipal, pendingReport.id, { status: 'dismissed', visibility: 'visible', reason: '되돌림' });
    assert.equal((await listed()).some((row) => row.id === pending.id), false);
  } finally {
    await pool.query('DELETE FROM lovetree_community_moderation_audit WHERE product_id=$1', [productId]).catch(() => {});
    await pool.query('DELETE FROM lovetree_community_member_sanctions WHERE product_id=$1', [productId]).catch(() => {});
    await pool.query('DELETE FROM lovetree_account_delete_pending WHERE product_id=$1', [productId]).catch(() => {});
    await pool.end();
  }
});

test('#3376 댓글 초 칸은 글과 따로 저장하고 빈 값·0·소수를 받으며 고쳐도 남는다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool=await createPool(DATABASE_URL,{max:1}),productId='lt-'+suffix();
  try {
    await applySchema(pool);
    const {shareId}=await publishStageTestTree(pool,productId,'owner',[{url:stageTestUrl}]);
    const treeRepo=createCommunityRepo(pool),repo=createMomentCommunityRepo(treeRepo,pool);
    const treeRow=await treeRepo.createComment({productId,commentId:'c-sec-tree',shareId,subjectId:'bob',body:'나무 댓글',clientKey:'k-tree',parentId:null,sec:12.3});
    assert.equal(treeRow.sec,12.3);assert.equal(treeRow.body,'나무 댓글');
    const momentRow=await repo.createMomentComment({productId,commentId:'c-sec-moment',shareId,momentId:'m0',subjectId:'bob',body:'순간 댓글',clientKey:'k-moment',parentId:null,sec:0});
    assert.equal(momentRow.sec,0);
    const empty=await repo.createMomentComment({productId,commentId:'c-sec-empty',shareId,momentId:'m0',subjectId:'bob',body:'영상 전체',clientKey:'k-empty',parentId:null,sec:null});
    assert.equal(empty.sec,null);
    const listed=(await repo.listMomentComments({productId,shareId,momentId:'m0'})).find(r=>r.id==='c-sec-moment');
    assert.equal(listed.sec,0);
    const edited=await treeRepo.updateComment({productId,commentId:'c-sec-tree',subjectId:'bob',body:'고친 나무 댓글'});
    assert.equal(edited.body,'고친 나무 댓글');assert.equal(edited.sec,12.3,'고쳐도 초는 그대로다');
    const replay=await repo.createMomentComment({productId,commentId:'c-sec-moment-2',shareId,momentId:'m0',subjectId:'bob',body:'다른 글',clientKey:'k-moment',parentId:null,sec:30});
    assert.equal(replay.id,'c-sec-moment');assert.equal(replay.body,'순간 댓글');assert.equal(replay.sec,0,'다시 보내도 첫 행 그대로다');
    await assert.rejects(pool.query(`UPDATE lovetree_community_comments SET sec=-1 WHERE product_id=$1 AND comment_id='c-sec-tree'`,[productId]),e=>e.code==='23514');
  } finally {
    await pool.query('DELETE FROM lovetree_community_comments WHERE product_id=$1',[productId]).catch(()=>{});
    await pool.end();
  }
});
