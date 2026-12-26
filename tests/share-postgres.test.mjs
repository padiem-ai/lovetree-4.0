import {readFile} from 'node:fs/promises';
import test from 'node:test';import assert from 'node:assert/strict';
import {applySchema,createPool,createWorkspaceRepo} from '../server/db/postgres.js';
import {createShareRepo} from '../server/db/shares-postgres.js';
import {createTreeDiscoverRepo} from '../server/db/tree-discover-postgres.js';
import {createTreeVisibilityRepo} from '../server/db/tree-visibility-postgres.js';
import {createV5ShareStateRepo} from '../server/db/v5-share-state-postgres.js';
import {createShareService,createShareHandler} from '../server/share-service.js';
import {assertIsolatedTestDatabase} from '../server/testing/isolated-test-database.js';
import {ApiError} from '../server/errors.js';
import {createTree} from '../src/domain.js';
import {createWorkspaceService} from '../server/workspace-service.js';
const DATABASE_URL=process.env.LOVETREE_TEST_DATABASE_URL??'';
const skip=DATABASE_URL?false:'격리된 PostgreSQL 테스트 DB가 없습니다(LOVETREE_TEST_DATABASE_URL 설정 필요). 이 파일의 검증은 미수행입니다.';
const suffix=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,9);
const NOW=Date.parse('2026-11-29T00:00:00.000Z');
test('share rows are owner-scoped, revocable, and schema application is repeatable',{skip},async()=>{
 assertIsolatedTestDatabase(DATABASE_URL);const pool=await createPool(DATABASE_URL,{max:3});
 try{
  await applySchema(pool);await applySchema(pool);const repo=createShareRepo(pool),tag=suffix(),productId='lt-'+tag,subjectId='u-'+tag,shareId=('s'+tag).padEnd(24,'x').slice(0,24);
  const made=await repo.create({productId,subjectId,shareId,treeId:'tree-a',entryMomentId:'moment-a',view:'book'});
  assert.equal(made.status,'active');assert.equal(made.discoverable,false);assert.equal((await repo.load({productId,shareId})).subjectId,subjectId);
  assert.equal((await repo.setDiscoverable({productId,subjectId,shareId,discoverable:true})).discoverable,true);assert.equal((await repo.setDiscoverable({productId,subjectId:'other',shareId,discoverable:false}))??null,null);
  assert.equal((await repo.list({productId,subjectId})).length,1);assert.equal((await repo.list({productId,subjectId:'other'})).length,0);
  const revoked=await repo.revoke({productId,subjectId,shareId});assert.equal(revoked.status,'revoked');assert.match(revoked.revokedAt,/^\d{4}-/);
  // 중복 ID는 insert가 무시되고 행이 없으면 undefined를 돌려준다.
  const duplicate=await repo.create({productId,subjectId,shareId,treeId:'tree-b',entryMomentId:'moment-b',view:'board'});
  assert.equal(duplicate??null,null);
 }finally{await pool.end();}
});

test('#1046: 취소한 공유 행은 저장 뒤 순간 수 갱신으로도 되살아나지 않는다', {skip}, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);const pool=await createPool(DATABASE_URL,{max:3});
  try{
    await applySchema(pool);
    const repo=createShareRepo(pool),tag=suffix(),productId='lt-'+tag,subjectId='u-'+tag,treeId='tree-'+tag;
    const auto=await repo.create({productId,subjectId,shareId:('a'+tag).padEnd(24,'x').slice(0,24),treeId,entryMomentId:'moment-a',view:'book',momentCount:3});
    assert.equal(auto.status,'active');
    const revoked=await repo.revoke({productId,subjectId,shareId:auto.shareId});
    assert.equal(revoked.status,'revoked');
    // 저장 뒤 동기화는 순간 수만 바꾼다 — 취소된 행은 되살아나지 않는다.
    await repo.updateMomentCount({productId,subjectId,treeId,momentCount:4});
    const loaded=await repo.load({productId,shareId:auto.shareId});
    assert.equal(loaded.status,'revoked','되살아나지 않는다');
    assert.ok(loaded.revokedAt,'주인이 내림 표식이 남는다');
    // 사용자가 공유 창에서 직접 켜면 새 주소로 열린다.
    const fresh=await repo.create({productId,subjectId,shareId:('c'+tag).padEnd(24,'x').slice(0,24),treeId,entryMomentId:'moment-a',view:'book'});
    assert.equal(fresh.status,'active');
    assert.equal((await repo.load({productId,shareId:fresh.shareId})).status,'active');
    assert.equal((await repo.load({productId,shareId:auto.shareId})).status,'revoked','옛 주소는 그대로 막힌다');
  }finally{await pool.end();}
});

