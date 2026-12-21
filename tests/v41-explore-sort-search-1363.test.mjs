import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';

import {serve} from './helpers/screen-audit.mjs';
import {mkdir} from 'node:fs/promises';
const REQUIRE=process.env.LT_MOMENTS_1025_REQUIRE==='1';
let chromium,skipReason=null;
try{
 ({chromium}=await import('playwright'));
 if(!existsSync(chromium.executablePath()))skipReason='브라우저 실행 파일 없음';
}catch{skipReason='브라우저 모듈 없음';}
const card=(n,ai)=>({
 shareId:'share'+String(n).padStart(20,'0'),title:ai?'AI 기록 트리':'일반 공개 트리',
 subject:'가수',summary:'공개 기록',momentCount:3,createdAt:'2026-11-20T09:30:00.000Z',
 publicDisplayName:ai?'하늘':'비공개 일반 사용자',aiTester:ai,
 cover:{title:'첫 순간',type:'photo',url:''},stats:{hearts:3,favorites:1,hearted:false,favored:false,reactions:{heart:3},mine:[]}
});
test('#1363 정렬 직접 메뉴·검색 입력·#1361 안내 위치 — 390·1440 밤·정원', {skip:REQUIRE?false:(skipReason||undefined),timeout:180000},async()=>{
 if(skipReason)assert.fail(skipReason);
 const server=await serve({}, {port:Number(process.env.LT_TEST_PORT||process.env.LT1499_PORT||0)});const browser=await chromium.launch({headless:true});
 const base='http://127.0.0.1:'+server.address().port;
 const capture=process.env.LT1363_CAPTURE_DIR;
 if(capture)await mkdir(capture,{recursive:true});
 try {
  for(const [width,height] of [[390,844],[844,390],[1440,900]])for(const theme of ['night','garden']){
   const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height},reducedMotion:'reduce'});
   const queries=[];
   try{
    await ctx.addInitScript(t=>localStorage.setItem('lt41.theme',t),theme);
    await ctx.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"items":[]}'}));
    await ctx.route('**/api/community/shares?**',r=>{
      const url=new URL(r.request().url());queries.push({q:url.searchParams.get('q'),sort:url.searchParams.get('sort')});
      return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,items:[card(1,true),card(2,false)],totalVisible:2,groups:[{value:'가수',count:2}],groupsAll:[{value:'가수',count:2}],nextCursor:''})});
    });
    await ctx.route('**/api/community/shares/*/favorite',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,stats:{hearts:3,favorites:2,hearted:false,favored:true,reactions:{heart:3},mine:[]}})}));
    const page=await ctx.newPage();
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(base+'/v41/#explore',{waitUntil:'domcontentloaded'});
    await page.locator('.community-card').first().waitFor();
    assert.deepEqual(errors,[],width+'/'+theme+' 화면 스크립트 오류 없음');
    const initial=await page.evaluate(()=>{
     const box=sel=>{const r=document.querySelector(sel).getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};};
     return {row:box('.community-top-row'),input:box('.community-search-toggle'),sort:box('.community-sort-trigger'),card:box('.community-card'),
      // #2543 보충: 휴대폰에서는 접은 단추 하나가 탭 자리를 맡는다.
      tab:box(innerWidth<=780?'.community-mobile-tabs-button':'#community-tab-trees'),icon:!!document.querySelector('#community-search-form .community-search-icon'),
      placeholder:document.querySelector('#community-query').getAttribute('placeholder'),panel:box('#community-panel'),
      overflow:document.documentElement.scrollWidth-innerWidth,policy:!!document.querySelector('.community-policy'),
      submit:!!document.querySelector('.community-search-submit'),old:!!document.querySelector('.community-search-trigger'),
      owner:[...document.querySelectorAll('.community-card-owner')].map(e=>e.textContent),label:document.querySelector('#community-query').getAttribute('aria-label')};
    });
    assert.equal(initial.overflow,0,width+'/'+theme+' 가로 넘침 0');
    // #1893: 트리 목록은 44px, 영상 위 조작 줄은 48px를 유지한다.
    assert.equal(initial.row.h,48,width+'/'+theme+' 윗줄 높이 48');
    assert.equal(initial.tab.h,width<=780?48:44,width+'/'+theme+' 트리 단추 높이 '+(width<=780?'48(접은 단추)':'44'));
    assert.equal(initial.input.h,44,width+'/'+theme+' 찾기 칸 높이 44');
    assert.equal(initial.sort.h,44,width+'/'+theme+' 최신순 높이 44');
    assert.equal(initial.input.y,initial.sort.y,width+'/'+theme+' 검색·정렬 같은 줄');
    assert.ok(initial.input.h>=44&&initial.sort.w>=44&&initial.sort.h>=44,width+'/'+theme+' 클릭 영역 44 이상');
    assert.equal(initial.policy,false,width+'/'+theme+' 목록 아래 어려운 문장 없음');
    assert.equal(initial.submit,false,width+'/'+theme+' 찾기 제출 단추 없음');
    assert.equal(initial.old,false,width+'/'+theme+' 이전 찾기 열기 단추 없음');
    assert.equal(initial.label,'가수·노래·무대 찾기');
    // 찾기는 선 아이콘 단추로 연다.
    assert.equal(initial.icon,true,width+'/'+theme+' 찾기 선 아이콘');
    assert.equal(initial.placeholder,'찾기',width+'/'+theme+' 이모지 없는 찾기 문구');
    assert.equal(initial.input.w,44,width+'/'+theme+' 찾기 단추 폭 44px');
    assert.deepEqual(initial.owner.filter(Boolean),['AI 명예회원 하늘'],width+'/'+theme+' 명예회원만 이름');
    if(capture)await page.screenshot({path:capture+'/'+width+'-'+theme+'.png',animations:'disabled'});
    const btn=page.locator('.community-sort-trigger');
    assert.match(await btn.textContent(), /최신 ▾/);
    await btn.click();
    if(capture)await page.screenshot({path:capture+'/'+width+'-'+theme+'-sort-open.png',animations:'disabled'});
    assert.equal(await btn.getAttribute('aria-expanded'),'true');
    // #2543: 카드 보기·모바일 탭 목록도 같은 모양을 쓰므로 정렬 목록(#community-sort-menu)만 센다.
    assert.equal(await page.locator('#community-sort-menu .community-sort-option').count(),2);
    assert.ok((await page.locator('#community-sort-menu .community-sort-option').first().boundingBox()).height>=44,width+'/'+theme+' 메뉴 항목 44 이상');
    assert.equal(await page.locator('#community-sort-menu .community-sort-option.is-selected').count(),1);
    await btn.press('ArrowDown');await btn.press('Enter');
    assert.equal(await page.locator('#community-sort').inputValue(),'popular',width+'/'+theme+' 키보드로 인기순');
    assert.equal(await page.locator('#community-sort-menu .community-sort-option.is-selected').textContent(),'✓  많이 담긴');
    assert.match(await btn.textContent(), /많이 담긴 ▾/);
    assert.equal(await btn.getAttribute('aria-expanded'),'false');
    await btn.click();await btn.press('ArrowUp');await btn.press('Enter');
    assert.equal(await page.locator('#community-sort').inputValue(),'newest',width+'/'+theme+' 키보드로 최신순');
    await btn.click();await btn.press('Escape');
    assert.equal(await btn.getAttribute('aria-expanded'),'false',width+'/'+theme+' Esc 닫힘');
    await btn.click();await page.locator('.community-search-toggle').click();
    assert.equal(await btn.getAttribute('aria-expanded'),'false',width+'/'+theme+' 바깥 클릭 닫힘');
    const q=page.locator('#community-query');
    await q.fill('가');await page.waitForTimeout(430);
    assert.equal(await page.locator('#community-suggest').isVisible(),true,width+'/'+theme+' 자동 검색 뒤에도 그룹 추천 유지');
    const autoResponse=page.waitForResponse(r=>r.url().includes('/api/community/shares?')&&new URL(r.url()).searchParams.get('q')==='노래 검색');
    await q.fill('노래 검색');
    await autoResponse;
    assert.ok(queries.some(item=>item.q==='노래 검색'),width+'/'+theme+' 지연 후 자동 검색');
    const enterResponse=page.waitForResponse(r=>r.url().includes('/api/community/shares?')&&new URL(r.url()).searchParams.get('q')==='엔터 검색');
    await q.fill('엔터 검색');await q.press('Enter');
    await enterResponse;
    assert.ok(queries.some(item=>item.q==='엔터 검색'),width+'/'+theme+' 엔터 검색');
    assert.ok((await page.locator('.community-search-clear').boundingBox()).width>=44,width+'/'+theme+' 지우기 44 이상');
    await page.locator('.community-search-clear').click();
    assert.equal(await q.inputValue(),'',width+'/'+theme+' × 지우기');
    await page.locator('.community-search-close').click();
    // #1443 3단계: 트리 카드는 옛 미리보기 창 대신 방문하기로 들어간다. 즐겨찾기는 방문 화면 '댓글·반응' 창의 ⋯ 안에서
    // 시험한다(tests/v41-visit-caption-1765.test.mjs). 여기서는 카드가 방문 주소로 가고 뒤로 가기로 둘러보기에 돌아오는 것만 본다.
    await page.locator('.community-card').first().click();
    await page.waitForFunction(()=>location.hash.startsWith('#visit/'),null,{timeout:10000});
    assert.equal(await page.evaluate(()=>document.querySelector('#community-preview')?.open===true),false,width+'/'+theme+' 옛 미리보기 창 없음');
    await page.goBack();
    await page.waitForFunction(()=>/^#explore/.test(location.hash)&&document.getElementById('community-panel')?.open===true,null,{timeout:10000});
    // #2543 보충: 휴대폰에서는 접은 단추 + 목록으로 순간 보기를 고른다.
    {const mob=page.locator('.community-mobile-tabs-button');if(await mob.isVisible()){await mob.click();await page.locator('.community-mobile-tabs-menu .community-sort-option[data-tab="moments"]').click();}else await page.locator('#community-tab-moments').click();}
    assert.equal(await page.locator('.community-top-row').evaluate(e=>e.getBoundingClientRect().height),48,width+'/'+theme+' 순간 높이 48');
    assert.equal(await page.locator('#community-search-form').isVisible(),false);
    assert.equal(await page.locator('.community-sort-label').evaluate(e=>getComputedStyle(e).visibility),'hidden');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,width+'/'+theme+' 순간 넘침 0');
    console.log('검증',width,theme,JSON.stringify({cardY:initial.card.y,queries:queries.length}));
   }finally{await ctx.close();}
  }
 }finally{await browser.close();await new Promise(ok=>server.close(ok));}
});

