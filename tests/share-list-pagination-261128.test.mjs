import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryShareRepo } from '../server/testing/memory-share-repo.js';
import { createTree } from '../src/domain.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryTreeVisibilityRepo } from '../server/testing/memory-tree-visibility-repo.js';
import { createMemoryTreeDiscoverRepo } from '../server/testing/memory-tree-discover-repo.js';
import { createMemoryV5ShareStateRepo } from '../server/testing/memory-v5-share-state-repo.js';
import { createMemoryV5StoryBooksRepo } from '../server/testing/memory-v5-story-books-repo.js';
import { createV5StoryBookService } from '../server/v5-story-book-service.js';
import { ApiError } from '../server/errors.js';
import { createShareService, createShareHandler } from '../server/share-service.js';

const PRODUCT='share-list-test', SUBJECT='member-a', OTHER='member-b';
const shareId=i=>'share-'+String(i).padStart(20,'0');
async function fixture() {
  const repo=createMemoryShareRepo({now:Date.UTC(2026,10,28)});
  for(let i=0;i<55;i++){
    const made=await repo.create({productId:PRODUCT,subjectId:SUBJECT,shareId:shareId(i),treeId:'tree-a',entryMomentId:'moment-a',view:'book'});
    assert.ok(made);
  }
  await repo.create({productId:PRODUCT,subjectId:OTHER,shareId:shareId(999),treeId:'tree-b',entryMomentId:'moment-b',view:'book'});
  const service=createShareService({shareRepo:repo,workspaceRepo:{load:async()=>null},productId:PRODUCT});
  const handle=createShareHandler({productId:PRODUCT,service,authenticate:async request=>({productId:PRODUCT,subjectId:request.headers?.subject||SUBJECT})});
  const get=async(cursor,subject=SUBJECT)=>handle({method:'GET',path:'/api/shares',headers:{subject},query:new URLSearchParams(cursor?{cursor}:{}),body:''});
  const revoke=async id=>handle({method:'DELETE',path:'/api/shares/'+id,headers:{subject:SUBJECT},body:''});
  return {repo,get,revoke};
}

test('55개 공유 주소를 50개와 5개로 끊김 없이 모두 받고 오래된 주소를 회수한다',async()=>{
  const {repo,get,revoke}=await fixture();
  const first=await get();
  assert.equal(first.status,200);
  assert.equal(first.body.shares.length,50);
  assert.ok(first.body.nextCursor);
  const second=await get(first.body.nextCursor);
  assert.equal(second.status,200);
  assert.equal(second.body.shares.length,5);
  assert.equal(second.body.nextCursor,null);
  const all=[...first.body.shares,...second.body.shares];
  assert.equal(new Set(all.map(x=>x.id)).size,55);
  assert.deepEqual(all.map(x=>x.id),Array.from({length:55},(_,i)=>shareId(54-i)));
  const old=all.at(-1);
  assert.equal(old.id,shareId(0));
  assert.equal((await revoke(old.id)).status,200);
  assert.equal((await repo.load({productId:PRODUCT,shareId:old.id})).status,'revoked');
  const againFirst=await get();
  const againSecond=await get(againFirst.body.nextCursor);
  assert.equal([...againFirst.body.shares,...againSecond.body.shares].find(x=>x.id===old.id).status,'revoked');
});

test('잘못된 커서는 400이고 다른 계정의 공유는 보이지 않는다',async()=>{
  const {get}=await fixture();
  assert.equal((await get('invalid-cursor')).status,400);
  const other=await get(null,OTHER);
  assert.deepEqual(other.body.shares.map(item=>item.id),[shareId(999)]);
  assert.equal(other.body.nextCursor,null);
});