test('#1549 공유 만들기·소개 스위치 미로그인 판정은 Postgres에서도 같다',{skip},async()=>{
 assertIsolatedTestDatabase(DATABASE_URL);const pool=await createPool(DATABASE_URL,{max:3});
 try{
  await applySchema(pool);const productId='lt-'+suffix();
  const service=createShareService({shareRepo:createShareRepo(pool),workspaceRepo:createWorkspaceRepo(pool),productId});
  const handle=createShareHandler({service,productId,authenticate:async()=>{throw new ApiError(401,'unauthenticated','로그인이 필요해요.');}});
  const call=(method,path)=>handle({method,path,headers:{}});
  const created=await call('POST','/api/shares');
  assert.equal(created.status,401);assert.equal(created.body.error.code,'unauthenticated');
  for(const method of ['PUT','DELETE']){
   const switched=await call(method,'/api/shares/'+'s'.repeat(24)+'/discovery');
   assert.equal(switched.status,401);assert.equal(switched.body.error.code,'unauthenticated');
  }
 }finally{await pool.end();}
});

test('share preview tokens are single-use and replay the same row in PostgreSQL',{skip},async()=>{
 assertIsolatedTestDatabase(DATABASE_URL);const pool=await createPool(DATABASE_URL,{max:2});
 try{
  await applySchema(pool);const repo=createShareRepo(pool),tag=suffix(),productId='lt-'+tag,subjectId='u-'+tag;
  const tokenHash='a'.repeat(64),requestHash='b'.repeat(64),treeId='tree-'+tag;
  await repo.createPreview({tokenHash,productId,subjectId,treeId,requestHash,expiresAt:new Date(NOW+300_000).toISOString()});
  const input={productId,subjectId,shareId:('p'+tag).padEnd(24,'x').slice(0,24),treeId,entryMomentId:'moment-a',view:'book',momentCount:3,tokenHash,requestHash,now:NOW};
  const made=await repo.createShareWithPreview(input);assert.equal(made.status,'created');
  const replay=await repo.createShareWithPreview(input);assert.equal(replay.status,'replayed');assert.equal(replay.share.shareId,made.share.shareId);
  const changed=await repo.createShareWithPreview({...input,requestHash:'d'.repeat(64)});
  assert.equal(changed.status,'stale','이미 소비한 토큰은 다른 요청으로 재사용할 수 없다');
  const tooLate=await repo.createShareWithPreview({...input,now:NOW+300_000});
  assert.equal(tooLate.status,'expired','이미 소비한 토큰도 기한 뒤에는 재사용할 수 없다');
  assert.equal((await repo.list({productId,subjectId})).length,1);
  const expiredHash='c'.repeat(64);
  await repo.createPreview({tokenHash:expiredHash,productId,subjectId,treeId,requestHash,expiresAt:new Date(NOW-1).toISOString()});
  const expired=await repo.createShareWithPreview({...input,tokenHash:expiredHash});assert.equal(expired.status,'expired');
 }finally{await pool.end();}
});

test('방문 담기는 PostgreSQL 워크스페이스와 요청 영수증을 함께 커밋한다',{skip},async()=>{
 assertIsolatedTestDatabase(DATABASE_URL);
 const pool=await createPool(DATABASE_URL,{max:4});
 try{
  await applySchema(pool);
  const productId='lt-'+suffix(),repo=createWorkspaceRepo(pool),shares=createShareRepo(pool);
  const workspace=createWorkspaceService({repo,productId});
  const shareId=('s'+suffix()).padEnd(24,'x');
  const owner={productId,subjectId:'owner'},reader={productId,subjectId:'reader'};
  const source=createTree({subject:'공개',title:'공개 순간',note:'한마디',url:'https://example.org/clip',date:'2026-11-01'});
  const target=createTree({subject:'내 트리',title:'첫 순간',date:'2026-11-01'});
  for(const [principal,tree] of [[owner,source],[reader,target]])
    await workspace.write(principal,{state:{version:1,trees:[tree]},expectedRevision:0,clientKey:'seed'});
  await shares.create({productId,subjectId:owner.subjectId,shareId,treeId:source.id,entryMomentId:source.moments[0].id,view:'book'});
  const service=createShareService({productId,workspaceRepo:repo,shareRepo:shares,communityRepo:{isBlocked:async()=>false}});
  const handle=createShareHandler({productId,workspace,service,authenticate:async()=>reader});
  const input={treeId:target.id,expectedRevision:1,expectedSubject:reader.subjectId};
  const save=(key,changes={})=>handle({method:'POST',path:'/api/visits/'+shareId+'/moments/'+source.moments[0].id+'/save',
    headers:{'content-type':'application/json','idempotency-key':key},body:JSON.stringify({...input,...changes})});
  const [one,retry]=await Promise.all([save('one'),save('one')]);
  assert.equal(one.status,200);assert.equal(retry.status,200);assert.deepEqual(one.body,retry.body);
  const stored=await repo.load(reader);
  assert.equal(stored.revision,2);assert.equal(stored.doc.trees[0].moments.length,2);
  const copy=stored.doc.trees[0].moments[1];
  assert.equal(copy.note,'한마디');assert.equal(copy.parentId,target.moments[0].id);
  assert.deepEqual(copy.visitSource,{shareId,momentId:source.moments[0].id,label:'한 팬의 러브트리'});
  const changed=await save('one',{allowDuplicate:true});assert.equal(changed.body.error.code,'client_key_conflict');
  const race=await Promise.all(['two','three'].map(key=>save(key,{expectedRevision:2,allowDuplicate:true})));
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
  assert.equal(race.find(r=>r.status===409).body.error.code,'revision_conflict');
  assert.deepEqual((await save('one')).body,one.body);
  assert.equal((await repo.load(reader)).revision,3);assert.equal((await repo.load(owner)).revision,1);
 }finally{await pool.end();}
});