test('#1779 짧은 가로 화면에서 둘러보기 첫 카드 줄이 처음부터 보인다', {skip:REQUIRE?false:(skipReason||undefined),timeout:180000},async()=>{
 if(skipReason)assert.fail(skipReason);
 const server=await serve({}, {port:0});const browser=await chromium.launch({headless:true});
 const base='http://127.0.0.1:'+server.address().port;
 try{
  for(const [width,height] of [[844,390],[740,360]])for(const theme of ['night','garden']){
   const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height},reducedMotion:'reduce'});
   try{
    await ctx.addInitScript(t=>localStorage.setItem('lt41.theme',t),theme);
    await ctx.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"items":[]}'}));
    await ctx.route('**/api/community/shares?**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,items:[card(1,true),card(2,false)],totalVisible:2,groups:[],groupsAll:[],nextCursor:''})}));
    const page=await ctx.newPage();
    await page.goto(base+'/v41/#explore',{waitUntil:'domcontentloaded'});
    await page.locator('.community-card').first().waitFor();
    const m=await page.evaluate(()=>{
     const r=document.querySelector('.community-card').getBoundingClientRect();
     const panel=document.querySelector('#community-panel').getBoundingClientRect();
     const heading=document.querySelector('#community-tree-panel .panel-heading'),note=document.querySelector('#community-tree-panel .panel-note');
     return {cardY:Math.round(r.y),panelTop:Math.round(panel.top),vh:innerHeight,
      heading:heading?getComputedStyle(heading).display:'',note:note?getComputedStyle(note).display:''};
    });
    // 카드 위쪽 40px 이상이 화면 안에 있어야 한 줄이 보인다(고치기 전 844x390은 y=389).
    assert.ok(m.cardY<=m.vh-40,width+'/'+theme+' 첫 카드 줄이 처음부터 보임 '+JSON.stringify(m));
    assert.ok(m.cardY>=m.panelTop,width+'/'+theme+' 카드가 패널 안');
    assert.equal(m.heading,'none',width+'/'+theme+' 짧은 화면에서 큰 제목 접힘');
    assert.equal(m.note,'none',width+'/'+theme+' 짧은 화면에서 설명 접힘');
   }finally{await ctx.close();}
  }
 }finally{await browser.close();await new Promise(ok=>server.close(ok));}
});

