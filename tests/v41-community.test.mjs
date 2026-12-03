import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {createCommunityApi} from '../public/v41/community-api.mjs';
import {createProxy} from '../functions/_lib/proxy.js';
import {buildDiscoverSummary} from '../server/discover-card.js';
import {createDiscoverListing} from '../server/db/discover-postgres.js';

test('#1858 공개 트리 카드에는 이미 공개한 가수 이름만 직렬화한다', async () => {
 const tree = {id:'tree',title:'가수 기록',subject:'ILLIT',moments:[{id:'moment',title:'공개 순간',note:'',keywords:['가수:ILLIT'],url:'https://www.youtube.com/watch?v=aaaaaaaaaaa',mediaMetadata:{}}]};
 const summary = buildDiscoverSummary({state:{trees:[tree]}}, {treeId:'tree',entryMomentId:'moment',view:'book'});
 assert.ok(summary);
 assert.deepEqual(summary.card.artistNames, [['ILLIT','ILLIT']]);
 assert.equal(JSON.stringify(summary.card).includes('내부-아이디'),false);
 const queries = [];
 const pool = {query: async ({text, values}) => {
  queries.push({text,values});
  if (text.includes('total_visible')) return {rows:[{total_visible:0,owner_count:0,groups:[]}]};
  if (text.includes('FROM lovetree_discover_projection')) return {rows:[{enabled:true,share_id:'public-share',card_json:JSON.stringify(summary.card),artist_names:{ILLIT:'ILLIT'},created_at:new Date('2026-12-03T00:00:00Z'),activity_at:new Date('2026-12-03T00:00:00Z'),role:null,handle:'fan_public'}]};
  return {rows:[]};
 }};
 const listing = createDiscoverListing(pool);
 const page = await listing.list({productId:'test',limit:1,query:'',artistKey:'',followOnly:false,sort:'latest',weekSince:'2026-11-30',ownerHandle:'',viewerSubjectId:null,cursor:''});
 assert.deepEqual(page.items[0].artistNames,[['ILLIT','ILLIT']]);
 assert.equal(Object.hasOwn(page.items[0],'subject_id'),false);
});

test('community client uses fixed same-origin routes and idempotency headers',async()=>{
 const calls=[],fetchImpl=async(url,init={})=>{calls.push({url,init});return new Response(JSON.stringify(url.includes('/comments')?{comments:[]}:{items:[],stats:{},report:{}}),{headers:{'content-type':'application/json'}});},api=createCommunityApi({fetchImpl});
 await api.discover({q:'윤슬',artist:'ILLIT',owner:'fan_123',limit:12});await api.favorite('s'.repeat(24),true);await api.react('s'.repeat(24),false);await api.comments('s'.repeat(24));await api.comment('s'.repeat(24),'hello');await api.report('s'.repeat(24),'check');await api.block('s'.repeat(24));
 assert.equal(calls.every(call=>call.url.startsWith('/api/community/')),true);assert.match(calls[4].init.headers['idempotency-key'],/^comment-/);assert.match(calls[5].init.headers['idempotency-key'],/^report-/);
 assert.equal(new URL(calls[0].url,'https://front.test').searchParams.get('artist'),'ILLIT');
 assert.equal(new URL(calls[0].url,'https://front.test').searchParams.get('owner'),'fan_123');
 const shareId='s'.repeat(24);
 await api.react(shareId,false,'like');
 const removeKind=calls.at(-1);
 assert.equal(removeKind.url,`/api/community/shares/${shareId}/reaction?kind=like`);
 assert.equal(removeKind.init.method,'DELETE');
 assert.equal(removeKind.init.body,undefined);
 await api.react(shareId,true,'love');
 const addKind=calls.at(-1);
 assert.equal(addKind.url,`/api/community/shares/${shareId}/reaction`);
 assert.equal(addKind.init.method,'PUT');
 assert.equal(addKind.init.body,JSON.stringify({kind:'love'}));
 await api.react(shareId,false);
 const legacyRemove=calls.at(-1);
 assert.equal(legacyRemove.url,`/api/community/shares/${shareId}/reaction`);
 assert.equal(legacyRemove.init.method,'DELETE');
});
// #952: 둘러보기 카피·CSS 선택자·스키마 이름·admin 글자 검사 13개를 걷어냈다.
// 카피(#community-menu·최신순·많이 담긴 순·원본을 복사하지 않고·대표 순간부터 감상·내 기록 새로 시작)와
// CSS 선택자(#community-list·780px)는 글자 모양일 뿐이라 지웠다. 스키마(lovetree_community_hidden_shares·
// hide_comment)는 community-votes-postgres·deploy-share-schema가 실제 마이그레이션·쿼리로 확인하고,
// 신고 처리 visibility는 community-service가 PATCH로 확인한다. 패널 배선은 v41-cto-453-cde가 mountCommunity를
// 띄워 동작으로 본다.