test('#1323 PostgreSQL 공개 트리 한 번 담기: 동일 요청은 한 번만 저장', {skip}, async()=>{
 assertIsolatedTestDatabase(DATABASE_URL);
 const pool=await createPool(DATABASE_URL,{max:3});
 try {
  await applySchema(pool);
  await pool.query(await readFile(new URL('../server/db/migrations/tree-save-counts-261205.sql',import.meta.url),'utf8'));
  const productId='lt-'+suffix();
  const repo=createWorkspaceRepo(pool),shares=createShareRepo(pool);
  const workspace=createWorkspaceService({repo,productId});
  const owner={productId,subjectId:'public-owner'},visitor={productId,subjectId:'visit-reader'};
  const source=createTree({subject:'공개 트리',title:'첫 순간',note:'시작',date:'2026-12-01',url:'https://example.org/a'});
  const second=(await import('../public/v41/domain.mjs')).addMoment(source,{title:'둘째 순간',note:'계속',date:'2026-12-02',url:'https://example.org/b'},source.moments[0].id);
  const tree={...second,paths:[{id:'public-path',title:'연결된 길',reflection:'',momentIds:second.moments.map(m=>m.id),createdAt:second.createdAt,updatedAt:second.updatedAt,public:true}]};
  await workspace.write(owner,{state:{version:1,trees:[tree]},expectedRevision:0,clientKey:'owner-seed'});
  const shareId=('s'+suffix()).padEnd(24,'x').slice(0,24);
  await shares.create({productId,shareId,subjectId:owner.subjectId,treeId:tree.id,entryMomentId:tree.moments[0].id,view:'book'});
  const service=createShareService({shareRepo:shares,workspaceRepo:repo,productId,communityRepo:{isBlocked:async()=>false}});
  const handler=createShareHandler({productId,workspace,service,authenticate:async()=>visitor});
  const input={expectedSubject:visitor.subjectId,expectedRevision:0,order:'original'};
  const send=()=>handler({method:'POST',path:'/api/visits/'+shareId+'/tree/save',
    headers:{'content-type':'application/json','idempotency-key':'tree-copy-1'},body:JSON.stringify(input)});
  const [first,again]=await Promise.all([send(),send()]);
  assert.equal(first.status,200);assert.equal(again.status,200);
  assert.equal(first.body.treeId,again.body.treeId);
  assert.equal(first.body.revision,again.body.revision);
  const countKey={productId,subjectId:owner.subjectId,treeId:tree.id};
  assert.equal(await repo.getTreeSaveCount(countKey),1);
  const counted=await pool.query(
    'SELECT save_count FROM lovetree_tree_save_counts WHERE product_id=$1 AND subject_id=$2 AND tree_id=$3',
    [productId,owner.subjectId,tree.id]
  );
  assert.equal(Number(counted.rows[0].save_count),1);
  const failed=await handler({method:'POST',path:'/api/visits/'+shareId+'/tree/save',
    headers:{'content-type':'application/json','idempotency-key':'outdated-key'},
    body:JSON.stringify({...input,expectedRevision:99})});
  assert.equal(failed.status,409);
  assert.equal(await repo.getTreeSaveCount(countKey),1);
  const saved=await workspace.read(visitor);
  assert.equal(saved.revision,1);
  assert.equal(saved.state.trees.length,1);
  const copied=saved.state.trees[0];
  assert.equal(copied.inbox,false);
  assert.equal(copied.moments.length,2);
  assert.equal(copied.paths.length,1);
  assert.deepEqual(copied.paths[0].momentIds,copied.moments.map(m=>m.id));
  assert.deepEqual(copied.visitSource,{shareId,handle:'',title:tree.title});
  assert.equal((await workspace.read(owner)).revision,1);
  // Throw during the count insert: the workspace write and claim must roll back too.
  const failingPool={
    query:(...args)=>pool.query(...args),
    connect:async()=>{
      const client=await pool.connect();
      return {
        query:(text,...args)=>String(text).includes('INSERT INTO lovetree_tree_save_counts')
          ? Promise.reject(new Error('fake atomic rollback')) : client.query(text,...args),
        release:(...args)=>client.release(...args)
      };
    }
  };
  const failingRepo=createWorkspaceRepo(failingPool);
  const failingWorkspace=createWorkspaceService({repo:failingRepo,productId});
  const failingService=createShareService({shareRepo:shares,workspaceRepo:failingRepo,productId,communityRepo:{isBlocked:async()=>false}});
  const failingHandler=createShareHandler({productId,workspace:failingWorkspace,service:failingService,authenticate:async()=>visitor});
  const rolledBack=await failingHandler({method:'POST',path:'/api/visits/'+shareId+'/tree/save',
    headers:{'content-type':'application/json','idempotency-key':'atomic-failure'},
    body:JSON.stringify({...input,expectedRevision:1})});
  assert.equal(rolledBack.status,500);
  assert.equal((await repo.load(visitor)).revision,1);
  assert.equal(await repo.getTreeSaveCount(countKey),1,'count and workspace roll back together');
 } finally {await pool.end();}
});