// #1576: 새 화면 계측은 기존 미리보기 CI 화면 시험 레인에서 함께 실행한다.
import './helpers/explore-design-1576.mjs';

// #1583: 기존 둘러보기 CI 화면 레인에서 회귀 검사를 함께 수행한다.
import './helpers/explore-followup-1583.mjs';

// #1846 2단계: 댓글 답글 — 같은 화면 시험 레인에서 트리·판 순간·쇼츠 세 곳을 확인한다.
import './helpers/replies-1846.mjs';
import './helpers/replies-1846-guest.mjs';

test('#1843 owner 주소 필터·전체 보기·0개 안내 — 390·1440 밤·정원',{skip:REQUIRE?false:(skipReason||undefined),timeout:210000},async()=>{
 if(skipReason)assert.fail(skipReason);
 const server=await serve({}, {port:Number(process.env.LT_TEST_PORT||0)});
 const browser=await chromium.launch({headless:true});
 const base='http://127.0.0.1:'+server.address().port;
 const capture=process.env.LT1843_CAPTURE_DIR;
 if(capture)await mkdir(capture,{recursive:true});
 const makeCard=(number,title,handle)=>({
  shareId:'share'+String(number).padStart(20,'0'),title,subject:'가수',summary:'공개 기록',
  momentCount:3,createdAt:'2026-11-20T09:30:00.000Z',owner:{handle},
  cover:{title:'첫 순간',type:'photo',url:''},stats:{hearts:0,favorites:0,hearted:false,favored:false,reactions:{heart:0},mine:[]}
 });
 const own=[makeCard(1,'공개 A','fan_123'),makeCard(2,'공개 B','fan_123')],other=makeCard(3,'다른 주인','other_456');
 try{
  for(const [width,height] of [[390,844],[1440,900]])for(const theme of ['night','garden']){
   const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height},reducedMotion:'reduce'});
   try{
    await ctx.addInitScript(()=>localStorage.setItem('lt41.myArtists',JSON.stringify(['GroupA'])));
    await ctx.addInitScript(value=>localStorage.setItem('lt41.theme',value),theme);
    await ctx.route('**/api/**',route=>route.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"items":[]}'}));
    const seen=[];
    await ctx.route('**/api/community/shares?**',route=>{
     const q=new URL(route.request().url()).searchParams;
     const owner=q.get('owner')||'',artist=q.get('artist')||'',search=q.get('q')||'';
     seen.push({owner,artist,search});
     const owned=owner==='fan_123'?own:owner?[]:[...own,other];
     let filtered=owned.filter(card=>(!search||card.title.includes(search))&&(!artist||artist==='GroupA'&&card.title==='공개 A'||artist==='GroupB'&&card.title==='공개 B'));
     const response={ok:true,items:filtered,totalVisible:filtered.length,nextCursor:null,
      groups:owner==='fan_123'?[{value:'GroupA',count:1},{value:'GroupB',count:1}]:[],
      groupsAll:owner==='fan_123'?[{value:'GroupA',count:1},{value:'GroupB',count:1}]:[]};
     if(owner)response.owner={handle:owner,treeCount:owned.length,exploreUrl:'#explore?owner='+encodeURIComponent(owner)};
     return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(response)});
    });
    const page=await ctx.newPage();
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.goto(base+'/v41/#explore?owner=fan_123',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.querySelector('.community-owner-label')?.textContent?.includes('2개')&&document.querySelectorAll('.community-card').length===2);
    assert.deepEqual(errors,[],width+'/'+theme+' JS 오류');
    assert.equal(await page.locator('.community-owner-label').textContent(),'@fan_123의 공개 트리 · 2개');
    assert.equal(await page.locator('.community-card').count(),2);
    const measurements=await page.evaluate(()=>{
     const box=s=>{const r=document.querySelector(s).getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom};};
     return {bar:box('.community-owner-filter'),title:box('.community-owner-label'),button:box('.community-owner-all'),result:box('.community-results'),viewport:innerWidth,overflow:document.documentElement.scrollWidth-innerWidth};
    });
    assert.equal(measurements.overflow,0,width+'/'+theme+' 가로 넘침 0');
    assert.ok(measurements.button.h>=44&&measurements.button.w>=44,width+'/'+theme+' 전체 보기 누름 44px 이상');
    assert.ok(measurements.button.x>=0&&measurements.button.right<=width&&measurements.bar.x>=0&&measurements.bar.right<=width,width+'/'+theme+' 화면 안');
    const a=measurements.title,b=measurements.button;
    assert.equal(a.x<b.right&&a.right>b.x&&a.y<b.bottom&&a.bottom>b.y,false,width+'/'+theme+' 주인 이름·단추 겹침 0');
    assert.ok(measurements.bar.bottom<=measurements.result.y,width+'/'+theme+' 결과 목록과 겹침 0');
    if(capture)await page.screenshot({path:capture+'/'+width+'-'+theme+'-owner.jpg',quality:70,animations:'disabled'});
    if(width===390&&theme==='night'){
     await page.locator('.community-favorites-toggle').click();
     await page.locator('#community-favorites').getByRole('button',{name:'GroupA',exact:true}).click();
     await page.waitForFunction(()=>document.querySelectorAll('.community-card').length===1);
     await page.locator('.community-search-toggle').click();
     await page.locator('#community-query').fill('공개');
     await page.waitForResponse(response=>response.url().includes('/api/community/shares?')&&new URL(response.url()).searchParams.get('q')==='공개');
     assert.ok(seen.some(q=>q.owner==='fan_123'&&q.artist==='GroupA'&&q.search==='공개'),'owner + 검색 + 가수 조합');
     await page.locator('.community-search-close').click();
     await page.locator('.community-favorites-toggle').click();
     await page.locator('#community-favorites').getByRole('button',{name:'GroupA',exact:true}).click();
     await page.waitForFunction(()=>document.querySelectorAll('.community-card').length===2);
    }
    await page.locator('.community-owner-all').click();
    await page.waitForFunction(()=>location.hash==='#explore'&&document.querySelectorAll('.community-card').length===3);
    assert.equal(await page.locator('.community-owner-filter').isVisible(),false,'전체 보기 해제');
    assert.ok(seen.some(q=>!q.owner),'전체 보기 요청에 owner 없음');
    await page.goto(base+'/v41/#explore?owner=missing_777',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.querySelector('.community-owner-label')?.textContent?.includes('0개')&&document.querySelector('.community-empty')?.textContent?.includes('볼 수 있는 트리가 없어요.'));
    assert.equal(await page.locator('.community-card').count(),0,'없는 공개 아이디 결과 0');
    assert.equal(await page.locator('.community-owner-label').textContent(),'@missing_777의 공개 트리 · 0개');
    assert.equal(await page.locator('.community-owner-all').isVisible(),true);
    if(capture)await page.screenshot({path:capture+'/'+width+'-'+theme+'-empty.jpg',quality:70,animations:'disabled'});
   }finally{await ctx.close();}
  }
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});