test('Pages proxy constrains community routes and forwards idempotency only',async()=>{
 const calls=[],fetcher=async(url,init)=>{calls.push({url,method:init.method,headers:Object.fromEntries(init.headers)});return new Response('{}',{headers:{'content-type':'application/json'}});},proxy=createProxy({fetcher});
 const allowed=[['/api/community/shares','GET'],['/api/community/shares/'+ 's'.repeat(24)+'/comments','POST'],['/api/community/shares/'+ 's'.repeat(24)+'/favorite','PUT'],['/api/community/shares/'+ 's'.repeat(24)+'/reaction','DELETE'],['/api/community/shares/'+ 's'.repeat(24)+'/report','POST'],['/api/community/shares/'+ 's'.repeat(24)+'/block','POST'],['/api/community/comments/comment-1','DELETE'],['/api/community/admin/reports/report-1','PATCH']];
 for(const [path,method] of allowed){const headers=method==='POST'?{'content-type':'application/json','idempotency-key':'community-key-1'}:undefined;const response=await proxy({request:new Request('https://front.test'+path,{method,headers,body:method==='POST'?'{}':undefined}),env:{LOVETREE_API_ORIGIN:'https://api.test'}});assert.equal(response.status,200,`${method} ${path}`);}
 const denied=await proxy({request:new Request('https://front.test/api/community/unknown'),env:{LOVETREE_API_ORIGIN:'https://api.test'}});assert.equal(denied.status,404);
 assert.equal(calls.some(call=>call.headers['idempotency-key']==='community-key-1'),true);
});

// ── #792 4단계 ⑤: 공개 무대 담기 화면 계약 ──
import {publicStageCount,stageCountLabel,stageVoteLabel,stageVoteNotice,stageShareId,stageMomentTitle,readStage,toggleStage,STAGE_VOTE_LABEL,VOTE_TOO_NEW_NOTICE,POPULAR_STAGE_TITLE,POPULAR_STAGE_EMPTY} from '../public/v41/community-stages.mjs';

test('#792 ⑤ community-api: 무대 조회·인기 무대·담기 경로와 메서드', async () => {
  const calls = [];
  const fetchImpl = async (url, init = {}) => { calls.push({ url, method: init.method }); return new Response(JSON.stringify({ ok: true, items: [] }), { headers: { 'content-type': 'application/json' } }); };
  const api = createCommunityApi({ fetchImpl });
  const shareId = 's'.repeat(24), momentId = 'm-1', stageId = 'stage-1';
  await api.momentStage(shareId, momentId);
  await api.popularStages();
  await api.stageDetail(stageId, { currentShareId: shareId, cursor: 'cur' });
  await api.voteStage(stageId, true);
  await api.voteStage(stageId, false);
  assert.equal(calls[0].url, `/api/community/shares/${shareId}/moments/${momentId}/stage`);
  assert.equal(calls[0].method, undefined);
  assert.equal(calls[1].url, '/api/community/stages/popular');
  assert.match(calls[2].url, new RegExp(`^/api/community/stages/${stageId}\?`));
  assert.equal(new URL(calls[2].url, 'https://front.test').searchParams.get('cursor'), 'cur');
  assert.equal(calls[3].url, `/api/community/stages/${stageId}/vote`);
  assert.equal(calls[3].method, 'PUT');
  assert.equal(calls[4].method, 'DELETE');
});

