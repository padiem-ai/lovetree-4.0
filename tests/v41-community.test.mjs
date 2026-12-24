import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {createCommunityApi} from '../public/v41/community-api.mjs';
import {createProxy} from '../functions/_lib/proxy.js';
import {detectScriptLanguage,offersTranslation,offersTranslationForTarget,hangulShare,TRANSLATION_KO_HANGUL_HIDE_SHARE,TRANSLATION_SAME_NOTE_MS,createTranslationController,attachTextTranslation,failureReason} from '../public/v41/text-translation.mjs';
import {guardVisitWrite} from '../public/v41/api.mjs';
import {setVisitMode} from '../public/v41/visit-mode.mjs';
import {setLang} from '../public/v41/i18n/index.mjs';
import ko from '../public/v41/i18n/ko.mjs';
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
 const allowed=[['/api/community/shares','GET'],['/api/community/shares/'+ 's'.repeat(24)+'/comments','POST'],['/api/community/shares/'+ 's'.repeat(24)+'/favorite','PUT'],['/api/community/shares/'+ 's'.repeat(24)+'/reaction','DELETE'],['/api/community/shares/'+ 's'.repeat(24)+'/report','POST'],['/api/community/shares/'+ 's'.repeat(24)+'/block','POST'],['/api/community/comments/comment-1/block','POST'],['/api/community/people/quiet_fan/block','POST'],['/api/community/comments/comment-1','DELETE'],['/api/community/admin/reports/report-1','PATCH'],['/api/community/admin/ai-reviews','GET'],['/api/community/admin/ai-reviews/moment/m-1/resolve','POST']];
 for(const [path,method] of allowed){const headers=method==='POST'?{'content-type':'application/json','idempotency-key':'community-key-1'}:undefined;const response=await proxy({request:new Request('https://front.test'+path,{method,headers,body:method==='POST'?'{}':undefined}),env:{LOVETREE_API_ORIGIN:'https://api.test'}});assert.equal(response.status,200,`${method} ${path}`);}
 const denied=await proxy({request:new Request('https://front.test/api/community/unknown'),env:{LOVETREE_API_ORIGIN:'https://api.test'}});assert.equal(denied.status,404);
 const wrongMethod=await proxy({request:new Request('https://front.test/api/community/admin/ai-reviews',{method:'POST',headers:{'content-type':'application/json'},body:'{}'}),env:{LOVETREE_API_ORIGIN:'https://api.test'}});
 assert.equal(wrongMethod.status,405,'자동 판단 목록은 GET만 넘긴다');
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
  const {loginPromptText} = await import('../public/v41/shell/login-prompt.mjs');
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
    assert.equal(answer.message, loginPromptText(), '모든 쓰기 입구가 같은 문구를 돌려준다');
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
  const exploreCss = fs.readFileSync(new URL('../public/v41/community-explore.css', import.meta.url), 'utf8');
  const momentsCss = fs.readFileSync(new URL('../public/v41/community.css', import.meta.url), 'utf8');
  // #1330: 두 배지를 한 줄로 합쳐도 별 표식은 유지한다.
  assert.match(panel, /✦ AI · /, '트리 카드 배지에 별 표식');
  assert.match(panel, /t\('explore\.momentCountBadge'/, '트리 카드 배지 개수 문구');
  assert.match(moments, /moments-ai',t\('explore\.aiMemberBadge'\)/, '순간 카드 배지에 별 표식');
  assert.match(exploreCss, /community-cover-badge\.community-ai\{[^}]*var\(--lt-rose\)/, '카드 배지는 장미 토큰');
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

test('#2547: 댓글의 공개 아이디는 저마다 별도 링크, 나·탈퇴·지운 댓글은 이름 링크가 없다', async () => {
  globalThis.document = { createElement(tag) {
    return { tag, children: [], setAttribute() {}, append(...items) { this.children.push(...items); } };
  } };
  try {
    const {commentHead} = await import('../public/v41/community-comment-head.mjs');
    const head = commentHead({authorHandle:'fan_three', authorLabel:'@fan_three', aiTester:true});
    assert.equal(head.children.find(item => item?.tag === 'a')?.href, '#u/fan_three');
    assert.equal(head.children.find(item => item?.className === 'community-ai')?.textContent, 'AI 명예회원');
    for (const comment of [
      {mine:true, authorHandle:'my_handle', authorLabel:'나'},
      {isOwner:true, authorHandle:'', authorLabel:'떠난 회원'},
      {deleted:true, authorHandle:'deleted_fan', authorLabel:'@deleted_fan'}
    ]) assert.ok(!commentHead(comment,{ownerHandle:'old_owner'}).children.some(item=>item?.tag==='a'));
  } finally { delete globalThis.document; }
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

test('#1924 42번 공개 순간 목록의 통계를 한 번만 묻고 각 순간에 표시한다',async()=>{
 const node=tag=>({tagName:tag,dataset:{},attrs:{},children:[],hidden:false,
  setAttribute(name,value){this.attrs[name]=String(value);},getAttribute(name){return this.attrs[name]??null;},
  append(...items){this.children.push(...items);},replaceChildren(...items){this.children=items;},
  addEventListener(){},querySelector(){return null;},querySelectorAll(){return [];}});
 const hadDocument='document' in globalThis,before=globalThis.document;
 globalThis.document={createElement:node};
 try{
  const {mountMomentList}=await import('../public/v41/community-moment-list.mjs');
  const moments=Array.from({length:10},(_,i)=>({id:'m'+i,title:'순간 '+i}));
  const shareId='s'.repeat(24);
  for(const selected of [null,moments,[moments[2]],[]]){
   const requests=[];
   const api={
    publicShare:async id=>{requests.push(['tree',id]);return {ok:true,tree:{moments}};},
    momentStatsList:async id=>{
     requests.push(['stats',id]);
     return {ok:true,stats:[{momentId:'m9',hearted:true},{momentId:'m2',hearted:true}]};
    },
    momentStats:async(id,momentId)=>{
     requests.push(['single',id,momentId]);
     return {ok:true,hearted:true};
    }
   };
   const host={...node('div'),isConnected:true},section={hidden:true};
   mountMomentList({section,host,api,shareId,selectedMoments:selected,when:value=>value,countLabel:(label,n)=>label+' '+n});
   await new Promise(resolve=>setImmediate(resolve));
   const expectedRequests=new Map([
    [null,[['tree',shareId],['stats',shareId]]],
    [10,[['stats',shareId]]],
    [1,[['single',shareId,'m2']]],
    [0,[]]
   ]);
   assert.deepEqual(requests,expectedRequests.get(selected?.length??null));
   assert.equal(section.hidden,selected?.length===0);
   assert.deepEqual(host.children.map(item=>item.dataset.momentId),(selected??moments).map(moment=>moment.id));
   const hearted=host.children.filter(item=>item.children[1].children[0].getAttribute('aria-pressed')==='true');
   assert.deepEqual(hearted.map(item=>item.dataset.momentId),['m2','m9'].filter(id=>(selected??moments).some(moment=>moment.id===id)));
  }
  // #3135: 탈퇴 대기인 사람의 트리는 숫자를 404로 거절한다. 순간 줄은 그대로 서고 숫자만 없다.
  const refused={ok:false,status:404,code:'share_not_found',message:'공유 주소를 찾을 수 없어요.'};
  const host={...node('div'),isConnected:true},section={hidden:true};
  mountMomentList({section,host,api:{publicShare:async()=>({ok:true,tree:{moments}}),momentStatsList:async()=>refused},shareId,when:value=>value,countLabel:(label,n)=>label+' '+n});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(section.hidden,false);
  assert.deepEqual(host.children.map(item=>item.dataset.momentId),moments.map(moment=>moment.id));
  for(const item of host.children){
   const [heart,comments]=item.children[1].children;
   assert.equal(heart.getAttribute('aria-pressed'),'false');
   assert.deepEqual(heart.children.map(part=>part.textContent),['♡']);
   assert.match(comments.children[0].textContent,/ 0$/);
  }
 }finally{
  if(hadDocument)globalThis.document=before;else delete globalThis.document;
 }
});

// ───────── #2441 사용자 글 AI 번역(화면) — 글자 종류로 단추 노출, 컨트롤러, 단추 줄 동작 ─────────
test('#2441 번역 단추는 글 언어가 내 화면 언어와 다르다고 확실할 때만 보인다 — 같은 언어면 숨긴다',()=>{
 const kinds={ko:'사랑해요 정말로 고마워요',en:'I really love this song so much',ja:'大好きです、ありがとう',kana:'ありがとうございます',zh:'谢谢你的支持和喜欢',th:'รักนะจ๊ะ ขอบคุณมาก',ru:'Привет друг мой',short:'ok',url:'https://example.com/a?x=1',mixed:'사랑 love 愛 ありがとう'};
 assert.deepEqual(Object.fromEntries(Object.entries(kinds).map(([name,text])=>[name,detectScriptLanguage(text)])),{ko:'ko',en:'latin',ja:'ja',kana:'ja',zh:'zh',th:'th',ru:'other',short:'short',url:'short',mixed:'mixed'});
 // 화면 ko: 한글 글은 숨기고, 영어·일본어·태국어·러시아어는 보인다. 짧은 글·여러 글자가 섞인 글은 단정하지 않으니 숨긴다.
 const ko=Object.fromEntries(Object.entries(kinds).map(([name,text])=>[name,offersTranslation(text,'ko')]));
 assert.deepEqual(ko,{ko:false,en:true,ja:true,kana:true,zh:true,th:true,ru:true,short:false,url:false,mixed:false});
 // 화면 en: 라틴 글은 영어인지 알 수 없어 숨기고(AI 언어 판별은 다음 단계), 한글·일본어·중국어·태국어는 보인다.
 const en=Object.fromEntries(Object.entries(kinds).map(([name,text])=>[name,offersTranslation(text,'en')]));
 assert.deepEqual(en,{ko:true,en:false,ja:true,kana:true,zh:true,th:true,ru:true,short:false,url:false,mixed:false});
 assert.equal(offersTranslation('I love you so much','fr'),false,'지원하지 않는 화면 언어에는 보이지 않는다');
 assert.equal(offersTranslation('see https://example.com/long-address-here','en'),false,'주소는 글자로 세지 않는다');
});

function fakeTranslateApi({enabled=true,answers=null,calls={status:0,translate:[]}}={}){
 const queue=answers||[];
 return {calls,
  translationStatus:async()=>{calls.status+=1;return {ok:true,status:200,enabled};},
  translateText:async(input)=>{calls.translate.push(input);const next=queue.length?queue.shift():{ok:true,status:'ok',translated_text:'[번역] '+input.id,source_language:'en',target_lang:input.lang,cached:false,label:'AI'};return typeof next==='function'?next(input):next;}};
}
const source={kind:'comment',id:'cmt1',shareId:'s'.repeat(24),text:'Hello there my friend'};

test('#2441 컨트롤러: 켜짐은 한 번만 묻고, 같은 언어·짧은 글은 켜짐도 묻지 않는다',async()=>{
 setLang('ko');
 const api=fakeTranslateApi();
 const controller=createTranslationController({api});
 assert.equal(await controller.eligible({...source,text:'안녕하세요 정말 반가워요'}),false);
 assert.equal(await controller.eligible({...source,text:'ok'}),false);
 assert.equal(await controller.eligible({...source,shareId:''}),false,'공유 번호가 없는 내 글은 번역하지 않는다');
 assert.equal(api.calls.status,0,'보일 필요가 없는 글은 켜짐을 묻지 않는다');
 assert.equal(await controller.eligible(source),true);
 assert.equal(await controller.eligible({...source,id:'cmt2'}),true);
 assert.equal(api.calls.status,1,'켜짐은 한 번만 묻는다');
 assert.equal(await createTranslationController({api:fakeTranslateApi({enabled:false})}).eligible(source),false,'꺼져 있으면 단추를 보이지 않는다');
 const broken={translationStatus:async()=>({ok:false,status:0,code:'offline'}),translateText:async()=>({})};
 assert.equal(await createTranslationController({api:broken}).eligible(source),false,'켜짐을 못 읽으면 숨긴다');
});

test('#2441 컨트롤러: 저장된 번역·같은 글 동시 요청은 한 번만 보내고, 응답을 이유 하나로 줄인다',async()=>{
 setLang('ko');
 const api=fakeTranslateApi();
 const controller=createTranslationController({api});
 const [a,b]=await Promise.all([controller.translate(source),controller.translate(source)]);
 assert.deepEqual([a.ok,b.ok,a.text],[true,true,'[번역] cmt1']);
 assert.equal(api.calls.translate.length,1,'같은 글 동시 요청은 하나로 합친다');
 await controller.translate(source);
 assert.equal(api.calls.translate.length,1,'한 번 받은 번역은 화면에서 다시 요청하지 않는다');
 assert.deepEqual(api.calls.translate[0],{kind:'comment',id:'cmt1',shareId:source.shareId,lang:'ko'});
 setLang('en');
 await controller.translate(source);
 assert.equal(api.calls.translate.at(-1).lang,'en','화면 언어가 바뀌면 그 언어로 새로 요청한다');
 setLang('ko');
 const reasons=[[{ok:false,status:401,code:'unauthenticated'},'login'],[{ok:false,status:0,code:'login_required'},'login'],[{ok:false,status:503,code:'translate_off'},'off'],[{ok:false,status:429,code:'translation_limit'},'limit'],[{ok:false,status:429,code:'rate_limited'},'rate'],[{ok:false,status:409,code:'translation_source_changed'},'changed'],[{ok:false,status:422,code:'translation_same_language'},'same'],[{ok:false,status:502,code:'translate_unavailable'},'unavailable'],[{ok:false,status:404,code:'share_not_found'},'unavailable'],[{ok:false,status:0,code:'offline'},'unavailable']];
 for(const [answer,reason] of reasons){
  assert.equal(failureReason(answer),reason,answer.code);
  const result=await createTranslationController({api:fakeTranslateApi({answers:[answer]})}).translate({...source,id:'x'+reason});
  assert.deepEqual([result.ok,result.reason],[false,reason],answer.code);
 }
 let asked=0;
 const guard=createTranslationController({api:fakeTranslateApi({answers:[{ok:false,status:401,code:'unauthenticated'}]}),requireLogin:()=>{asked+=1;}});
 await guard.translate(source);
 const handled=createTranslationController({api:fakeTranslateApi({answers:[{ok:false,status:0,code:'login_required'}]}),requireLogin:()=>{asked+=1;}});
 await handled.translate(source);
 assert.equal(asked,1,'로그인 안내는 api가 이미 띄웠으면 다시 띄우지 않는다(401만 컨트롤러가 띄운다)');
});

test('#2441 컨트롤러: 다른 요청이 번역 중(202)이면 한 번만 다시 묻고, 그래도 대기면 안내만 한다',async()=>{
 const waited=[];
 const sleep=async ms=>{waited.push(ms);};
 const pending={ok:true,status:'pending',code:'translation_pending',retry_after_seconds:3};
 const settles=createTranslationController({api:fakeTranslateApi({answers:[pending]}),sleep});
 assert.equal((await settles.translate(source)).ok,true);
 assert.deepEqual(waited,[3000]);
 const stuck=createTranslationController({api:fakeTranslateApi({answers:[pending,pending]}),sleep});
 assert.deepEqual(await stuck.translate({...source,id:'again'}),{ok:false,reason:'pending'});
});

// 아주 작은 가짜 DOM — 단추 줄의 동작(번역·원문 토글·늦은 응답·언어 변경)만 본다.
function fakeDom(){
 const doc={root:null};
 class Node{
  constructor(tag){this.tag=tag;this.ownerDocument=doc;this.children=[];this.parent=null;this.className='';this.hidden=false;this.textContent='';this.title='';this.type='';this.disabled=false;this.lang='';this.attrs=new Map();this.handlers=[];}
  setAttribute(k,v){this.attrs.set(k,String(v));}
  removeAttribute(k){this.attrs.delete(k);if(k==='lang')this.lang='';}
  append(...nodes){for(const n of nodes){n.remove();n.parent=this;this.children.push(n);}}
  before(n){n.remove();n.parent=this.parent;this.parent.children.splice(this.parent.children.indexOf(this),0,n);}
  after(n){n.remove();n.parent=this.parent;this.parent.children.splice(this.parent.children.indexOf(this)+1,0,n);}
  remove(){if(!this.parent)return;this.parent.children.splice(this.parent.children.indexOf(this),1);this.parent=null;}
  get isConnected(){let p=this;while(p.parent)p=p.parent;return p===doc.root;}
  addEventListener(type,fn){if(type==='click')this.handlers.push(fn);}
  async click(){for(const fn of this.handlers)await fn();}
 }
 doc.createElement=tag=>new Node(tag);
 doc.root=new Node('root');
 return doc;
}
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
function mounted(api,text='Hello there my friend',extra={}){
 const doc=fakeDom(),row=doc.createElement('article'),body=doc.createElement('p');
 body.textContent=text;row.append(body);doc.root.append(row);
 const control=attachTextTranslation({api,textNode:body,source:{...source,text},...extra});
 return {doc,row,body,control};
}
const parts=control=>{const kids=control.element.children;const find=c=>kids.find(n=>n.className===c);return {toggle:find('lt-translate-toggle'),picker:find('lt-translate-picker'),note:find('lt-translate-note'),menu:find('lt-translate-menu'),badge:control.element.parent.children.find(n=>n.className==='lt-translate-badge')};};

test('#2441 단추 줄: 보이기 → 번역문 + AI 번역 표시 → 원문 보기 토글, 원문은 그대로 복원된다',async()=>{
 setLang('ko');
 const api=fakeTranslateApi();
 const {body,control}=mounted(api);
 await tick();
 const {toggle,badge}=parts(control);
 assert.equal(control.element.hidden,false,'영어 글은 한국어 화면에서 단추가 보인다');
 assert.equal(toggle.textContent,'번역 보기 · 한국어');
 assert.equal(badge.hidden,true);
 await toggle.click();
 assert.equal(body.textContent,'[번역] cmt1');
 assert.equal(body.lang,'ko','번역문 요소에 대상 언어를 표시한다');
 assert.equal(badge.hidden,false);assert.equal(badge.textContent,'AI 번역');
 assert.equal(toggle.textContent,'원문 보기');
 await toggle.click();
 assert.equal(body.textContent,'Hello there my friend','원문 복원');
 assert.equal(body.lang,'');assert.equal(badge.hidden,true);assert.equal(toggle.textContent,'번역 보기 · 한국어');
 await toggle.click();
 assert.equal(body.textContent,'[번역] cmt1');
 assert.equal(api.calls.translate.length,1,'토글을 반복해도 다시 요청하지 않는다');
});

test('#2441 단추 줄: 같은 언어 글·꺼짐·공유 없는 글에는 단추가 없다',async()=>{
 setLang('ko');
 assert.equal(mounted(fakeTranslateApi(),'안녕하세요 오늘도 좋은 하루').control.element.hidden,true,'한국어 글은 한국어 화면에서 숨긴다');
 const off=mounted(fakeTranslateApi({enabled:false}));await tick();
 assert.equal(off.control.element.hidden,true,'기능이 꺼져 있으면 숨긴다');
 setLang('en');
 assert.equal(mounted(fakeTranslateApi(),'Hello there my friend').control.element.hidden,true,'영어 화면에서 라틴 글은 숨긴다');
 const korean=mounted(fakeTranslateApi(),'안녕하세요 오늘도 좋은 하루');await tick();
 assert.equal(korean.control.element.hidden,false,'영어 화면에서 한국어 글은 보인다');
 assert.equal(parts(korean.control).toggle.textContent,'Translate · English');
 setLang('ko');
 const noShare=mounted(fakeTranslateApi());noShare.control.bind({...source,shareId:''});await tick();
 assert.equal(noShare.control.element.hidden,true);
});

test('#2441 단추 줄: 실패하면 원문이 그대로 남고 안내 줄만 바뀐다 — 한도·꺼짐',async()=>{
 setLang('ko');
 for(const [answer,noteText,hidden,label] of [[{ok:false,status:502,code:'translate_unavailable'},'지금은 번역할 수 없어요. 원문은 그대로 볼 수 있어요.',false,'다시 번역'],[{ok:false,status:429,code:'translation_limit'},'오늘 사용할 수 있는 번역 횟수를 모두 썼어요. 내일 다시 시도해 주세요.',false,'번역 보기 · 한국어']]){
  const {body,control}=mounted(fakeTranslateApi({answers:[answer]}));
  await tick();
  const {toggle,note}=parts(control);
  await toggle.click();
  assert.equal(body.textContent,'Hello there my friend','원문 유지');
  assert.equal(note.textContent,noteText);assert.equal(note.hidden,false);assert.equal(note.attrs.get('role'),'status');
  assert.equal(control.element.hidden,hidden,answer.code);
  assert.equal(toggle.textContent,label,answer.code);
  assert.equal(toggle.disabled,false);
 }
});

test('#2532 작은 고침: 한글이 일정 비율 섞인 글은 한국어 화면에서 단추를 숨기고 다른 대상에서는 보인다',()=>{
 const mixed='Midnight stage concert encore live fancam moments 오늘 밤 무대 전체 직캠 하이라이트 모음';
 assert.equal(detectScriptLanguage(mixed),'latin','영어 우세 글');
 assert.ok(hangulShare(mixed)>=TRANSLATION_KO_HANGUL_HIDE_SHARE,'한글 비율이 기준 이상 '+hangulShare(mixed).toFixed(3));
 assert.equal(offersTranslation(mixed,'ko'),false,'한국어 화면에서는 숨긴다');
 assert.equal(offersTranslationForTarget(mixed,'ko'),false,'한국어 대상에서는 숨긴다');
 assert.equal(offersTranslationForTarget(mixed,'ja'),true,'일본어 대상에서는 보인다');
 const pure='Midnight stage concert encore live fancam moments';
 assert.ok(hangulShare(pure)<TRANSLATION_KO_HANGUL_HIDE_SHARE);
 assert.equal(offersTranslation(pure,'ko'),true,'한글이 없는 영어 글은 한국어 화면에서 보인다');
});

test('#2614 일본어·한국어가 섞인 글에도 번역 단추가 보인다 — 짧은 글 기준은 그대로',()=>{
 // 일본어 트리 제목: 라틴 고유명사+가나+한자라 우세 판정으로는 섞인 글로 떨어지지만 일본어 글이다.
 assert.equal(offersTranslation('TWICEの瞬間','en'),true,'영어 화면에서 일본어 트리 제목에 단추가 보인다');
 assert.equal(offersTranslation('TWICEの瞬間','ko'),true,'한국어 화면에서도 일본어 제목에 단추가 보인다');
 assert.equal(offersTranslationForTarget('TWICEの瞬間','ja'),false,'일본어 대상으로는 일본어 글을 숨긴다');
 assert.equal(offersTranslationForTarget('TWICEの瞬間','en'),true,'영어 대상에서는 보인다');
 assert.equal(detectScriptLanguage('何度見ても元気が出る表情。'),'ja','일본어 메모는 일본어로 판정한다');
 assert.equal(offersTranslation('何度見ても元気が出る表情。','en'),true,'일본어 메모에도 단추가 보인다');
 // 한국어+영어 노래 제목이 섞인 순간 제목: 한글 4자 이상이면 영어 화면에 보인다.
 const mixedKo='카리나 직캠 - Jingle Bell Rock + Santa Baby 261128';
 assert.ok(hangulShare(mixedKo)>0.15,'한글 비율 '+hangulShare(mixedKo).toFixed(3));
 assert.equal(offersTranslation(mixedKo,'en'),true,'한국어가 섞인 순간 제목에도 영어 화면에서 단추가 보인다');
 assert.equal(offersTranslationForTarget(mixedKo,'en'),true,'영어 대상으로 보인다');
 assert.equal(offersTranslation(mixedKo,'ko'),true,'한국어 화면에서는 영어 제목이라 단추가 보인다(기존 규칙)');
 // 기준 유지: 4자 미만은 언어 판정이 불안정해 숨긴다(#2614에서 이유를 코드에 남겼다).
 assert.equal(offersTranslation('봄날','en'),false,'두 글자 한국어 제목은 숨긴다');
 assert.equal(offersTranslation('사랑해','en'),false,'세 글자 글은 숨긴다');
 // 가짜 섞임(한글 2자+가나+한자+라틴)은 여전히 단정하지 않는다.
 assert.equal(offersTranslation('사랑 love 愛 ありがとう','en'),false,'여러 글자가 조금씩 섞인 글은 숨긴다');
});

test('#2532 작은 고침: 같은 언어 답이면 이미 내 언어예요를 잠깐 보인 뒤 접는다',async()=>{
 setLang('ko');
 const delays=[];let releaseDelay;
 const delay=(ms)=>{delays.push(ms);return new Promise(resolve=>{releaseDelay=resolve;});};
 const {control}=mounted(fakeTranslateApi({answers:[{ok:false,status:422,code:'translation_same_language'}]}),'Hello there my friend',{delay});
 await tick();
 const {toggle,picker,note}=parts(control);
 await toggle.click();
 assert.equal(note.textContent,'이미 내 언어예요.');assert.equal(note.hidden,false);
 assert.equal(control.element.hidden,false,'잠깐은 보인다');
 assert.equal(toggle.hidden,true,'단추는 접고 안내만 남긴다');assert.equal(picker.hidden,true);
 assert.deepEqual(delays,[TRANSLATION_SAME_NOTE_MS]);
 releaseDelay();await tick();await tick();
 assert.equal(control.element.hidden,true,'시간이 지나면 접힌다');
 assert.equal(note.hidden,true);
});

test('#2441 단추 줄: 글이 바뀌거나 화면 언어가 바뀌면 옛 응답·옛 번역을 그리지 않는다',async()=>{
 setLang('ko');
 let release;
 const gate=new Promise(resolve=>{release=resolve;});
 const api=fakeTranslateApi({answers:[async()=>{await gate;return {ok:true,status:'ok',translated_text:'늦은 번역',source_language:'en',target_lang:'ko'};}]});
 const {body,control}=mounted(api);
 await tick();
 const {toggle}=parts(control);
 const pressing=toggle.click();
 await tick();
 assert.equal(toggle.textContent,'번역하고 있어요…');assert.equal(toggle.attrs.get('aria-busy'),'true');assert.equal(toggle.disabled,true);
 body.textContent='Edited comment text';
 control.bind({...source,text:'Edited comment text'}); // 글이 바뀌었다(수정)
 release();await pressing;
 assert.equal(body.textContent,'Edited comment text','늦게 온 옛 응답은 그리지 않는다');
 // 번역을 보이는 중에 화면 언어가 바뀌면 원문으로 되돌리고 새 언어로 단추를 다시 정한다.
 const shown=mounted(fakeTranslateApi());await tick();
 await parts(shown.control).toggle.click();
 assert.equal(shown.body.textContent,'[번역] cmt1');
 setLang('en');
 assert.equal(shown.body.textContent,'Hello there my friend','언어가 바뀌면 원문으로 돌아온다');
 await tick();
 assert.equal(shown.control.element.hidden,true,'영어 화면에서는 영어 글에 단추가 없다');
 setLang('ko');
 await tick();
 assert.equal(shown.control.element.hidden,false);
});

test('#2441 api: 번역 요청은 글 번호·종류·언어만 싣고, 방문(읽기 전용) 중에도 막히지 않는다',async()=>{
 const calls=[],fetchImpl=async(url,init={})=>{calls.push({url,init});return new Response('{"ok":true,"enabled":true}',{headers:{'content-type':'application/json'}});};
 const api=createCommunityApi({fetchImpl});
 await api.translationStatus();
 await api.translateText({kind:'moment_title',id:'m1',shareId:'s'.repeat(24),lang:'en'});
 assert.deepEqual([calls[0].url,calls[0].init.method??'GET'],['/api/text-translations/status','GET']);
 assert.equal(calls[1].url,'/api/text-translations');
 assert.equal(calls[1].init.method,'POST');
 assert.deepEqual(JSON.parse(calls[1].init.body),{source_kind:'moment_title',source_id:'m1',share_id:'s'.repeat(24),target_lang:'en'});
 let asked=0;
 const guarded=createCommunityApi({fetchImpl,requireLogin:()=>{asked+=1;},isMember:()=>false});
 const loggedOut=await guarded.translateText({kind:'comment',id:'c1',shareId:'s'.repeat(24),lang:'ko'});
 assert.deepEqual([loggedOut.ok,loggedOut.code,asked],[false,'login_required',1],'로그아웃이면 요청을 보내지 않고 공통 로그인 안내');
 assert.equal(calls.length,2);
 setVisitMode(true);
 try{
  assert.equal(guardVisitWrite('/api/text-translations',{method:'POST'}),null,'방문 중에도 번역은 보낸다');
  const blocked=guardVisitWrite('/api/workspace',{method:'PUT'});
  assert.equal(blocked?.code,'visit_read_only','다른 쓰기는 그대로 막힌다');
  assert.equal(blocked?.message,ko['visit.readOnly'],'#3022: 방문 중 저장 막힘 안내는 ko 열쇠 문구다');
 }finally{setVisitMode(false);}
 assert.equal(attachTextTranslation({api:{},textNode:{},source}),null,'번역 메서드가 없는 api에는 아무것도 붙이지 않는다');
});

test('#2441 트리 제목도 같은 부품으로 붙는다 — 공유 번호로 가리키고, 원문 언어가 대상과 같다고 돌아오면 번역된 것처럼 보이지 않는다',async()=>{
 setLang('ko');
 const api=fakeTranslateApi();
 const tree={kind:'tree_title',id:'s'.repeat(24),shareId:'s'.repeat(24),text:'Midnight stage notes'};
 const {body,control}=mounted(api,tree.text);
 control.bind(tree);
 await tick();
 assert.equal(control.element.hidden,false,'영어 트리 제목은 한국어 화면에서 단추가 보인다');
 await parts(control).toggle.click();
 assert.deepEqual(api.calls.translate.at(-1),{kind:'tree_title',id:tree.id,shareId:tree.shareId,lang:'ko'});
 assert.equal(body.textContent.startsWith('[번역]'),true);
 // Chat 은 원문 언어가 target 과 같으면 원문을 ok 로 돌려준다(detected_lang === target_lang) — 번역된 것처럼 'AI 번역'을 붙이지 않는다.
 const echoApi=fakeTranslateApi({answers:[{ok:true,status:'ok',translated_text:'Midnight stage notes',source_language:'ko',target_lang:'ko',cached:false,label:'AI'}]});
 const echoed=mounted(echoApi,tree.text);
 echoed.control.bind(tree);await tick();
 const echoParts=parts(echoed.control);
 await echoParts.toggle.click();
 assert.equal(echoed.body.textContent,'Midnight stage notes','원문 그대로');
 assert.equal(echoParts.badge.hidden,true,'AI 번역 표시 없음');
 assert.equal(echoParts.note.textContent,'이미 내 언어예요.');
 assert.equal(echoed.control.element.hidden,false,'같은 언어 안내는 잠깐 보인다(#2532 작은 고침)');
 assert.equal(echoParts.toggle.hidden,true,'단추는 접고 안내만 남긴다');
});

function fakeStorage(){
 const map=new Map();
 return {getItem:k=>map.get(k)??null,setItem:(k,v)=>{map.set(k,String(v));},removeItem:k=>{map.delete(k);}};
}

test('#2530 언어 고르기 목록: 목록에서 고르면 저장되고 그 언어로 번역한다',async()=>{
 setLang('ko');
 const storage=fakeStorage();
 globalThis.localStorage=storage;
 try{
  const api=fakeTranslateApi();
  const {control,body}=mounted(api);
  await tick();
  const {toggle,picker,menu}=parts(control);
  assert.equal(toggle.textContent,'번역 보기 · 한국어');
  assert.equal(menu.hidden,true);
  await picker.click();
  assert.equal(menu.hidden,false,'▾를 누르면 목록이 열린다');
  const ja=menu.children.find(n=>n.attrs?.get('data-translation-lang-code')==='ja');
  assert.ok(ja,'자주 쓰는 언어에 일본어가 있다');
  // #790: 포르투갈어를 더해 고르는 언어가 일곱이다.
  assert.equal(menu.children.filter(n=>n.className==='lt-translate-menu-item').length,7);
  await ja.click();
  await tick();
  assert.equal(storage.getItem('lt41.translationLang'),'ja','손님은 이 기기에 저장한다');
  assert.equal(menu.hidden,true,'고르면 목록이 닫힌다');
  // #2614: 고르면 단추 글자만 바뀌지 않고 바로 그 언어로 번역해 보인다.
  assert.equal(api.calls.translate.at(-1).lang,'ja','고른 언어로 곧바로 번역한다');
  assert.equal(body.textContent,'[번역] cmt1','고른 언어로 번역한 글이 보인다');
  assert.equal(toggle.textContent,'원문 보기');
  await toggle.click();
  assert.equal(body.textContent,'Hello there my friend','원문으로 돌아간다');
  assert.equal(toggle.textContent,'번역 보기 · 日本語');
 }finally{delete globalThis.localStorage;}
});

test('#2530 번역 목록 맨 아래 AI 부탁: 목록이 닫히고 도우미 판 열기 이벤트에 글 내용이 실린다',async()=>{
 setLang('ko');
 const storage=fakeStorage();
 globalThis.localStorage=storage;
 const seen=[];
 const onOpen=(e)=>seen.push(e.detail);
 // Node 전역에는 addEventListener가 없어 가짜 DOM이 dispatch하는 창 역할을 작은 허브로 대신한다.
 const hub=new EventTarget();
 globalThis.addEventListener=hub.addEventListener.bind(hub);
 globalThis.removeEventListener=hub.removeEventListener.bind(hub);
 globalThis.dispatchEvent=hub.dispatchEvent.bind(hub);
 hub.addEventListener('lt41-assist-open',onOpen);
 try{
  const api=fakeTranslateApi();
  const {control,body}=mounted(api);
  await tick();
  const {picker,menu,toggle}=parts(control);
  await picker.click();
  assert.equal(menu.hidden,false,'▾를 누르면 목록이 열린다');
  const trigger=menu.children.find(n=>n.className.includes('lt-translate-custom-trigger'));
  assert.equal(trigger.textContent,'✦ AI에게 부탁하기…','맨 아래가 AI 부탁이다(옛 직접 쓰기 대체)');
  assert.equal(trigger.attrs.get('role'),'menuitem','AI 부탁은 언어 고르기가 아니라 실행 단추');
  await trigger.click();
  assert.equal(menu.hidden,true,'누르면 목록이 닫힌다');
  assert.equal(seen.length,1,'도우미 판 열기 이벤트가 한 번 뜬다');
  // #2794: 번역 문맥은 원문이 어디서 왔는지(kind)와 그 공개 항목(shareId)도 함께 싣는다.
  assert.deepEqual(seen[0].initialContent,{type:'translate',id:'cmt1',title:'번역',text:'Hello there my friend',kind:'comment',shareId:'ssssssssssssssssssssssss'},'판에 이 글을 담아 연다');
  assert.ok(seen[0].from,'돌아갈 자리로 여는 단추가 실린다');
  assert.equal(storage.getItem('lt41.translationLang'),null,'AI 부탁은 번역 언어를 저장하지 않는다');
  assert.equal(api.calls.translate.length,0,'AI 부탁은 곧바로 번역 요청을 보내지 않는다');
  assert.equal(body.textContent,'Hello there my friend','원문은 그대로 남는다');
  // 자주 쓰는 언어로 바로 번역하는 흐름은 그대로다(#2614: 고르면 곧바로 번역한다).
  // 영어 글에 영어를 고르면 같은 언어라 단추가 접히므로, 여기서는 한국어(기본 대상)로 고른다.
  await picker.click();
  const koItem=menu.children.find(n=>n.attrs?.get('data-translation-lang-code')==='ko');
  assert.ok(koItem,'자주 쓰는 언어에 한국어가 있다');
  await koItem.click();
  await tick();
  assert.equal(storage.getItem('lt41.translationLang'),'ko','언어 목록 고르기는 그대로 저장된다');
  assert.equal(api.calls.translate.at(-1).lang,'ko','고른 언어로 곧바로 번역한다');
  assert.equal(body.textContent,'[번역] cmt1','고른 언어로 번역한 글이 보인다');
  await toggle.click();
  assert.equal(body.textContent,'Hello there my friend','원문으로 돌아간다');
 }finally{hub.removeEventListener('lt41-assist-open',onOpen);delete globalThis.addEventListener;delete globalThis.removeEventListener;delete globalThis.dispatchEvent;delete globalThis.localStorage;}
});

test('#2530 번역문 요소에 lang이 붙고 원문으로 돌아오면 지워진다 — 목록 이름에도 lang',async()=>{
 setLang('ko');
 const storage=fakeStorage();
 globalThis.localStorage=storage;
 try{
  const api=fakeTranslateApi({answers:[{ok:true,translated_text:'こんにちは、ありがとう。',source_language:'en',target_lang:'ja'}]});
  const {control,body}=mounted(api);
  await tick();
  const {picker,menu,toggle}=parts(control);
  await picker.click();
  const langOf=code=>menu.children.find(n=>n.attrs?.get('data-translation-lang-code')===code)?.attrs?.get('lang');
  assert.equal(langOf('ja'),'ja');
  assert.equal(langOf('zh'),'zh');
  assert.equal(langOf('th'),'th');
  await menu.children.find(n=>n.attrs?.get('data-translation-lang-code')==='ja').click();
  await tick();
  assert.equal(toggle.attrs?.get('lang'),'ja','칩에도 대상 언어 lang이 붙는다');
  // #2614: 고르면 단추를 한 번 더 누르지 않아도 번역문이 보인다.
  assert.equal(body.textContent,'こんにちは、ありがとう。');
  assert.equal(body.attrs?.get('lang'),'ja','번역문 요소에 lang이 붙는다');
  await toggle.click();
  assert.equal(body.textContent,'Hello there my friend');
  assert.equal(body.attrs?.get('lang'),undefined,'원문으로 돌아오면 lang이 지워진다');
 }finally{delete globalThis.localStorage;}
});

test('#2530 고른 언어가 있으면 그 언어 기준으로 단추를 보인다 — 한국어 글도 영어로 고르면 보인다',async()=>{
 setLang('ko');
 const storage=fakeStorage();
 storage.setItem('lt41.translationLang','en');
 globalThis.localStorage=storage;
 try{
  const {control}=mounted(fakeTranslateApi(),'안녕하세요 오늘도 좋은 하루');
  await tick();
  assert.equal(control.element.hidden,false,'한국어 글도 고른 영어로는 번역할 수 있다');
  assert.equal(parts(control).toggle.textContent,'번역 보기 · English');
 }finally{delete globalThis.localStorage;}
});

// #2530 화면: ja·zh·th 번역문 요소에 lang이 붙고 계산된 글꼴 크기가 번역 전 글과 같은지(12px 이상).
test('#2530 화면: ja·zh·th 번역문 lang 속성과 글꼴 크기',async(t)=>{
 let chromium=null;
 try{({chromium}=await import('playwright'));}catch{return t.skip('playwright 없음');}
 const {existsSync}=await import('node:fs');
 if(!existsSync(chromium.executablePath()))return t.skip('Chromium 없음');
 const {createServer}=await import('node:http');
 const {createReadStream}=await import('node:fs');
 const {stat}=await import('node:fs/promises');
 const pathMod=await import('node:path');
 const {fileURLToPath}=await import('node:url');
 const {listenOnSafePort}=await import('./helpers/safe-port.mjs');
 const ROOT=pathMod.resolve(fileURLToPath(new URL('..',import.meta.url)));
 const PUB=pathMod.join(ROOT,'public');
 const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json'};
 const PROBE=`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/v41/shell.css"><link rel="stylesheet" href="/v41/community.css"><link rel="stylesheet" href="/v41/identity.css"></head>
<body><main id="stage"><button id="open-btn" type="button">둘러보기</button>
<dialog id="community-panel"><header><button data-close="community-panel" type="button">×</button></header>
<div class="community-tabs"><button type="button" id="community-tab-trees">트리</button><button type="button" id="community-tab-moments">순간</button></div>
<form id="community-search-form"><label for="community-query">가수·노래·무대 찾기</label><input id="community-query" type="search" maxlength="80" placeholder="가수·노래·무대 찾기" autocomplete="off"><label class="community-sort-label"><span>정렬</span><select id="community-sort"><option value="newest">최신순</option><option value="popular">많이 담긴 순</option></select></label><button type="submit">찾기</button></form>
<p id="community-feedback" role="status"></p><section id="community-list" aria-live="polite"></section>
<button id="community-more" type="button" hidden>다음 공개 트리 보기</button><dialog id="community-preview"></dialog></dialog></main>
<script type="module">import {mountCommunity} from '/v41/community-panel.mjs';
mountCommunity({button:document.getElementById('open-btn'),dialog:document.getElementById('community-panel'),onOpenShare:()=>{},onStartRecord:()=>{},onShareOwn:()=>{},hasOwnTree:()=>false});</script></body></html>`;
 const server=createServer(async(req,res)=>{
  const clean=decodeURIComponent((req.url||'/').split('?')[0]);
  if(clean==='/probe'){res.writeHead(200,{'content-type':MIME['.html']});res.end(PROBE);return;}
  const file=pathMod.join(PUB,clean);
  try{const st=await stat(file);if(!st.isFile()){res.writeHead(404);res.end();return;}res.writeHead(200,{'content-type':MIME[pathMod.extname(file)]||'application/octet-stream'});createReadStream(file).pipe(res);}catch{res.writeHead(404);res.end();}
 });
 await listenOnSafePort(server);
 const port=server.address().port;
 const TEXTS={ja:'今日は本当に素敵な舞台でした。',zh:'今晚的舞台真的很美，谢谢分享。',th:'เวทีคืนนี้สวยมาก ขอบคุณที่แบ่งปัน'};
 const browser=await chromium.launch();
 try{
  for(const code of ['ja','zh','th']){
   const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width:390,height:844}});
   const page=await ctx.newPage();
   await page.route('**/api/**',route=>{
    const req=route.request(),url=new URL(req.url()),p=url.pathname;
    const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
    if(p==='/api/text-translations/status')return json({ok:true,enabled:true});
    if(p==='/api/text-translations'&&req.method()==='POST'){
     const body=JSON.parse(req.postData()||'{}');
     return json({status:'ok',translated_text:TEXTS[body.target_lang]||TEXTS.ja,source_language:'en',target_lang:body.target_lang,target_lang_name:body.target_lang,cached:false,label:'AI'});
    }
    if(p==='/api/community/shares'&&req.method()==='GET')return json({ok:true,totalVisible:1,groups:[],groupsAll:[],nextCursor:null,items:[{shareId:'capshare00000000000001',title:'Midnight stage',subject:'Moonlit garden',summary:'',emotions:[],momentCount:1,entryMomentId:'m0',view:'book',cover:null,createdAt:'2026-12-10T00:00:00.000Z',lastActivityAt:'2026-12-10T01:00:00.000Z',stats:{},saveCount:0,owner:{handle:'gardener-0001'}}]});
    if(p.endsWith('/comments')&&req.method()==='GET')return json({ok:true,comments:[{id:'cmtcap0001',body:'This stage was really beautiful tonight, thank you.',subjectId:'other0001',authorLabel:'꽃님',owner:{handle:'gardener-0002'},createdAt:'2026-12-11T00:00:00.000Z',edited:false,canEdit:false,canDelete:false,status:'visible'}]});
    if(p.endsWith('/moments'))return json({ok:true,moments:[]});
    return json({ok:true,items:[],comments:[],moments:[],stats:{}});
   });
   await page.addInitScript(c=>{try{localStorage.setItem('lt41.translationLang',c);}catch{}},code);
   await page.goto(`http://127.0.0.1:${port}/probe`,{waitUntil:'domcontentloaded'});
   await page.locator('#open-btn').click();
   await page.waitForSelector('#community-panel[open]',{timeout:15000});
   await page.locator('.community-card-open, button.community-card').first().press('Enter');
   const commentP=page.locator('#community-preview p',{hasText:'beautiful tonight'}).first();
   await commentP.waitFor({timeout:20000});
   const before=await commentP.evaluate(el=>getComputedStyle(el).fontSize);
   const box=page.locator('xpath=//p[contains(.,"beautiful tonight")]/following-sibling::*[contains(@class,"lt-translate")]').first();
   await box.locator('.lt-translate-toggle').click();
   const translatedP=page.locator('#community-preview p',{hasText:TEXTS[code]}).first();
   await translatedP.waitFor({timeout:20000});
   assert.equal(await translatedP.getAttribute('lang'),code,`${code} 번역문에 lang이 붙는다`);
   const after=await translatedP.evaluate(el=>getComputedStyle(el).fontSize);
   assert.equal(after,before,`${code} 번역문의 글꼴 크기가 번역 전 글과 같다`);
   assert.ok(parseFloat(after)>=12,`${code} 글꼴 크기가 12px 이상이다`);
   await ctx.close();
  }
  // #2530 넓은 화면: 목록 언어 이름의 글자 크기가 모두 같고, 칩 화살표가 글자에서 8px 이내에 붙는다.
  for(const vp of [{width:1440,height:900},{width:390,height:844},{width:390,height:700},{width:844,height:390},{width:740,height:360}]){
   const ctx=await browser.newContext({ locale: 'ko-KR',viewport:vp});
   const page=await ctx.newPage();
   await page.route('**/api/**',route=>{
    const req=route.request(),url=new URL(req.url()),p=url.pathname;
    const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
    if(p==='/api/text-translations/status')return json({ok:true,enabled:true});
    if(p==='/api/community/shares'&&req.method()==='GET')return json({ok:true,totalVisible:1,groups:[],groupsAll:[],nextCursor:null,items:[{shareId:'capshare00000000000001',title:'Midnight stage',subject:'Moonlit garden',summary:'',emotions:[],momentCount:1,entryMomentId:'m0',view:'book',cover:null,createdAt:'2026-12-10T00:00:00.000Z',lastActivityAt:'2026-12-10T01:00:00.000Z',stats:{},saveCount:0,owner:{handle:'gardener-0001'}}]});
    if(p.endsWith('/comments')&&req.method()==='GET')return json({ok:true,comments:[{id:'cmtcap0001',body:'This stage was really beautiful tonight, thank you.',subjectId:'other0001',authorLabel:'꽃님',owner:{handle:'gardener-0002'},createdAt:'2026-12-11T00:00:00.000Z',edited:false,canEdit:false,canDelete:false,status:'visible'}]});
    if(p.endsWith('/moments'))return json({ok:true,moments:[]});
    return json({ok:true,items:[],comments:[],moments:[],stats:{}});
   });
   await page.goto(`http://127.0.0.1:${port}/probe`,{waitUntil:'domcontentloaded'});
   await page.locator('#open-btn').click();
   await page.waitForSelector('#community-panel[open]',{timeout:15000});
   await page.locator('.community-card-open, button.community-card').first().press('Enter');
   const commentP=page.locator('#community-preview p',{hasText:'beautiful tonight'}).first();
   await commentP.waitFor({timeout:20000});
   const box=page.locator('xpath=//p[contains(.,"beautiful tonight")]/following-sibling::*[contains(@class,"lt-translate")]').first();
   await box.locator('.lt-translate-picker').first().click();
   const info=await page.evaluate(()=>{
    const p=[...document.querySelectorAll('#community-preview p')].find(n=>n.textContent.includes('beautiful tonight'));
    const b=p.nextElementSibling;
    const toggle=b.querySelector('.lt-translate-toggle');
    const picker=b.querySelector('.lt-translate-picker');
    const menu=b.querySelector('.lt-translate-menu');
    const menuRect=menu.getBoundingClientRect();
    const range=document.createRange();range.selectNodeContents(picker);
    const glyph=range.getClientRects()[0];
    const tr=toggle.getBoundingClientRect();
    const custom=menu.querySelector('.lt-translate-custom-trigger');
    return {
     gap:glyph.left-tr.right,
     menu:{left:menuRect.left,right:menuRect.right,bottom:menuRect.bottom,width:menuRect.width,boxWidth:b.getBoundingClientRect().width,customBorder:getComputedStyle(custom).borderTopStyle},
     items:[...menu.querySelectorAll(':scope > .lt-translate-menu-item')].map(i=>{
      const r=i.getBoundingClientRect(),s=getComputedStyle(i),textRange=document.createRange();textRange.selectNodeContents(i);const textRect=textRange.getBoundingClientRect();
      return {lang:i.getAttribute('lang'),size:s.fontSize,lineHeight:s.lineHeight,family:s.fontFamily,left:r.left,top:r.top,width:r.width,height:r.height,textCenter:textRect.top+textRect.height/2,checked:i.getAttribute('aria-checked'),check:getComputedStyle(i,'::before').content,decoration:s.textDecorationLine};
     })
    };
   });
   assert.ok(info.gap<=8&&info.gap>=-2,`넓이 ${vp.width}: 화살표 간격 ${info.gap}px가 8px 이하이다`);
   // #2532: 모든 언어의 크기·줄 높이·왼쪽 시작선이 같고, 한 줄에 하나씩 놓인다.
   assert.equal(new Set(info.items.map(i=>i.size)).size,1,`넓이 ${vp.width}: 태국어를 포함한 목록 글자 크기가 모두 같다 ${JSON.stringify(info.items.map(i=>[i.lang,i.size]))}`);
   assert.equal(new Set(info.items.map(i=>i.lineHeight)).size,1,`넓이 ${vp.width}: 태국어를 포함한 목록 줄 높이가 모두 같다`);
   assert.equal(new Set(info.items.map(i=>i.left)).size,1,`넓이 ${vp.width}: 일곱 줄의 왼쪽 시작선이 같다`);
   assert.equal(new Set(info.items.map(i=>i.width)).size,1,`넓이 ${vp.width}: 일곱 줄이 목록 폭을 같게 채운다`);
   const textOffsets=info.items.filter(i=>i.lang).map(i=>i.textCenter-i.top-i.height/2);
   assert.ok(Math.max(...textOffsets)-Math.min(...textOffsets)<=2,`넓이 ${vp.width}: 언어별 글리프의 중앙 기준선 차이가 2px 이내다 ${JSON.stringify(info.items.filter(i=>i.lang).map(i=>[i.lang,i.textCenter-i.top-i.height/2]))}`);
   for(const [index,item] of info.items.entries()){
    assert.ok(item.height>=44,`넓이 ${vp.width}: ${item.lang||'custom'} 줄 높이 44px 이상`);
    if(index)assert.ok(item.top>=info.items[index-1].top+info.items[index-1].height,`넓이 ${vp.width}: ${index+1}번째 줄이 앞 줄 아래에 온다(세로 목록)`);
   }
   assert.ok(info.menu.left>=0&&info.menu.right<=vp.width&&info.menu.width<=info.menu.boxWidth,`넓이 ${vp.width}: 목록 테두리가 번역 줄 안과 화면 안에 있다 ${JSON.stringify(info.menu)}`);
   if(vp.width===1440)assert.ok(info.menu.width>=220&&info.menu.width<=320,`1440: 번역 목록 폭이 내용에 맞게 220~320px이다 (${info.menu.width}px)`);
   await box.locator('.lt-translate-custom-trigger').evaluate(el=>el.scrollIntoView({block:'nearest'}));
   await page.waitForTimeout(250);
   const lastRow = await box.locator('.lt-translate-custom-trigger').evaluate(el=>{const r=el.getBoundingClientRect();return {top:Math.round(r.top),bottom:Math.round(r.bottom)};});
   assert.ok(lastRow.top>=0&&lastRow.bottom<=vp.height+1,`넓이 ${vp.width}x높이 ${vp.height}: 마지막 줄(AI에게 부탁하기)이 화면 안에 있다 ${JSON.stringify(lastRow)}`);
    if(vp.height<=560)assert.ok(info.menu.bottom<=vp.height,`${vp.width}×${vp.height}: 목록 테두리가 짧은 화면 아래로 잘리지 않는다 ${JSON.stringify(info.menu)}`);
   assert.equal(info.menu.customBorder,'solid','AI에게 부탁하기 앞에 구분선이 있다');
   const selected=info.items.find(i=>i.checked==='true');
   assert.ok(selected&&selected.check.includes('✓'),'고른 언어를 밑줄 대신 ✓로 표시한다');
   assert.equal(selected.decoration,'none','고른 언어에 밑줄을 긋지 않는다');
   const jaItem=info.items.find(i=>i.lang==='ja');
   assert.ok(/Hiragino|Yu Gothic|Noto Sans JP/.test(jaItem.family),`넓이 ${vp.width}: 일본어 이름이 언어별 글꼴을 쓴다 (${jaItem.family})`);
   const thItem=info.items.find(i=>i.lang==='th');
   assert.ok(/Noto Sans Thai|Leelawadee/.test(thItem.family),`넓이 ${vp.width}: 태국어 이름이 태국어 글꼴 순서를 쓴다 (${thItem.family})`);
   const picker=box.locator('.lt-translate-picker');
   const menu=box.locator('.lt-translate-menu');
   await page.keyboard.press('ArrowDown');
   assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('data-translation-lang-code')),'en','아래 키가 다음 언어로 초점을 옮긴다');
   await page.keyboard.press('ArrowUp');
   assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('data-translation-lang-code')),'ko','위 키가 앞 언어로 초점을 옮긴다');
   await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
   await menu.waitFor({state:'hidden'});
   assert.equal(await page.evaluate(()=>localStorage.getItem('lt41.translationLang')),'ja','Enter로 고른 언어가 저장된다');
   assert.equal(await picker.evaluate(el=>el===document.activeElement),true,'고른 뒤 초점이 목록 단추로 돌아온다');
   await picker.click();await page.keyboard.press('Escape');await menu.waitFor({state:'hidden'});
   assert.equal(await picker.evaluate(el=>el===document.activeElement),true,'Esc가 목록을 닫고 초점을 돌려준다');
   // AI 부탁: 목록이 닫히고 도우미 판 열기 이벤트에 댓글 내용이 실린다(이 탐침 화면에는 판 런타임이 없어 손님 안내는 판 쪽 기존 처리가 맡는다).
   await page.evaluate(()=>{window.__assistOpen=[];window.addEventListener('lt41-assist-open',e=>window.__assistOpen.push(e.detail));});
   await picker.click();await box.locator('.lt-translate-custom-trigger').click();
   await menu.waitFor({state:'hidden'});
   const opened=await page.evaluate(()=>window.__assistOpen[0]?.initialContent);
   // #2794 이후로 판 열기 이벤트는 원문 종류(kind)와 공개 항목(shareId)도 함께 싣는다(화면 문맥용).
   // 여기서는 판이 글을 담아 여는 데 필요한 칸만 본다: 종류·id·제목·댓글 내용과 함께 실리는 kind·shareId.
   assert.equal(opened?.type,'translate','판 열기 이벤트 종류');
   assert.equal(opened?.id,'cmtcap0001','댓글 id 가 실린다');
   assert.equal(opened?.title,'번역','판 제목이 실린다');
   assert.ok(String(opened?.text||'').includes('This stage was really beautiful tonight'),'댓글 내용이 실린다');
   assert.equal(opened?.kind,'comment','원문 종류가 comment 로 실린다');
   assert.equal(opened?.shareId,'capshare00000000000001','공개 항목 id 가 실린다');
   assert.equal(await box.locator('.lt-translate-custom-row').count(),0,'직접 쓰기 입력 줄은 더 이상 없다');
   // AI 부탁은 열린 창(미리보기 다이얼로그)까지 닫으므로 댓글을 다시 누를 필요가 없다.
   await ctx.close();
  }
 }finally{
  await browser.close().catch(()=>{});
  server.close();
 }
});