// #2130: 둘러보기 카드 — 내 공개 트리 표시·같은 이름 공개 아이디·'✦ AI'의 뜻 한 줄.
// 진짜 서버 처리기(가짜 세계)로 로그인한 주인과 같은 이름 트리 둘을 함께 본다.
 // #2130: 밤·정원 대비 판정 — 노드 쪽에서 계산한다.
 const contrast=(fg,bg)=>{const chan=v=>v.match(/\d+(\.\d+)?/g).slice(0,3).map(Number).map(x=>{x/=255;return x<=0.03928?x/12.92:Math.pow((x+0.055)/1.055,2.4);});const a=0.2126*chan(fg)[0]+0.7152*chan(fg)[1]+0.0722*chan(fg)[2],b=0.2126*chan(bg)[0]+0.7152*chan(bg)[1]+0.0722*chan(bg)[2];return (Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);};
 test('#2130 둘러보기 카드: 내 트리 표시·같은 이름 공개 아이디·AI 뜻 — 390·1440 밤·정원',{skip:REQUIRE?false:(skipReason||undefined),timeout:240000},async()=>{
 if(skipReason)assert.fail(skipReason);
 const {startVisitWorld}=await import('./helpers/visit-world-1929.mjs');
 const world=await startVisitWorld({
  aiAccounts:['owner'],
  extraPublicTrees:[
   {account:'third',title:'밤의 무대 기록'},
   {account:'visitor',title:'밤의 무대 기록'}
  ]
 });
 const browser=await chromium.launch({headless:true});
 try{
  for(const [width,height] of [[390,844],[1440,900]])for(const theme of ['night','garden']){
   const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height},reducedMotion:'reduce'});
   try{
    await ctx.addCookies([world.cookie('owner')]);
    await ctx.addInitScript(value=>localStorage.setItem('lt41.theme',value),theme);
    const page=await ctx.newPage();
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    // #1918 5번 길과 같이: 둘러보기를 바로 열면 회원 기록을 받지 않는다 — 먼저 내 화면 길(#my/home)로 들어가
    // 회원 기록을 확인한 뒤 둘러보기로 옮겨 간다.
    await page.goto(world.origin+'/v41/#my/home',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.body.dataset.member==='in',null,{timeout:25000});
    await page.evaluate(()=>{location.hash='#explore';});
    await page.waitForFunction(()=>document.querySelectorAll('#community-list .community-card').length>=3,null,{timeout:25000});
    assert.deepEqual(errors,[],width+'/'+theme+' JS 오류 없음');
    const state=await page.evaluate(()=>{
     const cards=[...document.querySelectorAll('#community-list .community-card')];
     const own=cards.find(card=>card.querySelector('.community-cover-badge.community-own'));
     const sizeOf=card=>{const node=card.querySelector('.community-cover-badge.community-own');return node?parseFloat(getComputedStyle(node).fontSize):0;};
     const handleInfo=cards.filter(card=>card.querySelector('.community-card-handle')).map(card=>card.querySelector('.community-card-handle').textContent);
     const handleStyle=cards.map(card=>card.querySelector('.community-card-handle')).filter(Boolean).map(node=>({color:getComputedStyle(node).color,bg:getComputedStyle(node.closest('.community-card')).backgroundColor,size:parseFloat(getComputedStyle(node).fontSize)}));
     return {
      cards:cards.length,
      ownCount:cards.filter(card=>card.querySelector('.community-cover-badge.community-own')).length,
      ownBadges:own?[...own.querySelectorAll('.community-cover-badge')].map(node=>node.textContent.trim()):[],
      ownAria:own?own.getAttribute('aria-label'):'',
      ownSize:own?sizeOf(own):0,
      handles:handleInfo,
      handleStyle,
      aiHints:cards.filter(card=>card.querySelector('.community-card-ai-hint')).length,
      overflow:document.documentElement.scrollWidth-innerWidth
     };
    });
    assert.equal(state.cards,3,width+'/'+theme+' 공개 트리 카드 3장(같은 이름 셋)');
    assert.equal(state.ownCount,1,width+'/'+theme+" '내 트리' 표시는 내 카드 한 장에만");
    assert.equal(state.ownBadges[0],'내 트리',width+'/'+theme+" '내 트리' 표시가 배지 줄 맨 앞");
    assert.ok(state.ownBadges.some(text=>text.includes('✦ AI')),width+'/'+theme+' AI 표시는 숨기지 않는다');
    assert.ok(state.ownAria.includes('내 트리'),width+'/'+theme+' 읽어 주는 이름에도 내 트리');
    assert.ok(state.ownSize>=(width>=1000?14:12)-0.1,width+'/'+theme+" '내 트리' 글자 크기 "+state.ownSize);
    // #2107: 카드 차례는 운영 SQL을 따른다 — server/db/community-postgres.js:64의 baseOrder
    // (최근 댓글 created_at, 없으면 s.created_at) DESC, s.created_at DESC, s.share_id DESC.
    // 시험 자료의 공유 아이디는 도우미가 만드는 값(shareextra2…·shareextra4…)이라 내림차순이면 visitor가 앞선다.
    // 그래서 차례를 고정하지 않고, 같은 이름 두 트리에 공개 아이디가 하나씩 붙는지를 본다.
    // #2669 보충: #2633 뒤 올린 사람 줄은 모든 카드에 있고 내 카드는 '나'라 함께 센다.
    assert.deepEqual([...state.handles].sort(),['@third_moon','@visitor_pearl','나'],width+'/'+theme+' 같은 이름 카드에 공개 아이디, 내 카드는 나');
    assert.equal(state.aiHints,1,width+'/'+theme+' AI 카드에 뜻 줄이 있다');
    assert.equal(state.overflow,0,width+'/'+theme+' 가로 넘침 0');
    // #2504: 같은 이름 카드의 @아이디는 사람 페이지(#u/아이디)로 가는 별도 링크다. 카드 전체 단추(덮개)와 겹쳐도 링크가 위에서 눌리고,
    // 단추 안에 링크·단추를 넣지 않으며(중첩 0), 누름 영역은 44px 이상이다. 같은 이름이 아닌 카드는 지금처럼 단추 하나다.
    const handleLinks=await page.evaluate(()=>[...document.querySelectorAll('#community-list .community-card-handle-link')].map(link=>{
     const box=link.getBoundingClientRect(),card=link.closest('.community-card');
     return {text:link.textContent,href:link.getAttribute('href'),tag:link.tagName,width:Math.round(box.width),height:Math.round(box.height),insideButton:!!link.closest('button'),cardTag:card.tagName,
      openers:card.querySelectorAll(':scope > button.community-card-open').length,nested:card.querySelectorAll('button button,button a,a a').length,
      onTop:document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)===link};
    }));
    assert.deepEqual(handleLinks.map(item=>[item.text,item.href]).sort(),[['@third_moon','#u/third_moon'],['@visitor_pearl','#u/visitor_pearl']],width+'/'+theme+' @아이디 링크는 #u/아이디');
    for(const link of handleLinks){
     assert.equal(link.tag,'A',width+'/'+theme+' 링크는 a');
     assert.ok(link.width>=44&&link.height>=44,width+'/'+theme+' @아이디 누름 영역 44px 이상 '+link.width+'x'+link.height);
     assert.deepEqual([link.insideButton,link.cardTag,link.openers,link.nested,link.onTop],[false,'DIV',1,0,true],width+'/'+theme+' 단추 안에 링크를 넣지 않고 덮개 단추 하나, 링크가 위');
    }
    assert.equal(await page.locator('#community-list button.community-card').count(),1,width+'/'+theme+' 내 트리만 단추 하나, 나머지는 분할');
    if(state.handleStyle.length){
     const style=state.handleStyle[0];
     assert.ok(style.size>=(width>=1000?14:12)-0.1,width+'/'+theme+' 공개 아이디 글자 크기 '+style.size);
     assert.ok(contrast(style.color,style.bg)>=4.5,width+'/'+theme+' 공개 아이디 대비 4.5:1 이상');
    }
    // '✦ AI'의 뜻 — 초점을 주면 보이고, 밤·정원 대비 4.5:1 이상, 12px 밑으로 내려가지 않는다.
    const myCard=page.locator('#community-list .community-card').filter({has:page.locator('.community-cover-badge.community-own')});
    const hint=myCard.locator('.community-card-ai-hint');
    assert.equal(await hint.isVisible(),false,width+'/'+theme+' 뜻은 처음에 숨겨 있다');
    await myCard.focus();
    await page.waitForTimeout(50);
    assert.equal(await hint.isVisible(),true,width+'/'+theme+' 초점을 주면 뜻이 보인다');
    const hintStyle=await hint.evaluate(node=>({color:getComputedStyle(node).color,bg:getComputedStyle(node.closest('.community-card')).backgroundColor,size:parseFloat(getComputedStyle(node).fontSize),box:node.getBoundingClientRect()}));
    assert.ok(hintStyle.size>=(width>=1000?14:12)-0.1,width+'/'+theme+' 뜻 글자 크기 '+hintStyle.size);
    assert.ok(contrast(hintStyle.color,hintStyle.bg)>=4.5,width+'/'+theme+' 뜻 대비 4.5:1 이상');
    assert.ok(hintStyle.box.x>=0&&hintStyle.box.right<=width+1,width+'/'+theme+' 뜻 줄이 화면 안에 있다');
    await page.evaluate(()=>document.activeElement?.blur());
    await page.waitForTimeout(50);
    assert.equal(await hint.isVisible(),false,width+'/'+theme+' 초점이 나가면 뜻을 거둔다');
    if(width===390&&theme==='night'){
     // #2504: 카드의 나머지(덮개 단추)를 누르면 지금처럼 그 트리 방문으로 간다.
     await page.locator('#community-list .community-card-split .community-card-open').first().click();
     await page.waitForFunction(()=>location.hash.startsWith('#visit/'),null,{timeout:15000});
    }
    if(width===1440&&theme==='night'){
     // #2504: @아이디를 누르면 그 사람의 사람 페이지가 열린다(카드는 열리지 않는다).
     await page.locator('#community-list .community-card-handle-link').first().click();
     await page.waitForFunction(()=>/^#u\/(third_moon|visitor_pearl)$/.test(location.hash),null,{timeout:15000});
     await page.locator('#person-page #person-title').waitFor({timeout:20000});
     assert.equal(await page.evaluate(()=>document.querySelector('#person-page').open),true,'사람 페이지가 열렸다');
    }
   }finally{await ctx.close();}
  }
 }finally{await browser.close();await world.close();}
});