test('#792 ⑤ 프록시: 무대 경로는 허용 목록에 있고, 담기는 누르기(PUT)·취소(DELETE)만 통과한다', async () => {
  const calls = [];
  const fetcher = async (url, init) => { calls.push({ url, method: init.method }); return new Response('{}', { headers: { 'content-type': 'application/json' } }); };
  const proxy = createProxy({ fetcher });
  const shareId = 's'.repeat(24);
  const allowed = [
    ['/api/community/stages/popular', 'GET'],
    ['/api/community/shares/' + shareId + '/moments/m-1/stage', 'GET'],
    ['/api/community/stages/stage-1', 'GET'],
    ['/api/community/stages/stage-1/vote', 'PUT'],
    ['/api/community/stages/stage-1/vote', 'DELETE'],
  ];
  for (const [path, method] of allowed) {
    const response = await proxy({ request: new Request('https://front.test' + path, { method }), env: { LOVETREE_API_ORIGIN: 'https://api.test' } });
    assert.equal(response.status, 200, `${method} ${path}`);
  }
  const notAllowed = await proxy({ request: new Request('https://front.test/api/community/stages/stage-1/vote', { method: 'POST' }), env: { LOVETREE_API_ORIGIN: 'https://api.test' } });
  assert.equal(notAllowed.status, 405, '담기는 PUT·DELETE만');
  const denied = await proxy({ request: new Request('https://front.test/api/community/stages/extra/path', { method: 'GET' }), env: { LOVETREE_API_ORIGIN: 'https://api.test' } });
  assert.equal(denied.status, 404, '무대 경로가 아니라서 막는다');
});

test('#792 ⑤ 화면 규칙: 3 미만은 숫자를 숨기고, 담은 상태는 ✓, 가입 7일 안내는 화면에서 한 번만', () => {
  assert.equal(publicStageCount(2), null);
  assert.equal(publicStageCount(3), 3);
  assert.equal(publicStageCount(null), null);
  assert.equal(stageCountLabel('이번 주 담은 사람', 2), '이번 주 담은 사람');
  assert.equal(stageCountLabel('이번 주 담은 사람', 5), '이번 주 담은 사람 5');
  assert.equal(stageVoteLabel(false), STAGE_VOTE_LABEL);
  // #1443 3단계(11-27 결정 8): 내 트리에 담기(복사)와 헷갈리지 않게 '이 무대에 한 표'.
  assert.equal(STAGE_VOTE_LABEL, '이 무대에 한 표');
  assert.equal(stageVoteLabel(true), '✓ 이 무대에 한 표');
  assert.equal(stageVoteNotice({ code: 'vote_too_new' }), VOTE_TOO_NEW_NOTICE);
  assert.equal(stageVoteNotice({ code: 'rate_limited', message: '잠시 뒤 다시 시도해 주세요.' }), '잠시 뒤 다시 시도해 주세요.');
  assert.equal(stageShareId('#share/' + 'r'.repeat(24) + '/book'), 'r'.repeat(24));
  // 공유 주소는 방문 화면 주소로 바뀌어 열린다 — 방문 주소에서도 같은 공유 번호를 읽는다.
  assert.equal(stageShareId('#visit/' + 'r'.repeat(24) + '/book'), 'r'.repeat(24));
  assert.equal(stageShareId('#visit/' + 'r'.repeat(24) + '?moment=m1'), 'r'.repeat(24));
  assert.equal(stageShareId('#my/board?tree=t1'), '');
  assert.equal(stageMomentTitle({ title: '  Super Shy  ' }), 'Super Shy');
  assert.equal(stageMomentTitle({}), '공개 무대');
  // #952: 7일 안내 문구가 세 파일에 몇 번 적혔는지 세던 글자 검사는 지웠다(문구 중복은 화면 동작이 아니다).
  // 안내가 한 번만 뜨는지는 이 파일의 readStage·toggleStage 시험과 화면 시험이 확인한다.
});

test('#792 ⑤ readStage: 표지 순간이 공개 무대일 때만 상태를 준다 (없으면 null)', async () => {
  const moments = { ok: true, stageId: 'stage-9' };
  let detailCalled = 0;
  const api = {
    momentStage: async () => moments,
    stageDetail: async () => { detailCalled += 1; return { ok: true, voted: true, saved: true, weeklyVoters: 2, title: 'Super Shy' }; },
    voteStage: async () => ({ ok: true, weeklyVoters: 4 }),
  };
  const stage = await readStage({ api, shareId: 's'.repeat(24), momentId: 'm-1' });
  assert.equal(stage.stageId, 'stage-9');
  assert.equal(stage.voted, true);
  assert.equal(stage.weeklyVoters, null, '2표는 null(3 미만 — 숫자 숨김)');
  assert.equal(detailCalled, 1);
  assert.equal(await readStage({ api, shareId: 's'.repeat(24), momentId: '' }), null, '표지 순간이 없으면 확인하지 않는다');
  assert.equal(await readStage({ api: { momentStage: async () => ({ ok: false, code: 'stage_not_found' }) }, shareId: 's'.repeat(24), momentId: 'm-2' }), null, '공개 무대가 아니면 단추를 만들지 않는다');
});