// #2640 1번: 언어를 고르면 회원 저장본이 화면 언어로 읽어 덮는 일이 없어야 한다.
// 방문 화면에서는 내 작업공간 스냅샷이 owned가 아니라 기기 저장본(lt41.translationLang)이 기준이다.
// 시험은 컨트롤러가 아니라 실제 단추 줄(chooseLang 흐름)으로 고른 언어가 요청에 반영되는지를 본다.
test('#2640 언어 고르기: 방문 화면에서 고른 언어가 요청 언어로 간다',async()=>{
 setLang('ko');
 const storage=fakeStorage();
 globalThis.localStorage=storage;
 try{
  const api=fakeTranslateApi();
  const {control,body}=mounted(api);
  await tick();
  const {toggle,picker,menu}=parts(control);
  await picker.click();
  const ja=menu.children.find(n=>n.attrs?.get('data-translation-lang-code')==='ja');
  assert.ok(ja,'자주 쓰는 언어에 일본어가 있다');
  await ja.click();
  await tick();await tick();
  assert.equal(api.calls.translate.at(-1)?.lang,'ja','고른 언어가 번역 요청에 실린다');
  assert.equal(body.textContent,'[번역] cmt1','고른 언어로 번역한 글이 보인다');
  assert.equal(body.lang,'ja','번역문 요소 언어 표시도 고른 언어로 맞는다');
  assert.equal(toggle.textContent,'원문 보기');
 }finally{delete globalThis.localStorage;}
});