// #3213: 미리보기와 만들기, 닫기, 손님 읽기 모두 실제 처리기를 지난다.
function linkApi(db, { productId, subjectId, treeId }) {
  const shareRepo = createShareRepo(db);
  const service = createShareService({
    productId, shareRepo, workspaceRepo: createWorkspaceRepo(db),
    visibilityRepo: createTreeVisibilityRepo(db), discoverRepo: createTreeDiscoverRepo(db)
  });
  const handle = createShareHandler({ productId, service, authenticate: async () => ({ productId, subjectId }) });
  const send = (method, path, body, query) => handle({ method, path, query: new URLSearchParams(query),
    headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const visibility = `/api/trees/${treeId}/visibility`;
  const put = body => send('PUT', visibility, body);
  async function preview(mode) {
    const response = await send('POST', '/api/shares/preview', { treeId, mode });
    assert.equal(response.status, 200);
    const { previewToken } = response.body.preview;
    assert.ok(/^[A-Za-z0-9_-]{43}$/.test(previewToken));
    return { treeId, mode, previewToken };
  }
  const create = input => send('POST', '/api/shares', input);
  async function issue(mode) {
    const input = await preview(mode);
    const response = await create(input);
    assert.equal(response.status, 201);
    assert.equal(response.body.share.status, 'active');
    assert.equal(response.body.share.mode ?? 'memo', mode ?? 'memo');
    return { input, id: response.body.share.id };
  }
  return {
    shareRepo, put, preview, create, issue, close: () => put({ visibility: 'private', closeLinks: true }),
    status: (query = 'active=1') => send('GET', visibility, undefined, query),
    discover: body => send('PUT', `/api/trees/${treeId}/discover`, body),
    revoke: id => send('DELETE', `/api/shares/${id}`),
    read: (id, kind = 'shares') => send('GET', `/api/public/${kind}/${id}`)
  };
}

async function linkState(db, key) {
  const { visibility } = await createTreeVisibilityRepo(db).get(key);
  const { discover } = await createTreeDiscoverRepo(db).get(key);
  const values = [key.productId, key.subjectId, key.treeId];
  const { rows: links } = await db.query(`SELECT share_id AS id, mode, origin, status, revoked_at::text AS revoked, updated_at::text AS updated
    FROM lovetree_shares WHERE product_id=$1 AND subject_id=$2 AND tree_id=$3 ORDER BY share_id`, values);
  const { rows: [previews] } = await db.query(`SELECT count(*)::int AS pending FROM lovetree_share_previews
    WHERE product_id=$1 AND subject_id=$2 AND tree_id=$3 AND consumed_at IS NULL`, values);
  return { visibility, discover, links, pending: previews.pending };
}

async function withLinks(run) {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 3, statement_timeout: 10_000, connectionTimeoutMillis: 5_000 });
  const productId = 'lt-links-' + suffix();
  const tree = createTree({ subject: '공유', title: '첫 순간', note: '메모', date: '2026-12-01', url: 'https://example.org/clip' });
  const sibling = createTree({ subject: '보존', title: '다른 순간', date: '2026-12-02' });
  const key = { productId, subjectId: 'owner', treeId: tree.id };
  async function seed(owner, trees) {
    await pool.query('INSERT INTO lovetree_workspaces(product_id,subject_id,doc) VALUES ($1,$2,$3)',
      [owner.productId, owner.subjectId, { version: 1, trees }]);
    for (const { id: treeId } of trees) {
      await createTreeVisibilityRepo(pool).set({ ...owner, treeId, visibility: 'public' });
      await createTreeDiscoverRepo(pool).set({ ...owner, treeId, discover: true });
    }
  }
  try {
    await applySchema(pool);
    try {
      await seed(key, [tree, sibling]);
      await run({ pool, key, tree, sibling, seed, api: linkApi(pool, key) });
    } finally {
      for (const table of ['share_previews', 'shares', 'tree_discover', 'tree_visibility', 'workspaces']) {
        await pool.query(`DELETE FROM lovetree_${table} WHERE product_id=ANY($1::text[])`, [[productId, productId + '-other']]);
      }
    }
  } finally { await pool.end(); }
}