test('#792 ⑤ toggleStage: 성공하면 누름 상태와 3 미만 규칙 숫자를 돌려준다', async () => {
  const api = { voteStage: async () => ({ ok: true, weeklyVoters: 7 }) };
  const done = await toggleStage({ api, stageId: 'stage-1', voted: false });
  assert.equal(done.ok, true);
  assert.equal(done.voted, true);
  assert.equal(done.weeklyVoters, 7);
  const blocked = await toggleStage({ api: { voteStage: async () => ({ ok: false, code: 'vote_too_new', message: VOTE_TOO_NEW_NOTICE }) }, stageId: 'stage-1', voted: false });
  assert.equal(blocked.ok, false);
  assert.equal(stageVoteNotice(blocked.answer), VOTE_TOO_NEW_NOTICE);
});

test('#792 ⑤ 인기 무대 빈 안내는 한 곳에서 온다', () => {
  assert.equal(POPULAR_STAGE_EMPTY, '이번 주 인기 무대를 모으고 있어요');
});

test('#1781 로그아웃 쓰기는 요청 전에 막고 한 안내를 부른다', async () => {
  const {LOGIN_PROMPT_TEXT} = await import('../public/v41/shell/login-prompt.mjs');
  let fetches = 0, prompts = 0;
  const api = createCommunityApi({
    fetchImpl: async () => { fetches += 1; return {status: 200, ok: true, json: async () => ({ok: true})}; },
    requireLogin: () => { prompts += 1; },
    isMember: () => false
  });
  const shareId = 's'.repeat(24);
  const writes = [
    () => api.favorite(shareId, true),
    () => api.react(shareId, true, 'heart'),
    () => api.voteStage('stage-1', true),
    () => api.comment(shareId, '안녕'),
    () => api.momentReact(shareId, 'm-1', true),
    () => api.momentComment(shareId, 'm-1', '안녕'),
    () => api.editComment('c-1', '고침'),
    () => api.report(shareId, '이유'),
    () => api.block(shareId)
  ];
  for (const write of writes) {
    const answer = await write();
    assert.equal(answer.ok, false);
    assert.equal(answer.code, 'login_required', '모든 쓰기 입구가 같은 코드를 돌려준다');
    assert.equal(answer.message, LOGIN_PROMPT_TEXT, '모든 쓰기 입구가 같은 문구를 돌려준다');
  }
  assert.equal(fetches, 0, '쓰기 요청 0건');
  assert.equal(prompts, writes.length, '쓰기마다 같은 안내를 한 번 부른다');
  const read = await api.comments(shareId);
  assert.equal(read.ok, true, '읽기는 그대로 보낸다');
  assert.equal(fetches, 1);
  let memberPrompts = 0;
  const memberApi = createCommunityApi({
    fetchImpl: async () => ({status: 200, ok: true, json: async () => ({ok: true})}),
    requireLogin: () => { memberPrompts += 1; },
    isMember: () => true
  });
  await memberApi.favorite(shareId, true);
  assert.equal(memberPrompts, 0, '로그인 상태에서는 안내하지 않는다');
});