test('#2640 언어 고르기: 회원 저장본이 있으면 그 값을 쓰고 없으면 기기 저장본을 쓴다',async()=>{
 setLang('ko');
 const storage=fakeStorage();
 globalThis.localStorage=storage;
 try{
  const {readTranslationLangPref}=await import('../public/v41/text-translation.mjs');
  const memberWithPref={snapshot:()=>({owned:true}),prefs:()=>({translationLang:'ja'})};
  const memberWithoutPref={snapshot:()=>({owned:true}),prefs:()=>({})};
  // setTranslationMemberSource는 모듈 전역이라 기존 시험이 건드리지 않은 자리에서 잠깐 바꾼다.
  const {setTranslationMemberSource}=await import('../public/v41/text-translation.mjs');
  setTranslationMemberSource(()=>memberWithPref);
  assert.equal(readTranslationLangPref(storage),'ja','회원 저장본이 있으면 그 값을 읽는다');
  setTranslationMemberSource(()=>memberWithoutPref);
  storage.setItem('lt41.translationLang','th');
  assert.equal(readTranslationLangPref(storage),'th','회원 저장본이 없으면 기기 저장본을 읽는다');
  setTranslationMemberSource(()=>null);
 }finally{delete globalThis.localStorage;}
});

// #2640 1번 재현 모양: 방문 화면에서는 기기 저장이 막혀 lt41.* 읽기가 null로 오고,
// 계정 저장도 방문 중 apply가 실패해 방문자 저장본이 화면 언어로만 읽힌다.
// 이 시험은 방문 중에도 고른 언어가 메모리 기기 값으로 남고, 요청 언어로 가는지를 본다.
test('#2640 언어 고르기: 방문 중 저장 차단은 고른 언어를 메모리 기기 값으로 남긴다',async()=>{
 setLang('ko');
 const storage=fakeStorage();
 const visitStorage={
  getItem:(key)=>key.startsWith('lt41.')?null:storage.getItem(key),
  setItem:(key,value)=>{if(!key.startsWith('lt41.'))storage.setItem(key,value);},
  removeItem:(key)=>{if(!key.startsWith('lt41.'))storage.removeItem(key);},
 };
 globalThis.localStorage=visitStorage;
 const {setVisitMode}=await import('../public/v41/visit-mode.mjs');
 setVisitMode(true);
 try{
  const {setTranslationMemberSource,readTranslationLangPref,writeTranslationLangPref}=await import('../public/v41/text-translation.mjs');
  const visitMember={snapshot:()=>({owned:true}),prefs:()=>({}),apply:()=>{throw Error('방문 중에는 기록을 저장할 수 없어요.');}};
  setTranslationMemberSource(()=>visitMember);
  try{
   writeTranslationLangPref('ja',visitStorage);
   assert.equal(readTranslationLangPref(visitStorage),'ja','방문 중에도 고른 언어를 읽는다');
   const api=fakeTranslateApi();
   const {control}=mounted(api);
   await tick();
   const {menu}=parts(control);
   const ja=menu.children.find(n=>n.attrs?.get('data-translation-lang-code')==='ja');
   await ja.click();
   await tick();await tick();
   assert.equal(api.calls.translate.at(-1)?.lang,'ja','방문 중 고른 언어가 번역 요청에 실린다');
  }finally{setTranslationMemberSource(()=>null);}
 }finally{setVisitMode(false);delete globalThis.localStorage;}
});