function assertClosed(response, key, closedLinks) {
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, { treeId: key.treeId, visibility: 'private', discover: false, closedLinks });
}

function assertRevoked(state, count) {
  assert.equal(state.visibility, 'private');
  assert.equal(state.discover, false);
  assert.equal(state.pending, 0);
  assert.equal(state.links.length, count);
  for (const link of state.links) {
    assert.equal(link.status, 'revoked');
    assert.ok(link.revoked);
  }
}

function assertStale(response) {
  assert.equal(response.status, 409);
  assert.equal(response.body.error.code, 'share_preview_stale');
}

function assertChanged(response) {
  assert.equal(response.status, 409);
  assert.equal(response.body.error.code, 'share_changed');
}

test('#3213 PostgreSQL 저장소 단위: 공개 시각이 같아도 다른 쓰기 번호로 바뀌면 자동 발급과 소개를 거절한다', async () => {
  const scope = { productId: 'test', subjectId: 'owner', treeId: 'tree' };
  const updated_at = '2026-12-01 00:00:00+00';
  let write_id = '41', writes = 0;
  const client = { async query(sql) {
    if (/FROM lovetree_tree_visibility/.test(sql)) return { rows: [{ write_id, updated_at }] };
    if (/FROM lovetree_shares\b/.test(sql)) return { rows: [{ share_id: 's'.repeat(24) }] };
    if (/^\s*(INSERT|UPDATE|DELETE)/.test(sql)) writes++;
    return { rowCount: 1, rows: [] };
  } };
  const repo = createShareRepo({ transaction: work => work(client) });
  const expectedVisibility = await createTreeVisibilityRepo(client).getForModeration(scope);
  const offer = { ...scope, discover: true, shareId: 's'.repeat(24), expectedVisibility };
  write_id = '42';
  const ensure = { expectedVisibility };
  const preview = await repo.createPreview(scope, ensure);
  const issued = await repo.createShareWithPreview(scope, { ensure });
  const listed = await repo.changeTreeAccess(offer);
  assert.deepEqual({ preview, status: issued.status, listed, writes }, { preview: false, status: 'changed', listed: null, writes: 0 });
  const current = await createTreeVisibilityRepo(client).getForModeration(scope);
  assert.deepEqual(await repo.changeTreeAccess({ ...offer, expectedVisibility: current }), { previousVisibility: 'public' });
  assert.equal(writes, 1);
});