test('#1273 7번 둘러보기: AI 명예회원 배지를 사람 회원과 구분한다(기존 토큰)', () => {
  const panel = fs.readFileSync(new URL('../public/v41/community-panel.mjs', import.meta.url), 'utf8');
  const moments = fs.readFileSync(new URL('../public/v41/community-moments.mjs', import.meta.url), 'utf8');
  const shellCss = fs.readFileSync(new URL('../public/v41/shell.css', import.meta.url), 'utf8');
  const momentsCss = fs.readFileSync(new URL('../public/v41/community.css', import.meta.url), 'utf8');
  // #1330: 두 배지를 한 줄로 합쳐도 별 표식은 유지한다.
  assert.match(panel, /✦ AI · [\s\S]{0,12}순간/, '트리 카드 배지에 별 표식');
  assert.match(moments, /moments-ai','✦ AI 명예회원'/, '순간 카드 배지에 별 표식');
  assert.match(shellCss, /community-cover-badge\.community-ai\{[^}]*var\(--lt-rose\)/, '카드 배지는 장미 토큰');
  assert.match(momentsCss, /\.moments-ai\{[^}]*var\(--lt-rose\)/, '순간 배지도 장미 토큰');
  assert.doesNotMatch(momentsCss, /\.moments-ai\{[^}]*var\(--lt-gold-line\)/, '사람 이름표와 같은 금색이 아니다');
});

test('#1846 1단계: 주인 칩은 서버 isOwner=true 댓글 머리줄에만 붙고 이름은 비교하지 않는다', async () => {
  const made = [];
  const fakeDocument = { createElement(tag) {
    const node = { tagName: tag, className: '', attrs: {}, children: [], textContent: '',
      setAttribute(k, v) { this.attrs[k] = v; },
      append(...items) { this.children.push(...items); } };
    made.push(node);
    return node;
  } };
  globalThis.document = fakeDocument;
  try {
    const {commentHead} = await import('../public/v41/community-comment-head.mjs');
    const owner = commentHead({authorLabel: '기록한 사람', isOwner: true}, {tail: ' · 오늘'});
    const badge = owner.children[2];
    assert.equal(owner.children[0], '기록한 사람');
    assert.equal(owner.children[1], ' ');
    assert.equal(badge.className, 'community-owner-badge');
    assert.equal(badge.attrs['aria-label'], '트리 주인');
    assert.equal(badge.textContent, '주인');
    assert.equal(owner.children[3], ' · 오늘');
    const guest = commentHead({authorLabel: '기록한 사람', isOwner: false}, {lead: 'AI 명예회원 · ', tail: ' · 오늘'});
    assert.deepEqual(guest.children, ['AI 명예회원 · 기록한 사람', ' · 오늘']);
    assert.equal(made.filter(node => node.className === 'community-owner-badge').length, 1);
  } finally {
    delete globalThis.document;
  }
});

test('#1846 2단계: 답글 쓰기는 parentId만 더해 보내고, 목록은 부모 아래로 묶는다', async () => {
  const calls = [];
  const api = createCommunityApi({fetchImpl: async (url, init = {}) => {
    calls.push({url, init});
    return new Response(JSON.stringify({comment: {id: 'c-new', body: ''}}), {status: 201, headers: {'content-type': 'application/json'}});
  }});
  await api.comment('s'.repeat(24), '답글', 'c-parent');
  assert.deepEqual(JSON.parse(calls.at(-1).init.body), {body: '답글', parentId: 'c-parent'});
  await api.comment('s'.repeat(24), '일반 댓글');
  assert.deepEqual(JSON.parse(calls.at(-1).init.body), {body: '일반 댓글'});
  await api.momentComment('s'.repeat(24), 'm1', '순간 답글', 'c-parent');
  assert.deepEqual(JSON.parse(calls.at(-1).init.body), {body: '순간 답글', parentId: 'c-parent'});
  const {commentThreads, REPLY_PREVIEW_COUNT} = await import('../public/v41/community-comment-thread.mjs');
  assert.equal(REPLY_PREVIEW_COUNT, 3);
  const threads = commentThreads([
    {id: 'b'}, {id: 'a'},
    {id: 'a1', parentId: 'a'}, {id: 'a2', parentId: 'a'},
    {id: 'orphan', parentId: 'gone'}
  ]);
  assert.deepEqual(threads.map(thread => thread.comment.id), ['b', 'a', 'orphan']);
  assert.deepEqual(threads[1].replies.map(row => row.id), ['a1', 'a2']);
  assert.equal(threads[2].replies.length, 0, '부모가 목록 밖인 답글은 일반 댓글처럼 보여 준다');
});

import {createViewerHide,VIEWER_HIDE_KEY,VIEWER_HIDE_LIMIT} from '../public/v41/community-viewer-hide.mjs';
test('#1842 viewer preferences persist, cap each list, undo and clear',()=>{
 const data=new Map();
 const storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
 const hide=createViewerHide(()=>storage);
 const item={shareId:'tree-a',id:'moment-a'};
 const other={shareId:'tree-a',id:'moment-b'};
 const undo=hide.hide('tree',item.shareId);
 assert.equal(hide.hidesMoment(item),true);
 assert.equal(hide.hidesMoment(other),true);
 assert.equal(hide.hidesMoment(item,'tree'),false);
 assert.equal(createViewerHide(()=>storage).hidesTree('tree-a'),true);
 assert.equal(undo(),true);
 assert.equal(hide.hidesMoment(item),false);
 hide.hide('moment',item.id);
 assert.equal(hide.hidesMoment(item,'tree'),true);
 assert.equal(hide.hidesMoment(other),false);
 for(let i=0;i<501;i++)hide.hide('tree','tree-'+i);
 for(let i=0;i<501;i++)hide.hide('moment','moment-'+i);
 const saved=JSON.parse(data.get(VIEWER_HIDE_KEY));
 assert.equal(saved.trees.length,VIEWER_HIDE_LIMIT);
 assert.equal(saved.moments.length,VIEWER_HIDE_LIMIT);
 assert.equal(hide.hidesTree('tree-0'),false);
 assert.equal(hide.count(),1000);
 hide.clear();
 assert.equal(createViewerHide(()=>storage).count(),0);
});
// #1864: 기록자 단위 숨김 — 한 저장 키를 넓히고 옛 모양도 그대로 읽는다.
test('#1864 viewer hide keeps the old shape and hides a whole owner',()=>{
 const data=new Map();
 const storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
 data.set(VIEWER_HIDE_KEY,JSON.stringify({trees:['tree-a'],moments:['moment-a']}));
 const hide=createViewerHide(()=>storage);
 assert.equal(hide.hidesTree('tree-a'),true,'옛 모양의 트리');
 assert.equal(hide.hidesMoment({id:'moment-a',shareId:'tree-b'}),true,'옛 모양의 순간');
 assert.equal(hide.hidesOwner('wind_garden'),false);
 const undo=hide.hide('owner','Wind_Garden',{title:'바람'});
 assert.equal(hide.hidesOwner('wind_garden'),true,'아이디는 소문자로 맞춘다');
 assert.equal(hide.hidesMoment({id:'m-9',shareId:'tree-z',owner:{handle:'wind_garden'}}),true,'그 기록자의 순간은 범위와 상관없이 빠진다');
 assert.equal(hide.hidesMoment({id:'m-9',shareId:'tree-z',owner:{handle:'wind_garden'}},'tree'),true);
 assert.equal(hide.hidesTree('tree-z'),false,'주인 숨김은 트리 숨김 목록을 건드리지 않는다');
 const saved=JSON.parse(data.get(VIEWER_HIDE_KEY));
 assert.deepEqual(Object.keys(saved),['trees','moments','owners'],'새 저장도 한 키 안의 세 목록');
 assert.equal(saved.trees[0].id||saved.trees[0],'tree-a','옛 값도 잃지 않는다');
 assert.equal(createViewerHide(()=>storage).hidesTree('tree-a'),true,'새 모양을 다시 읽어도 그대로');
 assert.equal(saved.owners[0].id,'wind_garden');
 assert.equal(saved.owners[0].title,'바람');
 assert.ok(Number.isFinite(saved.owners[0].at));
 assert.equal(undo(),true);
 assert.equal(hide.hidesOwner('wind_garden'),false);
 hide.hide('owner','other_owner');
 assert.equal(hide.forget('owner','other_owner'),true,'하나씩 다시 보기');
 assert.equal(hide.hidesOwner('other_owner'),false);
 assert.equal(hide.forget('owner','other_owner'),false,'없는 줄은 false');
});
test('#1864 viewer hide lists what was hidden and when, and keeps the cap',()=>{
 const data=new Map();
 const storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
 data.set(VIEWER_HIDE_KEY,JSON.stringify({trees:[{id:'tree-legacy'}],moments:['moment-legacy']}));
 const hide=createViewerHide(()=>storage);
 const legacy=hide.entries();
 assert.deepEqual(legacy.map(row=>[row.kind,row.id]).sort(),[['moment','moment-legacy'],['tree','tree-legacy']]);
 assert.equal(legacy[0].title,undefined,'제목이 없던 옛 줄은 제목 없음으로 그린다');
 hide.hide('tree','tree-new',{title:'바람',at:1000});
 hide.hide('moment','moment-new',{at:2000});
 hide.hide('owner','wind_garden',{at:3000});
 const rows=hide.entries();
 assert.equal(rows.find(row=>row.id==='tree-new').title,'바람');
 assert.equal(rows.find(row=>row.id==='tree-new').at,1000);
 assert.equal(rows.find(row=>row.id==='wind_garden').kind,'owner');
 assert.equal(hide.count(),5);
 for(let i=0;i<VIEWER_HIDE_LIMIT+5;i++)hide.hide('moment','moment-'+i);
 const saved=JSON.parse(data.get(VIEWER_HIDE_KEY));
 assert.equal(saved.moments.length,VIEWER_HIDE_LIMIT,'순간 목록만 상한에서 밀린다');
 assert.equal(saved.trees.length,2,'트리 목록은 그대로');
 assert.equal(saved.owners.length,1,'기록자 목록도 그대로');
 assert.equal(hide.count(),2+1+VIEWER_HIDE_LIMIT);
 // 설정에서 바꾸면 같은 기기의 둘러보기가 다시 읽는다(새 저장 키 없이).
 const panel=createViewerHide(()=>storage);
 hide.hide('owner','same_garden');
 assert.equal(panel.hidesOwner('same_garden'),false);
 panel.refresh();
 assert.equal(panel.hidesOwner('same_garden'),true);
 hide.clear();
 panel.refresh();
 assert.equal(panel.count(),0,'모두 다시 보기');
});
test('#1842 inaccessible or corrupt storage does not break the feed',()=>{
 const denied=createViewerHide(()=>{throw new Error('denied');});
 assert.equal(denied.count(),0);
 assert.equal(denied.hidesMoment({shareId:'a',id:'m'}),false);
 const undo=denied.hide('tree','a');
 assert.equal(denied.hidesTree('a'),true);
 assert.equal(undo(),true);
 assert.equal(denied.count(),0);
 const corrupted=createViewerHide(()=>({getItem:()=>'{',setItem:()=>{throw Error('denied');}}));
 assert.equal(corrupted.count(),0);
 corrupted.hide('moment','m');
 assert.equal(corrupted.hidesMoment({id:'m'}),true);
 corrupted.clear();
 assert.equal(corrupted.count(),0);
});

test('#1443 주인이 쓴 댓글만 이미 공개된 주인 @아이디를 개인 페이지로 잇는다', async () => {
  const fakeDocument = { createElement(tag) {
    return { tagName: tag, className: '', attrs: {}, children: [], textContent: '', href: '',
      setAttribute(k, v) { this.attrs[k] = v; },
      append(...items) { this.children.push(...items.filter(item => item !== '')); } };
  } };
  globalThis.document = fakeDocument;
  try {
    const {commentHead} = await import('../public/v41/community-comment-head.mjs');
    const owner = commentHead({authorLabel: '기록한 사람', isOwner: true}, {lead: 'AI 명예회원 · ', tail: ' · 오늘', ownerHandle: ' Tree_Keeper '});
    const link = owner.children[1];
    assert.equal(owner.children[0], 'AI 명예회원 · ');
    assert.equal(link.tagName, 'a');
    assert.equal(link.className, 'comment-owner-link');
    assert.equal(link.href, '#u/tree_keeper');
    assert.equal(link.textContent, '@tree_keeper');
    assert.equal(owner.children[3].textContent, '주인');
    for (const [comment, handle] of [[{authorLabel: '기록한 사람', isOwner: false}, 'tree_keeper'], [{authorLabel: '나', isOwner: true}, 'tree_keeper'], [{authorLabel: '기록한 사람', isOwner: true}, 'bad/handle']]) {
      const head = commentHead(comment, {ownerHandle: handle});
      assert.ok(!head.children.some(child => child?.tagName === 'a'), JSON.stringify(comment) + ' ' + handle);
      assert.equal(head.children[0], comment.authorLabel);
    }
  } finally {
    delete globalThis.document;
  }
});

test('#1443 개인 페이지 주소 한 벌: #u/<아이디>, 공유 /u/<아이디>, 형식이 틀리면 빈 아이디', async () => {
  const {personHandle, personHash, parsePersonHash, isPersonHash, personShareUrl} = await import('../public/v41/person-route.mjs');
  assert.equal(personHandle(' Tree_Keeper '), 'tree_keeper');
  assert.equal(personHandle('gardener-4821'), 'gardener-4821');
  for (const bad of ['ab', 'a'.repeat(21), 'bad/handle', '_lead', 'han-dle', '', null]) assert.equal(personHandle(bad), '', String(bad));
  assert.equal(personHash('Tree_Keeper'), '#u/tree_keeper');
  assert.deepEqual(parsePersonHash('#u/tree_keeper'), {handle: 'tree_keeper', view: '', visit: false});
  assert.deepEqual(parsePersonHash('#u/TREE_KEEPER'), {handle: 'tree_keeper', view: '', visit: false});
  assert.deepEqual(parsePersonHash('#u/bad.name'), {handle: '', view: '', visit: false});
  assert.deepEqual(parsePersonHash('#u/%E0'), {handle: '', view: '', visit: false});
  assert.deepEqual(parsePersonHash('#u/tree_keeper/book'), {handle: 'tree_keeper', view: 'book', visit: true}, '2단계: 보기 book을 방문 모드로 읽는다');
  for (const hash of ['#explore', '#share/abc/book', '#my/home', '#user/x', '']) assert.equal(isPersonHash(hash), false, hash);
  assert.equal(personShareUrl('Tree_Keeper', 'https://lovetree-4-0.pages.dev'), 'https://lovetree-4-0.pages.dev/u/tree_keeper');
});

// #1924 42번: 공개 트리 판의 순간 목록은 순간 수만큼 ♡·댓글 수를 하나씩 차례로 기다리지 않는다.
// 몇 개씩 함께 묻고(동시 요청 수에 상한), 응답 순서와 상관없이 목록 순서를 지킨다.
test('#1924 42번 순간 목록의 ♡·댓글 수는 몇 개씩 함께 받고 목록 순서를 지킨다',async()=>{
 const node=tag=>({tagName:tag,dataset:{},attrs:{},children:[],hidden:false,
  setAttribute(name,value){this.attrs[name]=String(value);},getAttribute(name){return this.attrs[name]??null;},
  append(...items){this.children.push(...items);},replaceChildren(...items){this.children=items;},
  addEventListener(){},querySelector(){return null;},querySelectorAll(){return [];}});
 const hadDocument='document' in globalThis,before=globalThis.document;
 globalThis.document={createElement:node};
 try{
  const {mountMomentList}=await import('../public/v41/community-moment-list.mjs');
  const moments=Array.from({length:10},(_,i)=>({id:'m'+i,title:'순간 '+i,date:'2026-11-0'+(i%9+1)}));
  let inFlight=0,maxInFlight=0;const asked=[],waiting=[];
  const api={publicShare:async()=>({ok:true,tree:{moments}}),
   momentStats:(_shareId,momentId)=>{asked.push(momentId);inFlight+=1;maxInFlight=Math.max(maxInFlight,inFlight);
    return new Promise(resolve=>waiting.push(()=>{inFlight-=1;resolve({ok:true,hearts:Number(momentId.slice(1)),aiHearts:0,comments:0,hearted:false});}));}};
  const host={isConnected:true,children:[],replaceChildren(...items){this.children=items;},querySelectorAll(){return [];}};
  const section={hidden:true};
  mountMomentList({section,host,api,shareId:'s'.repeat(24),when:value=>value,countLabel:(label,n)=>label+' '+n});
  const settle=()=>new Promise(resolve=>setTimeout(resolve,0));
  await settle();
  assert.ok(maxInFlight>1,`순간 수를 하나씩 차례로 묻지 않는다(동시에 ${maxInFlight}개)`);
  assert.ok(maxInFlight<=6,`한꺼번에 묻는 수에 상한이 있다(동시에 ${maxInFlight}개)`);
  // 늦게 보낸 요청부터 답해도 목록 순서는 그대로다.
  for(let guard=0;waiting.length&&guard<50;guard++){waiting.pop()();await settle();}
  assert.equal(section.hidden,false,'목록이 보인다');
  assert.deepEqual(asked.slice().sort(),moments.map(m=>m.id).sort(),'순간마다 한 번씩 묻는다');
  assert.deepEqual(host.children.map(item=>item.dataset.momentId),moments.map(m=>m.id),'목록 순서 유지');
 }finally{
  if(hadDocument)globalThis.document=before;else delete globalThis.document;
 }
});