test('같은 시각에 만든 공유도 ID 순서로 안정적으로 이어진다',async()=>{
  const repo=createMemoryShareRepo({now:Date.UTC(2026,10,28)});
  for(let i=0;i<55;i++)await repo.create({productId:PRODUCT,subjectId:SUBJECT,shareId:shareId(i),treeId:'tree-a',entryMomentId:'moment-a',view:'book'});
  // DB에서 created_at 충돌이 가능하므로 동률 시 share_id 역순으로 결정한다.
  // 같은 순서인 페이지를 두 번 조회해도 조회마다 중복이나 유실이 없어야 한다.
  const first=await repo.listPage({productId:PRODUCT,subjectId:SUBJECT});
  const second=await repo.listPage({productId:PRODUCT,subjectId:SUBJECT,cursor:first.nextCursor});
  assert.equal(first.rows.length,50);
  assert.equal(second.rows.length,5);
  assert.equal(new Set([...first.rows,...second.rows].map(r=>r.shareId)).size,55);
});

// #3213: 화면 대역을 거치지 않고 주인 요청과 손님 읽기를 같은 저장소에 보낸다.
const close = { visibility: 'private', closeLinks: true };
async function treeFixture() {
  const workspaceRepo = createMemoryWorkspaceRepo(), shareRepo = createMemoryShareRepo();
  const visibilityRepo = createMemoryTreeVisibilityRepo(), discoverRepo = createMemoryTreeDiscoverRepo();
  const shareStateRepo = createMemoryV5ShareStateRepo();
  const workspace = createWorkspaceService({ repo: workspaceRepo, productId: PRODUCT });
  const make = title => createTree({ subject: '공유', title, date: '2026-12-01' });
  const tree = make('첫째'), other = make('둘째'), treeId = tree.id;
  const owner = { productId: PRODUCT, subjectId: SUBJECT }, scope = { ...owner, treeId };
  for (const [subjectId, trees] of [[SUBJECT, [tree, other]], [OTHER, [tree]]]) {
    await workspace.write({ productId: PRODUCT, subjectId }, { state: { version: 1, trees }, expectedRevision: 0, clientKey: 'seed' });
  }
  const service = createShareService({ productId: PRODUCT, workspaceRepo, shareRepo, visibilityRepo, discoverRepo, shareStateRepo });
  const handle = createShareHandler({ productId: PRODUCT, service, authenticate: async req => {
    if (!req.headers.subject) throw new ApiError(401, 'unauthenticated', 'login');
    return { productId: PRODUCT, subjectId: req.headers.subject };
  } });
  const call = (method, url, body, subject = SUBJECT) => {
    const [path, query] = url.split('?');
    return handle({ method, path, query: new URLSearchParams(query), headers: { subject, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  };
  const path = `/api/trees/${treeId}`;
  const visibility = (body, who) => call('PUT', path + '/visibility', body, who);
  const discover = body => call('PUT', path + '/discover', body);
  const status = (query = '?active=1', who) => call('GET', path + '/visibility' + query, undefined, who);
  const preview = async (overrides, who) => {
    const input = { treeId, ...overrides };
    const result = await call('POST', '/api/shares/preview', input, who);
    assert.equal(result.status, 200);
    return (options = {}) => call('POST', '/api/shares', { ...input, previewToken: result.body.preview.previewToken, ...options }, who);
  };
  const makeShare = async (overrides, who) => {
    const result = await (await preview(overrides, who))();
    assert.equal(result.status, 201);
    return result.body.share.id;
  };
  const load = id => shareRepo.load({ productId: PRODUCT, shareId: id });
  return { call, visibility, discover, status, preview, makeShare, load, treeId, other, scope, service,
    workspaceRepo, shareRepo, visibilityRepo, discoverRepo, shareStateRepo };
}

test('#3213 명시적으로 닫을 때만 한 트리의 모든 주소와 미리보기를 거둔다', async () => {
  const h = await treeFixture();
  const memo = await h.preview(), video = await h.preview({ mode: 'video' });
  const memoId = (await memo()).body.share.id, videoId = (await video()).body.share.id;
  const reuse = await h.preview({ mode: 'video' });
  assert.equal((await reuse()).body.share.id, videoId);
  const unused = await h.preview(), unusedVideo = await h.preview({ mode: 'video' });
  const sibling = await h.preview({ treeId: h.other.id }), theirs = await h.preview({}, OTHER);
  const retained = [await h.makeShare({ treeId: h.other.id }), await h.makeShare({}, OTHER)];
  const gone = await h.makeShare();
  assert.equal((await h.call('DELETE', '/api/shares/' + gone)).status, 200);
  const old = await h.load(gone);
  for (let i = 0; i < 53; i++) await h.shareRepo.create({ ...h.scope, shareId: shareId(i), view: 'book', entryMomentId: 'moment-a' });
  assert.equal((await h.visibility({ visibility: 'public' })).status, 200);
  assert.equal((await h.discover({ discover: true })).body.discover, true);
  assert.deepEqual((await h.visibility({ visibility: 'private' })).body, { treeId: h.treeId, visibility: 'private', discover: true });
  for (const kind of ['shares', 'visits']) assert.equal((await h.call('GET', `/api/public/${kind}/${memoId}`)).status, 200);
  assert.equal((await h.visibility({ visibility: 'public' })).status, 200);
  const before = await h.workspaceRepo.load(h.scope);
  const result = await h.visibility(close);
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { treeId: h.treeId, visibility: 'private', discover: false, closedLinks: 55 });
  assert.deepEqual((await h.visibility(close)).body, { ...result.body, closedLinks: 0 });
  assert.deepEqual(await h.workspaceRepo.load(h.scope), before);
  assert.deepEqual(await h.load(gone), old);
  for (const id of retained) assert.equal((await h.load(id)).status, 'active');
  for (const issue of [sibling, theirs]) assert.equal((await issue()).status, 201);
  for (const issue of [unused, unusedVideo, memo, video, reuse]) assert.equal((await issue()).status, 409);
  const fresh = await h.makeShare({ mode: 'video' });
  assert.notEqual(fresh, videoId);
  assert.equal((await h.status('')).body.visibility, 'private');
  assert.equal((await h.visibility({ visibility: 'public' })).body.discover, false);
  for (const id of [memoId, videoId, shareId(0), shareId(52)]) {
    for (const kind of ['shares', 'visits']) {
      const denied = await h.call('GET', `/api/public/${kind}/${id}`);
      assert.equal(denied.status, 410);
      assert.equal(denied.body.error.code, 'share_revoked');
      assert.equal(denied.body.tree, undefined);
    }
  }
});

test('#3213 closeLinks는 private과 불리언 true만 받으며 본인만 닫는다', async () => {
  const h = await treeFixture(), id = await h.makeShare();
  assert.equal((await h.visibility({ visibility: 'public' })).status, 200);
  for (const closeLinks of [false, 0, 1, 'true', null, [], {}]) {
    assert.equal((await h.visibility({ ...close, closeLinks })).status, 400);
  }
  assert.equal((await h.visibility({ ...close, visibility: 'public' })).status, 400);
  assert.equal((await h.visibility(close, null)).status, 401);
  assert.equal((await h.call('PUT', `/api/trees/${h.other.id}/visibility`, close, OTHER)).status, 404);
  assert.equal((await h.status('')).body.visibility, 'public');
  assert.equal((await h.load(id)).status, 'active');
});

test('#3213 소개 끄기가 실패하면 공개·활성 주소·미사용 미리보기 모두 그대로다', async () => {
  const h = await treeFixture(), id = await h.makeShare(), unused = await h.preview();
  await h.visibility({ visibility: 'public' });
  await h.discover({ discover: true });
  const original = h.discoverRepo.set;
  h.discoverRepo.set = async (...args) => {
    await original(...args);
    throw new ApiError(503, 'storage_unavailable', '저장 실패');
  };
  assert.equal((await h.visibility(close)).status, 503);
  h.discoverRepo.set = original;
  assert.equal((await h.visibilityRepo.get(h.scope)).visibility, 'public');
  assert.equal((await h.discoverRepo.get(h.scope)).discover, true);
  assert.equal((await h.load(id)).status, 'active');
  assert.equal((await unused()).status, 201);
  assert.equal((await h.visibility(close)).body.closedLinks, 2);
});

test('#3213 지정한 주소가 같은 주인·트리의 활성 주소일 때만 공개와 소개를 켠다', async () => {
  const h = await treeFixture(), id = await h.makeShare();
  const allow = shareId => h.visibility({ visibility: 'public', shareId });
  const show = shareId => h.discover({ discover: true, shareId });
  const wrong = [await h.makeShare({}, OTHER), await h.makeShare({ treeId: h.other.id }), shareId(999)];
  for (const bad of [null, 1, [id], 'bad']) {
    assert.equal((await allow(bad)).status, 400);
    assert.equal((await show(bad)).status, 400);
  }
  assert.equal((await h.visibility({ ...close, shareId: id })).status, 400);
  assert.equal((await h.discover({ discover: false, shareId: id })).status, 400);
  assert.equal((await show(id)).status, 409, '유효한 주소여도 나만 보기인 동안 소개 불가');
  for (const key of wrong) assert.equal((await allow(key)).status, 409);
  assert.equal((await h.status('')).body.visibility, 'private');
  assert.equal((await allow(id)).status, 200);
  for (const key of wrong) assert.equal((await show(key)).status, 409);
  assert.equal((await h.status('')).body.discover, false);
  assert.equal((await show(id)).body.discover, true);
  assert.equal((await h.visibility(close)).body.closedLinks, 1);
  const fresh = await h.makeShare();
  assert.equal((await allow(id)).status, 409);
  assert.equal((await allow(fresh)).status, 200);
  assert.equal((await show(id)).status, 409);
  assert.equal((await h.status('')).body.discover, false);
  assert.equal((await h.call('DELETE', '/api/shares/' + fresh)).status, 200);
  assert.equal((await show(fresh)).status, 409);
  assert.equal((await h.shareRepo.list({ ...h.scope, activeOnly: true })).filter(row => row.treeId === h.treeId).length, 0);
});

// 지정한 저장 단계 바로 앞에서 한 요청만 멈춘다. 다른 요청은 실제 저장소까지 진행한다.
async function pauseFirst(repo, method, start, during) {
  const original = repo[method], ready = Promise.withResolvers(), resume = Promise.withResolvers();
  repo[method] = async (...args) => {
    repo[method] = original;
    ready.resolve();
    await resume.promise;
    return original.apply(repo, args);
  };
  const action = start();
  try {
    await Promise.race([ready.promise, action.then(() => assert.fail('지정한 단계에 도달하지 않음'))]);
    await during();
  } finally { repo[method] = original; resume.resolve(); }
  return action;
}

test('#3213 닫기 뒤에 도착한 공개·소개 쓰기는 새 주소를 만들거나 상태를 되돌리지 못한다', async () => {
  for (const target of ['visibility', 'discover']) {
    const h = await treeFixture(), shareId = await h.makeShare();
    if (target === 'discover') await h.visibility({ visibility: 'public' });
    const delayed = () => target === 'visibility' ? h.visibility({ visibility: 'public', shareId }) : h.discover({ discover: true, shareId });
    const result = await pauseFirst(h.workspaceRepo, 'load', delayed, async () => {
      assert.equal((await h.visibility(close)).body.closedLinks, 1);
    });
    assert.equal(result.status, 409);
    assert.equal(result.body.error.code, 'share_changed');
    const { visibility, discover } = (await h.status('')).body;
    assert.deepEqual({ visibility, discover }, { visibility: 'private', discover: false });
    assert.deepEqual(await h.shareRepo.list({ ...h.scope, activeOnly: true }), []);
  }
});

test('#3213 active=1만 주인의 한 트리 전체 활성 요약을 최신순으로 주고 메모 열쇠를 빼 둔다', async () => {
  const h = await treeFixture();
  const memo = await h.makeShare(), video = await h.makeShare({ mode: 'video' });
  await h.shareStateRepo.save({ ...h.scope, shareId: memo, state: {}, memoKey: 'm'.repeat(36) });
  await h.makeShare({}, OTHER);
  await h.makeShare({ treeId: h.other.id });
  for (let i = 0; i < 60; i++) {
    await h.shareRepo.create({ ...h.scope, shareId: shareId(i), view: 'book', entryMomentId: 'moment-a' });
  }
  await h.call('DELETE', '/api/shares/' + shareId(59));
  const plain = { treeId: h.treeId, visibility: 'private', discover: false, moderationHidden: false, hiddenMomentCount: 0 };
  for (const query of ['', '?active=0', '?active=true']) assert.deepEqual((await h.status(query)).body, plain);
  const result = await h.status();
  assert.equal(result.status, 200);
  assert.match(result.headers['cache-control'], /no-store/);
  const { activeShares, ...rest } = result.body;
  assert.deepEqual(rest, plain);
  assert.ok(Array.isArray(activeShares));
  assert.deepEqual(activeShares.map(row => row.id), [...Array.from({ length: 59 }, (_, i) => shareId(58 - i)), video, memo]);
  assert.ok(activeShares.every(row => row.treeId === h.treeId && row.status === 'active'));
  assert.deepEqual(activeShares.filter(row => row.withMemo).map(row => row.id), [memo]);
  assert.deepEqual(activeShares.filter(row => row.mode === 'video').map(row => row.id), [video]);
  assert.doesNotMatch(JSON.stringify(result.body), /m{36}|memoKey|requestHash|tokenHash|subjectId|ownerCountryCode/);
  assert.equal((await h.status('?active=1', null)).status, 401);
  assert.equal((await h.call('GET', `/api/trees/${h.other.id}/visibility?active=1`, undefined, OTHER)).status, 404);
  assert.equal((await h.visibility(close)).body.closedLinks, 61);
  assert.deepEqual((await h.status()).body, { ...plain, activeShares: [] });
});

test('#3213 읽는 도중에 닫히면 활성 요약과 공개·소개 값이 엇갈리지 않는다', async () => {
  const h = await treeFixture(), shareId = await h.makeShare();
  await h.visibility({ visibility: 'public', shareId });
  await h.discover({ discover: true, shareId });
  const status = await pauseFirst(h.workspaceRepo, 'load', () => h.status(), async () => {
    assert.equal((await h.visibility(close)).body.closedLinks, 1);
  });
  assert.deepEqual(status.body, { treeId: h.treeId, visibility: 'private', discover: false,
    moderationHidden: false, hiddenMomentCount: 0, activeShares: [] });
});

test('#3213 닫기 전 시작한 소개·저장 뒤처리는 미리보기 발급을 뒤늦게 마쳐도 링크를 만들지 못한다', async () => {
  for (const [fromSave, reopen] of [[false, false], [true, false], [false, true], [true, true]]) {
    const h = await treeFixture();
    await h.visibility({ visibility: 'public' });
    if (fromSave) await h.discoverRepo.set({ ...h.scope, discover: true });
    const start = () => fromSave ? h.service.syncVisibleAfterCommit(SUBJECT, [h.treeId]) : h.discover({ discover: true });
    const result = await pauseFirst(h.shareRepo, 'createPreview', start, async () => {
      assert.equal((await h.visibility(close)).body.closedLinks, 0);
      if (reopen) assert.deepEqual((await h.visibility({ visibility: 'public' })).body,
        { treeId: h.treeId, visibility: 'public', discover: false });
    });
    const { visibility, discover, activeShares } = (await h.status()).body;
    assert.deepEqual({ visibility, discover, active: activeShares.length },
      { visibility: reopen ? 'public' : 'private', discover: false, active: 0 });
    assert.deepEqual(await h.shareRepo.list(h.scope), []);
    assert.deepEqual(activeShares, []);
    if (!fromSave) assert.equal(result.status, 409);
  }
});

test('#3213 소개 자동 발급 직전 공개를 내렸다 올리면 기존 미리보기가 남아도 발급하지 않는다', async () => {
  const h = await treeFixture();
  await h.visibility({ visibility: 'public' });
  const result = await pauseFirst(h.shareRepo, 'createShareWithPreview', () => h.discover({ discover: true }), async () => {
    assert.equal((await h.visibility({ visibility: 'private' })).status, 200);
    assert.equal((await h.visibility({ visibility: 'public' })).body.discover, false);
  });
  assert.equal(result.status, 409);
  assert.deepEqual(await h.shareRepo.list(h.scope), []);
  assert.equal((await h.status()).body.discover, false);
});

test('#3213 소개를 시작한 뒤 닫고 다른 주소로 공개하면 새 주소에 예전 동의를 붙이지 않는다', async () => {
  const h = await treeFixture();
  await h.visibility({ visibility: 'public' });
  let fresh;
  const result = await pauseFirst(h.shareRepo, 'list', () => h.discover({ discover: true }), async () => {
    assert.equal((await h.visibility(close)).body.closedLinks, 0);
    fresh = await h.makeShare();
    assert.equal((await h.visibility({ visibility: 'public', shareId: fresh })).body.discover, false);
  });
  assert.equal(result.status, 409);
  const { discover, activeShares } = (await h.status()).body;
  assert.equal(discover, false);
  assert.deepEqual(activeShares.map(row => row.id), [fresh]);
});

test('#3213 주소 없는 소개 예약도 저장 직전 공개 상태가 바뀌었으면 거절한다', async () => {
  const h = await treeFixture();
  const result = await pauseFirst(h.discoverRepo, 'set', () => h.discover({ discover: true }), async () => {
    assert.equal((await h.visibility(close)).body.closedLinks, 0);
    assert.equal((await h.visibility({ visibility: 'public' })).body.discover, false);
  });
  assert.equal(result.status, 409);
  assert.equal((await h.status()).body.discover, false);
  assert.deepEqual(await h.shareRepo.list(h.scope), []);
});

test('#3213 자동 발급 뒤 주소를 교체하거나 같은 주소로 다시 공개해도 늦은 소개를 켜지 않는다', async () => {
  for (const replace of [true, false]) {
    const h = await treeFixture();
    await h.visibility({ visibility: 'public' });
    let kept;
    const result = await pauseFirst(h.shareRepo, 'changeTreeAccess', () => h.discover({ discover: true }), async () => {
      const { activeShares } = (await h.status()).body;
      assert.equal(activeShares.length, 1);
      const issued = activeShares[0].id;
      if (replace) {
        assert.equal((await h.call('DELETE', `/api/shares/${issued}`)).status, 200);
        assert.equal((await h.call('GET', `/api/public/shares/${issued}`)).status, 410);
        kept = await h.makeShare();
        assert.notEqual(kept, issued);
      } else {
        assert.equal((await h.visibility({ visibility: 'private' })).status, 200);
        assert.equal((await h.visibility({ visibility: 'public' })).body.discover, false);
        kept = issued;
      }
    });
    assert.equal(result.status, 409);
    assert.equal(result.body.error.code, 'share_changed');
    const { visibility, discover, activeShares } = (await h.status()).body;
    assert.deepEqual({ visibility, discover, ids: activeShares.map(row => row.id) },
      { visibility: 'public', discover: false, ids: [kept] });
    assert.equal((await h.call('GET', `/api/public/shares/${kept}`)).status, 200);
  }
});

test('#3213 자동 발급 직전 소개를 끄거나 다른 링크를 만들면 새 주소를 더 만들지 않는다', async () => {
  for (const turnOff of [true, false]) {
    const h = await treeFixture();
    await h.visibility({ visibility: 'public' });
    await h.discoverRepo.set({ ...h.scope, discover: true });
    const expected = [];
    await pauseFirst(h.shareRepo, 'createShareWithPreview', () => h.service.syncVisibleAfterCommit(SUBJECT, [h.treeId]), async () => {
      if (turnOff) assert.equal((await h.discover({ discover: false })).status, 200);
      else expected.push(await h.makeShare());
    });
    assert.deepEqual((await h.shareRepo.list(h.scope)).map(row => row.shareId), expected);
    assert.equal((await h.status()).body.discover, !turnOff);
  }
});

test('#2990 무옵션 소개는 공개 전에는 예약하고 공개 때 한 주소만 만들어 재사용한다', async () => {
  const h = await treeFixture();
  assert.equal((await h.discover({ discover: true })).body.discover, true);
  assert.deepEqual((await h.status()).body.activeShares, []);
  assert.equal((await h.visibility({ visibility: 'public' })).status, 200);
  const first = (await h.status()).body.activeShares;
  assert.equal(first.length, 1);
  assert.equal((await h.discover({ discover: true })).body.discover, true);
  assert.deepEqual((await h.status()).body.activeShares, first);
  await h.visibility(close);
  await h.visibility({ visibility: 'public' });
  assert.equal((await h.discover({ discover: true })).body.discover, true);
  const second = (await h.status()).body.activeShares;
  assert.equal(second.length, 1);
  assert.notEqual(second[0].id, first[0].id);
});

test('#3213 추가 주소 POST는 기존 주소의 주인·트리·활성을 생성·재사용·재시도 전에 검사한다', async () => {
  const h = await treeFixture(), id = await h.makeShare();
  const sibling = await h.makeShare({ treeId: h.other.id }), other = await h.makeShare({}, OTHER);
  const issue = await h.preview({ mode: 'video' });
  for (const shareId of [false, null, [], 'wrong']) assert.equal((await issue({ shareId })).status, 400);
  for (const key of [sibling, other, shareId(456)]) {
    const denied = await issue({ shareId: key });
    assert.equal(denied.status, 409);
    assert.equal(denied.body.error.code, 'share_changed');
  }
  assert.deepEqual((await h.status()).body.activeShares.map(row => row.id), [id]);
  const made = await issue({ shareId: id });
  assert.equal(made.status, 201);
  assert.equal(made.body.videoCreated, true);
  assert.equal(made.body.visibility, 'private');
  assert.equal(made.body.discover, false);
  const videoId = made.body.share.id;
  assert.notEqual(videoId, id);
  const replay = await issue({ shareId: id });
  assert.equal(replay.body.videoCreated, false);
  assert.equal(replay.body.share.id, videoId);
  const reuse = await h.preview({ mode: 'video' }), memo = await h.preview();
  assert.equal((await h.call('DELETE', '/api/shares/' + id)).status, 200);
  for (const send of [issue, reuse, memo]) assert.equal((await send({ shareId: id })).status, 409);
  assert.deepEqual((await h.status()).body.activeShares.map(row => row.id), [videoId]);
  assert.equal((await reuse()).body.share.id, videoId, '무옵션은 기존 영상 주소를 재사용한다');
  assert.equal((await memo({ shareId: videoId })).status, 201);
});

test('#3213 POST가 저장소에 닿기 직전 지정한 기존 주소만 취소해도 추가 발급 불가', async () => {
  const h = await treeFixture(), shareId = await h.makeShare(), send = await h.preview({ mode: 'video' });
  const result = await pauseFirst(h.shareRepo, 'createShareWithPreview', () => send({ shareId }), async () => {
    assert.equal((await h.call('DELETE', '/api/shares/' + shareId)).status, 200);
  });
  assert.equal(result.status, 409);
  assert.equal(result.body.error.code, 'share_changed');
  assert.deepEqual((await h.status()).body.activeShares, []);
  assert.equal((await h.visibility(close)).body.closedLinks, 0);
  const freshPreview = await h.preview();
  assert.equal((await freshPreview({ shareId })).status, 409);
  assert.equal((await freshPreview()).status, 201);
});

test('#3213 비공개 트리에서도 기존 자동 주소까지 닫고 다른 제품·이야기책 사본은 그대로 둔다', async () => {
  const h = await treeFixture(), id = shareId(72), bookId = 'sb.' + 'b'.repeat(43);
  const row = { ...h.scope, shareId: id, view: 'book', entryMomentId: 'moment-a', origin: 'auto' };
  await h.shareRepo.create(row);
  const second = { ...row, productId: PRODUCT + '-other' };
  const retained = await h.shareRepo.create(second);
  const repo = createMemoryV5StoryBooksRepo();
  await repo.insert({ ...h.scope, bookId, book: { title: '따로 보낸 책', moments: [{ id: 'moment-a', links: ['https://example.org/clip'] }] } });
  const books = createV5StoryBookService({ repo, workspaceRepo: h.workspaceRepo, productId: PRODUCT });
  const before = await books.open({ bookId });
  assert.equal(before.book.bookId, bookId);
  assert.equal((await h.visibility(close)).body.closedLinks, 1);
  assert.equal((await h.load(id)).status, 'revoked');
  assert.deepEqual(await h.shareRepo.load(second), retained);
  assert.deepEqual(await books.open({ bookId }), before);
});

test('#3213 저장소가 쓰기를 거부해도 닫기 성공으로 답하거나 일부만 반영하지 않는다', async () => {
  const h = await treeFixture(), id = await h.makeShare();
  await h.visibility({ visibility: 'public' });
  await h.discover({ discover: true });
  const before = (await h.status()).body;
  assert.equal(before.activeShares[0].id, id);
  for (const repo of [h.visibilityRepo, h.discoverRepo]) {
    const original = repo.set;
    repo.set = async () => false;
    try { assert.equal((await h.visibility(close)).status, 503); }
    finally { repo.set = original; }
    assert.deepEqual((await h.status()).body, before);
  }
});

test('#3213 쓰기 준비 중 닫혀도 늦은 공개·소개가 반영되지 않는다', async () => {
  for (const show of [false, true]) {
    const h = await treeFixture(), shareId = await h.makeShare();
    if (show) await h.visibility({ visibility: 'public' });
    const start = () => show ? h.discover({ discover: true, shareId }) : h.visibility({ visibility: 'public', shareId });
    const result = await pauseFirst(show ? h.discoverRepo : h.visibilityRepo, 'set', start, async () => {
      assert.equal((await h.visibility(close)).body.closedLinks, 1);
    });
    assert.equal(result.status, 409);
    assert.equal((await h.status()).body.visibility, 'private');
    assert.equal((await h.status()).body.discover, false);
  }
});

test('#3213 공개를 준비하는 사이 삭제된 트리에는 활성 행이 남아 있어도 쓰지 않는다', async () => {
  const h = await treeFixture(), shareId = await h.makeShare();
  const result = await pauseFirst(h.visibilityRepo, 'set', () => h.visibility({ visibility: 'public', shareId }), async () => {
    const workspace = createWorkspaceService({ repo: h.workspaceRepo, productId: PRODUCT });
    await workspace.write({ productId: PRODUCT, subjectId: SUBJECT }, {
      state: { version: 1, trees: [h.other] }, expectedRevision: 1, clientKey: 'remove-tree'
    });
    assert.equal((await h.status()).status, 404);
  });
  assert.equal(result.status, 404);
  assert.equal((await h.visibilityRepo.get(h.scope)).visibility, 'private');
});

test('#3213 조건부 POST도 저장 직전 트리 삭제를 확인한다', async () => {
  const h = await treeFixture(), shareId = await h.makeShare(), send = await h.preview({ mode: 'video' });
  const result = await pauseFirst(h.shareRepo, 'createShareWithPreview', () => send({ shareId }), async () => {
    const workspace = createWorkspaceService({ repo: h.workspaceRepo, productId: PRODUCT });
    await workspace.write({ productId: PRODUCT, subjectId: SUBJECT }, {
      state: { version: 1, trees: [h.other] }, expectedRevision: 1, clientKey: 'remove-before-post'
    });
  });
  assert.equal(result.status, 404);
  assert.deepEqual((await h.shareRepo.list(h.scope)).map(row => row.shareId), [shareId]);
});

test('#3213 메모 표시를 기다리는 사이 닫은 옛 주소는 전달용 목록에 남지 않는다', async () => {
  const h = await treeFixture(), shareId = await h.makeShare();
  await h.visibility({ visibility: 'public', shareId });
  await h.discover({ discover: true, shareId });
  let replacement;
  const current = await pauseFirst(h.shareStateRepo, 'memoShareIds', () => h.status(), async () => {
    assert.equal((await h.visibility(close)).body.closedLinks, 1);
    replacement = await h.makeShare({ mode: 'video' });
  });
  assert.equal(current.status, 200);
  assert.equal(current.body.visibility, 'private');
  assert.equal(current.body.discover, false);
  assert.deepEqual(current.body.activeShares.map(row => row.id), [replacement]);
});