test('#3213 PostgreSQL: closeLinks는 해당 트리의 활성 링크만 거두고 옛 미리보기로 다시 만들 수 없다', { skip }, async () => {
  await withLinks(async ({ pool, key, tree, sibling, seed, api }) => {
    const other = { ...key, subjectId: 'other' }, product = { ...key, productId: key.productId + '-other' };
    await seed(other, [tree]);
    await seed(product, [tree]);
    const controls = [];
    for (const scope of [{ ...key, treeId: sibling.id }, other, product]) {
      const owner = linkApi(pool, scope);
      const { id } = await owner.issue();
      controls.push({ scope, owner, id, pending: await owner.preview(), before: await linkState(pool, scope) });
    }
    const forbidden = await linkApi(pool, { ...other, treeId: sibling.id }).close();
    assert.equal(forbidden.status, 404);
    assert.equal(forbidden.body.error.code, 'tree_not_found');
    const old = await api.issue();
    await createShareRepo(pool).revoke({ ...key, shareId: old.id });
    const memo = await api.issue(), video = await api.issue('video');
    const reused = await api.issue('video');
    assert.equal(reused.id, video.id);
    const pending = [await api.preview(), await api.preview('video')];
    // 관리 목록의 첫 50개 밖과 이전 자동 링크도 포함한다.
    await pool.query(`INSERT INTO lovetree_shares(product_id, subject_id, tree_id, entry_moment_id, share_id, initial_view, origin)
      SELECT $1,$2,$3,$4,'legacy-link-' || lpad(n::text, 12, '0'),'book',CASE WHEN n=1 THEN 'auto' ELSE 'owner' END
      FROM generate_series(1,51) AS series(n)`, [key.productId, key.subjectId, key.treeId, tree.moments[0].id]);
    const workspace = await createWorkspaceRepo(pool).load(key);
    const before = await linkState(pool, key);
    const active = before.links.filter(row => row.status === 'active');
    assert.equal(active.length, 53);
    await createV5ShareStateRepo(pool).save({ ...key, shareId: memo.id, state: {}, memoKey: 'm'.repeat(36) });
    const plain = { treeId: key.treeId, visibility: 'public', discover: true, moderationHidden: false, hiddenMomentCount: 0 };
    assert.deepEqual((await api.status('')).body, plain);
    assert.deepEqual((await api.status('active=0')).body, plain);
    const current = await api.status();
    assert.equal(current.status, 200);
    assert.match(current.headers['cache-control'], /no-store/);
    const { activeShares, ...flags } = current.body;
    assert.deepEqual(flags, plain);
    const expected = await pool.query(`SELECT share_id FROM lovetree_shares
      WHERE product_id=$1 AND subject_id=$2 AND tree_id=$3 AND status='active' ORDER BY created_at DESC,share_id DESC`,
      [key.productId, key.subjectId, key.treeId]);
    assert.deepEqual(activeShares.map(row => row.id), expected.rows.map(row => row.share_id));
    assert.equal(activeShares.length, active.length);
    assert.ok(activeShares.every(row => row.treeId === key.treeId && row.status === 'active'));
    assert.deepEqual(activeShares.filter(row => row.withMemo).map(row => row.id), [memo.id]);
    assert.deepEqual(activeShares.filter(row => row.mode === 'video').map(row => row.id), [video.id]);
    assert.doesNotMatch(JSON.stringify(current.body), /m{36}|memoKey|requestHash|tokenHash|subjectId|ownerCountryCode/);
    assert.equal((await linkApi(pool, { ...other, treeId: sibling.id }).status()).status, 404);
    for (const { id } of [memo, video]) assert.equal((await api.read(id)).status, 200);
    assertClosed(await api.close(), key, active.length);
    assert.deepEqual((await api.status()).body, { ...plain, visibility: 'private', discover: false, activeShares: [] });
    assert.deepEqual(await createWorkspaceRepo(pool).load(key), workspace);
    const closed = await linkState(pool, key);
    assertRevoked(closed, before.links.length);
    assert.deepEqual(closed.links.map(row => row.id), before.links.map(row => row.id));
    assert.deepEqual(closed.links.find(row => row.id === old.id), before.links.find(row => row.id === old.id));
    for (const { id } of [memo, video]) {
      for (const kind of ['shares', 'visits']) {
        const read = await api.read(id, kind);
        assert.equal(read.status, 410);
        assert.equal(read.body.error.code, 'share_revoked');
      }
    }
    for (const input of [...pending, memo.input, video.input, reused.input]) assertStale(await api.create(input));
    assert.deepEqual(await linkState(pool, key), closed);
    for (const control of controls) {
      assert.deepEqual(await linkState(pool, control.scope), control.before);
      assert.equal((await control.owner.read(control.id)).status, 200);
      assert.equal((await control.owner.create(control.pending)).status, 201);
    }
    const fresh = await api.issue('video');
    assert.notEqual(fresh.id, video.id);
    assertStale(await api.create(video.input));
    assert.equal((await api.read(fresh.id)).status, 200);
    assert.equal((await linkState(pool, key)).visibility, 'private');
    // 이미 비공개인 트리도 새로 만든 링크는 거둔다.
    assertClosed(await api.close(), key, 1);
    assert.equal((await api.read(fresh.id)).status, 410);
  });
});

test('#3213 PostgreSQL: 공개·소개·추가 발급은 같은 주인과 트리의 지정 주소가 살아 있을 때만 가능하다', { skip }, async () => {
  await withLinks(async ({ pool, key, tree, sibling, seed, api }) => {
    const other = { ...key, subjectId: 'other' };
    await seed(other, [tree]);
    const theirs = await linkApi(pool, other).issue();
    const siblingLink = await linkApi(pool, { ...key, treeId: sibling.id }).issue();
    const old = await api.issue();
    assertClosed(await api.close(), key, 1);
    const fresh = await api.issue(), preview = await api.preview('video');
    const publish = shareId => api.put({ visibility: 'public', shareId });
    const show = shareId => api.discover({ discover: true, shareId });
    const video = shareId => api.create({ ...preview, shareId });
    assertChanged(await show(fresh.id));
    const invalid = [old.id, theirs.id, siblingLink.id];
    const before = await linkState(pool, key);
    for (const id of invalid) {
      assertChanged(await publish(id));
      assertChanged(await video(id));
    }
    assert.deepEqual(await linkState(pool, key), before);
    assert.equal((await publish(fresh.id)).status, 200);
    for (const id of invalid) assertChanged(await show(id));
    assert.equal((await api.status()).body.discover, false);
    assert.equal((await show(fresh.id)).body.discover, true);
    const made = await video(fresh.id);
    assert.equal(made.status, 201);
    assert.equal(made.body.videoCreated, true);
    const replay = await video(fresh.id);
    assert.equal(replay.body.videoCreated, false);
    assert.equal(replay.body.share.id, made.body.share.id);
    const reuse = await api.preview('video'), extra = await api.preview();
    assert.equal((await api.revoke(fresh.id)).status, 200);
    assert.equal((await api.discover({ discover: false })).status, 200);
    const after = await linkState(pool, key);
    assertChanged(await show(fresh.id));
    for (const input of [preview, reuse, extra]) assertChanged(await api.create({ ...input, shareId: fresh.id }));
    assert.deepEqual(await linkState(pool, key), after);
    assert.equal((await api.create(reuse)).body.share.id, made.body.share.id);
    assert.deepEqual((await api.status()).body.activeShares.map(row => row.id), [made.body.share.id]);
  });
});