// #2235 둘러보기 트리 카드 정보 영역: 밤에는 어두운 면(글자 4.5:1 이상), 정원은 크림 면을 유지한다.
const lum=c=>{const v=c.match(/\d+(\.\d+)?/g).slice(0,3).map(Number).map(x=>{x/=255;return x<=0.03928?x/12.92:Math.pow((x+0.055)/1.055,2.4);});return 0.2126*v[0]+0.7152*v[1]+0.0722*v[2];};
test('#2235 밤 트리 카드 정보 영역은 어두운 면, 정원은 크림 면 — 390·1440', {skip:REQUIRE?false:(skipReason||undefined),timeout:180000},async()=>{
 if(skipReason)assert.fail(skipReason);
 const server=await serve({}, {port:Number(process.env.LT_TEST_PORT||process.env.LT1499_PORT||0)});const browser=await chromium.launch({headless:true});
 const base='http://127.0.0.1:'+server.address().port;
 try {
  for(const width of [390,1440])for(const theme of ['night','garden']){
   const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height:900},reducedMotion:'reduce'});
   try{
    await ctx.addInitScript(t=>localStorage.setItem('lt41.theme',t),theme);
    await ctx.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"items":[]}'}));
    await ctx.route('**/api/community/shares?**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,items:[card(1,true),card(2,false)],totalVisible:2,groups:[{value:'가수',count:2}],groupsAll:[{value:'가수',count:2}],nextCursor:''})}));
    const page=await ctx.newPage();
    await page.goto(base+'/v41/#explore',{waitUntil:'domcontentloaded'});
    await page.locator('.community-card').first().waitFor();
    const st=await page.evaluate(()=>{
     const bgOf=node=>{let n=node;while(n){const c=getComputedStyle(n).backgroundColor;if(c&&c!=='rgba(0, 0, 0, 0)'&&c!=='transparent')return c;n=n.parentElement;}return 'rgb(255, 255, 255)';};
     const card=document.querySelector('.community-card');
     const rows=[...card.querySelectorAll('.community-card-title,.community-card-owner,.community-card-moment,.community-card-meta')].map(n=>({cls:n.className,color:getComputedStyle(n).color,bg:bgOf(n)}));
     const saves=document.querySelector('[data-count-kind="save"]');
     return {card:getComputedStyle(card).backgroundColor,rows,saves:saves?{color:getComputedStyle(saves).color,bg:bgOf(saves)}:null};
    });
    const tag=width+'/'+theme;
    assert.ok(st.rows.length>=4,tag+' 카드 정보 글자 확인');
    for(const r of st.rows)assert.ok(contrast(r.color,r.bg)>=4.5,tag+' '+r.cls+' 대비 4.5:1 이상 '+r.color+' on '+r.bg);
    assert.ok(st.saves&&contrast(st.saves.color,st.saves.bg)>=4.5,tag+' 담긴 횟수 대비 4.5:1 이상');
    if(theme==='night'){
     assert.ok(lum(st.card)<0.02,tag+' 밤 카드 배경이 어둡다 '+st.card);
     assert.ok(lum(st.rows[0].bg)<0.02,tag+' 밤 카드 정보 영역이 어둡다 '+st.rows[0].bg);
    }else{
     assert.ok(lum(st.card)>0.9,tag+' 정원 카드 배경은 크림 면 '+st.card);
    }
   }finally{await ctx.close();}
  }
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});