test('차단한 러비 목록은 별명 없는 줄에서 깨지지 않고 이름 없는 러비로 그린다',async()=>{
 const previous=globalThis.document;
 const nodes=[];
 const make=tag=>{
  const node={tag,className:'',textContent:'',type:'',disabled:false,children:[],attrs:{},dataset:{},onclick:null};
  node.setAttribute=(name,value)=>{node.attrs[name]=value;};
  node.append=(...kids)=>{node.children.push(...kids);};
  node.replaceChildren=(...kids)=>{node.children=kids;};
  node.querySelector=()=>null;
  nodes.push(node);
  return node;
 };
 const list=make('div');
 globalThis.document={
  body:{dataset:{member:'in'}},
  documentElement:{lang:'ko'},
  createElement:make,
  querySelectorAll:()=>[]
 };
 try{
  const {mountBlockedSettings}=await import('../public/v41/shell/blocked-settings.mjs');
  const {setLang}=await import('../public/v41/i18n/index.mjs');
  setLang('ko');
  const ref='ab'.repeat(32);
  const freed=[];
  const api={
   blocks:async()=>({ok:true,status:200,items:[{handle:'quiet_bob'},{unnamed:true,ref},{broken:true}]}),
   unblockOwner:async key=>{freed.push(key);return {ok:true,status:200};}
  };
  const {reload}=mountBlockedSettings({$:(id)=>id==='settings-blocked-list'?list:null,api,notify:()=>{}});
  await reload();
  const rows=list.children.filter(node=>node.className==='settings-row');
  assert.equal(rows.length,2,'별명 줄과 이름 없는 줄만 그린다');
  assert.equal(rows[0].children[0].textContent,'@quiet_bob');
  assert.equal(rows[0].dataset.blockedHandle,'quiet_bob');
  assert.equal(rows[1].children[0].textContent,'이름 없는 러비');
  assert.equal(rows[1].dataset.blockedHandle,undefined);
  assert.equal(rows[1].attrs['aria-label'],'이름 없는 러비');
  await rows[1].children[1].children[0].onclick();
  await rows[0].children[1].children[0].onclick();
  assert.deepEqual(freed,[ref,'quiet_bob']);
  assert.equal(list.children.length,1,'둘 다 풀면 빈 안내만 남는다');
  assert.equal(list.children[0].textContent,'숨긴 기록자가 없어요.');
 }finally{
  if(previous===undefined)delete globalThis.document;
  else globalThis.document=previous;
 }
});