// 대기 중에는 다른 처리기가 별도 거래로 조작을 마친다. 저장소와 쿼리는 그대로 실행한다.
async function delayDiscovery(api, method, during) {
  const repo = api.shareRepo, original = repo[method];
  const ready = Promise.withResolvers(), resume = Promise.withResolvers();
  repo[method] = async (...args) => {
    repo[method] = original;
    ready.resolve();
    await resume.promise;
    return original.apply(repo, args);
  };
  const request = api.discover({ discover: true });
  try {
    await Promise.race([ready.promise, request.then(() => assert.fail('소개가 지정한 저장 단계에 도달하지 않음'))]);
    await during();
  } finally {
    repo[method] = original;
    resume.resolve();
    await request;
  }
  assertChanged(await request);
}

test('#3213 PostgreSQL: 무옵션 소개의 미리보기·발급·소개 저장마다 처음 본 공개 행을 확인한다', { skip }, async () => {
  await withLinks(async ({ pool, key, api }) => {
    const other = linkApi(pool, key);
    assert.equal((await api.discover({ discover: false })).status, 200);
    await delayDiscovery(api, 'createPreview', async () => {
      assertClosed(await other.close(), key, 0);
      assert.equal((await other.put({ visibility: 'public' })).body.discover, false);
    });
    assert.deepEqual(await linkState(pool, key), { visibility: 'public', discover: false, links: [], pending: 0 });
    const republish = async () => {
      assert.equal((await other.put({ visibility: 'private' })).status, 200);
      assert.equal((await other.put({ visibility: 'public' })).body.discover, false);
    };
    await delayDiscovery(api, 'createShareWithPreview', republish);
    assert.deepEqual((await linkState(pool, key)).links, []);
    await delayDiscovery(api, 'changeTreeAccess', republish);
    const { discover, activeShares } = (await api.status()).body;
    assert.equal(discover, false);
    assert.equal(activeShares.length, 1, '#2729 공개만 내리면 발급된 주소 자체는 유지한다');
    assert.equal((await api.read(activeShares[0].id)).status, 200);
    assertClosed(await other.close(), key, 1);
    assert.equal((await other.put({ visibility: 'public' })).body.discover, false);
    await delayDiscovery(api, 'changeTreeAccess', async () => {
      const { activeShares } = (await other.status()).body;
      assert.equal(activeShares.length, 1);
      assert.equal((await other.revoke(activeShares[0].id)).status, 200);
    });
    assert.deepEqual((await api.status()).body.activeShares, []);
    assert.equal((await linkState(pool, key)).discover, false);
    assert.equal((await api.discover({ discover: true })).body.discover, true);
    assert.equal((await api.status()).body.activeShares.length, 1);
  });
});

test('#3213 PostgreSQL: closeLinks를 생략하면 비공개로 바꿔도 링크와 소개 동의를 유지한다(#2729)', { skip }, async () => {
  await withLinks(async ({ pool, key, api }) => {
    const memo = await api.issue(), video = await api.issue('video'), pending = await api.preview();
    const before = await linkState(pool, key);
    const response = await api.put({ visibility: 'private' });
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { treeId: key.treeId, visibility: 'private', discover: true });
    assert.deepEqual(await linkState(pool, key), { ...before, visibility: 'private' });
    for (const { id } of [memo, video]) assert.equal((await api.read(id)).status, 200);
    assert.equal((await api.create(pending)).status, 201);
  });
});

// 전용 연결에서 실제 쿼리의 결과와 COMMIT 경계만 관찰한다. BEGIN·종료·반납은 저장소가 맡는다.
function observeTransactions(pool, { beforeCommit, afterQuery }) {
  return {
    query: (...args) => pool.query(...args),
    async connect() {
      const client = await pool.connect();
      return {
        release: (...args) => client.release(...args),
        async query(sql, ...args) {
          if (/^\s*COMMIT\b/i.test(sql)) await beforeCommit?.(client);
          const result = await client.query(sql, ...args);
          await afterQuery?.(client, result);
          return result;
        }
      };
    }
  };
}

test('#3213 PostgreSQL: 닫기 커밋 직전 실패하면 공개·소개·링크·미리보기가 함께 돌아온다', { skip }, async () => {
  await withLinks(async ({ pool, key, api }) => {
    const memo = await api.issue(), video = await api.issue('video'), pending = await api.preview();
    const before = await linkState(pool, key);
    assert.equal(before.visibility, 'public');
    assert.equal(before.discover, true);
    assert.equal(before.pending, 1);
    let written, outside, rolledBack = false;
    const failing = observeTransactions(pool, {
      async beforeCommit(client) {
        // 같은 연결에서 실제 회수 결과를 읽은 뒤, 커밋을 보내기 전에 중단한다.
        written = await linkState(client, key);
        outside = await linkState(pool, key);
        throw new Error('닫기 커밋 직전 시험 오류');
      },
      afterQuery(client, result) { if (result.command === 'ROLLBACK') rolledBack = true; }
    });
    const reply = await linkApi(failing, key).close();
    assert.equal(reply.status, 500);
    assertRevoked(written, 2);
    assert.deepEqual(outside, before, '다른 세션은 커밋 전 변경을 볼 수 없다');
    assert.equal(rolledBack, true);
    assert.deepEqual(await linkState(pool, key), before);
    for (const { id, input } of [memo, video]) {
      assert.equal((await api.read(id)).status, 200);
      const replay = await api.create(input);
      assert.equal(replay.status, 201);
      assert.equal(replay.body.share.id, id);
    }
    assert.equal((await api.create(pending)).status, 201);
    assertClosed(await api.close(), key, 3);
  });
});

test('#3213 PostgreSQL: 닫기 커밋 응답을 잃어도 재요청은 0개이고 회수 시각이 그대로다', { skip }, async () => {
  await withLinks(async ({ pool, key, api }) => {
    await api.issue();
    await api.issue('video');
    const pending = await api.preview();
    let committed = false;
    const lost = observeTransactions(pool, {
      afterQuery(client, result) {
        if (result.command !== 'COMMIT') return;
        committed = true;
        throw new Error('닫기 커밋 응답 유실');
      }
    });
    const reply = await linkApi(lost, key).close();
    assert.equal(committed, true);
    assert.equal(reply.status, 500);
    const closed = await linkState(pool, key);
    assertRevoked(closed, 2);
    assertStale(await api.create(pending));
    assertClosed(await api.close(), key, 0);
    assert.deepEqual(await linkState(pool, key), closed);
  });
});

// 선행 요청은 모든 쓰기가 끝난 뒤 COMMIT만 남겨 둔다. 후행 요청의 완료를 기다리면
// 서로 풀어 줄 수 없으므로, 선행 연결에서 두 백엔드 사이의 실제 대기만 확인하고 바로 푼다.
async function compete(pool, key, first, second) {
  const held = Promise.withResolvers(), release = Promise.withResolvers(), started = Promise.withResolvers();
  const leader = observeTransactions(pool, {
    beforeCommit(client) { held.resolve(client); return release.promise; }
  });
  const follower = observeTransactions(pool, {
    afterQuery(client, result) { if (result.command === 'BEGIN') started.resolve(client.processID); }
  });
  const one = first(linkApi(leader, key));
  let two;
  try {
    const holder = await Promise.race([held.promise, one.then(() => null)]);
    assert.ok(holder, '선행 요청이 커밋 경계에 도달하지 않았다');
    two = second(linkApi(follower, key));
    const waiter = await Promise.race([started.promise, two.then(() => null)]);
    assert.ok(waiter, '후행 요청이 트랜잭션을 시작하지 않았다');
    assert.notEqual(waiter, holder.processID);
    const until = performance.now() + 3_000;
    let waiting;
    do {
      const { rows } = await holder.query(`SELECT EXISTS(SELECT 1 FROM pg_locks
        WHERE pid=$1 AND locktype='advisory' AND NOT granted
          AND pg_backend_pid() = ANY(pg_blocking_pids(pid))) AS waiting`, [waiter]);
      waiting = rows[0].waiting;
    } while (!waiting && performance.now() < until);
    assert.equal(waiting, true, '후행 요청이 선행 요청의 트리 잠금을 기다리지 않았다');
  } finally {
    release.resolve();
    await Promise.allSettled([one, two]);
  }
  return Promise.all([one, two]);
}

test('#3213 PostgreSQL: 생성이 앞서면 닫기가 기다렸다가 새 링크도 거둔다', { skip }, async () => {
  await withLinks(async ({ pool, key, api }) => {
    await api.issue();
    const input = await api.preview('video');
    const [made, closed] = await compete(pool, key, owner => owner.create(input), owner => owner.close());
    assert.equal(made.status, 201);
    assert.equal(made.body.share.mode, 'video');
    assertClosed(closed, key, 2);
    const state = await linkState(pool, key);
    assertRevoked(state, 2);
    assert.ok(state.links.some(row => row.id === made.body.share.id));
    assert.equal((await api.read(made.body.share.id)).status, 410);
    assertStale(await api.create(input));
  });
});

test('#3213 PostgreSQL: 닫기가 앞서면 생성이 기다렸다가 옛 미리보기를 거절한다', { skip }, async () => {
  await withLinks(async ({ pool, key, api }) => {
    const video = await api.issue('video'), input = await api.preview();
    const [closed, made] = await compete(pool, key, owner => owner.close(), owner => owner.create(input));
    assertClosed(closed, key, 1);
    assertStale(made);
    const state = await linkState(pool, key);
    assertRevoked(state, 1);
    assert.equal(state.links[0].id, video.id);
    assert.equal((await api.read(video.id)).status, 410);
  });
});
