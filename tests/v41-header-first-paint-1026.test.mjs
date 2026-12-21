// #1026: 인증 확인 전 머리줄의 일시 노출 방지. 전체 40조건 E2E: LT_HEADER_FLASH_FULL=1 node --test 이 파일
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createTree} from '../public/v41/domain.mjs';
import {settleHeaderAuth,HEADER_AUTH_HINT_KEY} from '../public/v41/shell/header-initial.mjs';
import {serve} from './helpers/screen-audit.mjs';
const html=readFileSync(new URL('../public/v41/index.html',import.meta.url),'utf8');
test('#1026 첫 머리줄의 권한별 요소는 외부 스타일시트보다 먼저 가린다',()=>{
 assert.ok(html.includes("root.dataset.ltAuthPhase='pending'"));
 assert.match(html,/#record-menu/);
 assert.match(html,/#account-entry/);
 assert.match(html,/<style>[^]*?#mobile-more[^]*?<\/style>/);
 assert.ok(html.indexOf('<style>')<html.indexOf('href="shell.css"'));
});
test('#1026 마지막 인증 힌트를 한 번만 반영하며 이전 값이 틀려도 정정한다',()=>{
 const saved=new Map([[HEADER_AUTH_HINT_KEY,'out']]);
 const root={dataset:{ltAuthPhase:'pending',ltAuthHint:'out'}},storage={setItem:(k,v)=>saved.set(k,v)};
 assert.equal(settleHeaderAuth(true,{root,storage}),true);
 assert.equal(root.dataset.ltAuthPhase,'ready');
 assert.equal(root.dataset.ltAuthHint,'in');
 assert.equal(saved.get(HEADER_AUTH_HINT_KEY),'in');
 assert.equal(settleHeaderAuth(false,{root,storage}),false);
 assert.equal(root.dataset.ltAuthHint,'out');
});
// #1443: 첫 그림의 로그인 짐작. 로그인하면 내려오는 표식 쿠키(__Host-lovetree-shared=1)와 ?account=1 은 셸이 회원 기록을 읽을지 정하는 근거다 —
// 첫 그림 스크립트도 이것을 기기에 남은 흔적보다 먼저 믿는다(흔적만 보면 처음 로그인한 뒤·손님으로 둘러본 뒤 로그인한 때 손님 배치로 그렸다가 134px 밀린다).
// 표식도 흔적도 없으면 흔적을 달지 않고, 첫 스타일이 '로그인'을 처음부터 보인다.
test('#1443 첫 그림의 로그인 짐작: 로그인 표식을 흔적보다 먼저 믿고, 표식도 흔적도 없으면 손님으로 본다',()=>{
 const start=html.indexOf('<script>/* #1026: 인증 전에는'),end=html.indexOf('</script>',start);
 assert.ok(start>0&&end>start,'첫 그림 머리줄 스크립트가 있다.');
 const script=html.slice(start+'<script>'.length,end);
 const run=({hash='#home',search='',cookie='',stored=null,storageBlocked=false}={})=>{
  const root={dataset:{}};
  runInNewContext(script,{location:{hash,search},document:{documentElement:root,cookie},localStorage:{getItem:()=>{if(storageBlocked)throw new Error('blocked');return stored}},URLSearchParams});
  return {...root.dataset};
 };
 const MARK='a=2; __Host-lovetree-shared=1; b=3',IN={ltAuthPhase:'pending',ltAuthHint:'in'},OUT={ltAuthPhase:'pending',ltAuthHint:'out'},NONE={ltAuthPhase:'pending'};
 assert.deepEqual(run({cookie:MARK}),IN,'표식만 있고 흔적이 없으면 회원 배치');
 assert.deepEqual(run({cookie:MARK,stored:'out'}),IN,'손님으로 둘러본 흔적(out)이 남아 있어도 표식이 먼저');
 assert.deepEqual(run({search:'?account=1',stored:'out'}),IN,'account=1 도 표식이다');
 assert.deepEqual(run({cookie:MARK,storageBlocked:true}),IN,'기기 저장을 못 읽어도 표식은 쓴다');
 assert.deepEqual(run({stored:'in'}),IN,'표식이 없으면 흔적 그대로(in)');
 assert.deepEqual(run({stored:'out'}),OUT,'표식이 없으면 흔적 그대로(out)');
 assert.deepEqual(run(),NONE,'표식도 흔적도 없으면 흔적을 달지 않는다');
 assert.deepEqual(run({storageBlocked:true}),NONE,'기기 저장을 못 읽고 표식도 없으면 흔적 없음');
 for(const cookie of ['fake__Host-lovetree-shared=1','__Host-lovetree-shared=10','__Host-lovetree-shared=0'])assert.deepEqual(run({cookie}),NONE,'표식이 아닌 쿠키: '+cookie);
 // 내 화면 주소는 지도 별칭(#my/map)·#my/graph 까지 '확인 중'을 건다. 다른 주소는 걸지 않는다.
 for(const hash of ['#my/shelf','#my/tree','#my/board','#my/book','#my/network','#my/map','#my/graph','#my/home','#my/','#my/map?tree=t1','#home','','#explore'])assert.equal(run({hash,cookie:MARK}).ltAuthPhase,'pending','확인 중을 거는 주소 '+hash);
 for(const hash of ['#settings/handle','#journey/01','#my/mapx','#u/someone'])assert.deepEqual(run({hash,cookie:MARK}),{},'확인 중을 걸지 않는 주소 '+hash);
 for(const hash of ['#u/someone/shelf','#u/someone/book?moment=m1'])assert.equal(run({hash}).ltVisitHead,'1','응답 전부터 방문 머리줄 '+hash);
 // 표식도 흔적도 없을 때 '로그인'을 보이는 첫 스타일은 확인 중 가림(#1320) 뒤에 온다 — 같은 무게라 뒤에 온 쪽이 이긴다.
 const style=html.slice(html.indexOf('<style>'),html.indexOf('</style>'));
 const hide=style.indexOf('html[lang][data-lt-auth-checking="1"][data-lt-auth-phase] .app-header #account-entry{visibility:hidden}');
 const show=style.indexOf('html[lang][data-lt-auth-phase=pending]:not([data-lt-auth-hint]) .app-header #account-entry{visibility:visible}');
 assert.ok(hide>0&&show>hide,'표식·흔적 없는 손님의 로그인 단추 규칙이 확인 중 가림 뒤에 있다');
 const shellCss=readFileSync(new URL('../public/v41/shell.css',import.meta.url),'utf8');
 assert.ok(shellCss.includes('html[data-lt-auth-phase=pending]:not([data-lt-auth-hint]) .app-header #account-entry{visibility:visible;pointer-events:auto}'),'셸 스타일도 같은 손님에게 로그인 단추를 누를 수 있게 둔다');
});
test('#2501 머리줄 ✦ 단추: 넓은 화면의 확인 중·확정 격자에 단추 칸을 맨 앞에 예약한다',()=>{
 const css=readFileSync(new URL('../public/v41/assist.css',import.meta.url),'utf8');
 // 단추 폭·안쪽 여백은 v41-i18n-overflow-2562의 실제 브라우저 실측으로 본다(언어별 글자 길이가 다르다).
 for(const phase of ['pending','ready'])assert.ok(css.includes(`[data-lt-auth-phase=${phase}][data-lt-auth-hint=in]:not([data-lt-visit-head]) .app-header .header-actions:has(>#assist-toggle)>#assist-toggle`),phase+' 상태에서도 단추 칸 배치');
 assert.match(css,/#theme-toggle\{grid-column:2/,'테마는 둘째 칸');
 assert.match(css,/#write-menu\{grid-column:3/,'순간 추가는 셋째 칸');
 assert.match(css,/\.account-slot\{grid-column:4/,'계정은 넷째 칸');
 const header=readFileSync(new URL('../public/v41/shell/header.mjs',import.meta.url),'utf8');
 assert.match(css,/html\[data-lt-auth-phase=pending\]\[data-lt-auth-hint=in\]:not\(\[data-lt-visit-head\]\) \.header-actions>#assist-toggle:not\(\[hidden\]\)/,'확인 중에만 로그인 표식으로 ✦를 예약한다');
 assert.match(header,/assistToggle\.hidden=visitHead;/,'확인 중 갱신도 공통 머리줄의 예약 단추를 숨기지 않는다');
 assert.match(header,/assistToggle\.toggleAttribute\('data-lt-shown',on\);/,'확정 뒤 넓은 화면 표시는 서버 기록 확인 결과를 따른다');
 // #2593: 첫 칸(auto)이 단추 폭으로 정해지므로 넓은 화면 단추 폭을 고정한다(글꼴 교체로 첫 칸이 흔들리면 옆 메뉴·오른쪽 묶음도 밀린다).
 // #3056: 다만 말마다 글자 폭이 달라(ja '✦アシスタント'가 96px보다 넓다) 고정 폭에서는 글자가 잘렸다 — 최소 폭(96·영어 118)을 지키고 내용만큼 넓히게 한다(한국어·영어는 최소 폭이 그대로라 자리 변화 없음).
 assert.match(css,/\.header-actions>#assist-toggle\{width:auto;min-width:96px\}/,'넓은 화면 단추 최소 폭(한국어)');
 assert.match(css,/html\[lang=en\] \.header-actions>#assist-toggle\{min-width:118px\}/,'영어 단추 최소 폭(Assistant)');
 assert.match(css,/@media\(min-width:1021px\)\{[^]*?\.header-actions>#assist-toggle\{width:auto;min-width:96px\}/,'최소 폭은 글자가 보이는 넓은 화면에서만');
});
test('#2593 휴대폰 머리줄: 확정 뒤 계정 칸 예약 폭과 방문 테마 단추를 첫 그림부터 맞춘다',()=>{
 const shellCss=readFileSync(new URL('../public/v41/shell.css',import.meta.url),'utf8');
 assert.match(shellCss,/html\[data-lt-auth-phase=ready\]\[data-lt-auth-hint=in\] \.app-header \.header-actions>\.account-slot:has\(>#account-avatar:not\(\[hidden\]\)\)\{flex-basis:44px;width:44px\}/,'확인 뒤 방문 머리줄도 확인 중과 같은 44px 계정 칸');
 assert.match(shellCss,/html\[data-lt-visit-head\] \.app-header #theme-toggle\{display:none\}/,'방문 표식으로 테마 단추를 처음부터 접는다');
});
test('#1395 첫 화면 주소 판정이 셸의 화면 선택과 같다',async()=>{
 const sandbox={};runInNewContext(readFileSync(new URL('../public/v41/home-route.js',import.meta.url),'utf8'),sandbox);
 const shared=sandbox.LT41_HOME_HASH;
 assert.ok(shared,'첫 그리기 전 판정 스크립트가 있다.');
 const {parseSelectionRoute}=await import('../public/v41/selection-location.mjs');
 const {screens,screenForView}=await import('../public/v41/shell/navigation.mjs');
 assert.deepEqual([...shared.VIEWS],screens.map(s=>s[0]),'화면 목록이 셸과 같다.');
 const hashes=['','#','#home','#home?x=1','#my/home','#my/','#my/book','#share/id/home','#share/id/book','#share/id','#share/id/','#explore','#explore/moments','#map','#graph','#my/graph','#foo','#home-ish'];
 for(const hash of hashes){
  const expected=screenForView(parseSelectionRoute(hash).view)[1]==='src064-orbit.html';
  assert.equal(shared.isHomeHash(hash),expected,'주소 '+hash+'의 첫 화면 판정');
 }
});
const FULL=process.env.LT_HEADER_FLASH_FULL==='1';
test('#1026 5화면×로그인여부×1440·390×보통·느림 + #1395 첫 화면 주소 5종×로그인여부×1440·390: 첫 그림 이후 사라지는 단추 0, CLS <= 0.01',{skip:!FULL,timeout:900000},async()=>{
 const {chromium}=await import('playwright');
 const server=await serve(),base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true});
 const tree=createTree({subject:'일상',title:'첫 순간',date:'2026-11-20',emotion:'기쁨',note:'시험 데이터',url:''},'2026-11-20T00:00:00.000Z');
 const workspace={revision:1,state:{version:1,trees:[tree],prefs:{}},subject:'qa-header-fake',writeSubjectBound:true,savedAt:'2026-11-23T00:00:00.000Z'};
 const screens={home:'#home',shelf:'#my/shelf',book:'#my/book',board:'#my/board',network:'#my/network'};
 // #1395: 첫 화면으로 끝나는 주소로 바로 들어와도 링크 줄이 움직이지 않는다. 기준·대기는 그대로다.
 const homeTails=[['my-home','#my/home'],['share-home','#share/fake/home'],['explore','#explore'],['explore-moments','#explore/moments'],['my-empty','#my/']];
 const cases=[...Object.entries(screens).map(([screen,hash])=>({screen,hash,speeds:['normal','slow'],homeTail:false})),...homeTails.map(([screen,hash])=>({screen,hash,speeds:['normal'],homeTail:true}))];
 const observed=[];
 try{
 for(const {screen,hash,speeds,homeTail} of cases)for(const speed of speeds)for(const width of [1440,390])for(const auth of ['out','in']){
  const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height:width===390?844:900},reducedMotion:'reduce'});
  try{
   await ctx.addInitScript(()=>{
    window.__firstHeaderFrames=[];window.__firstHeaderShifts=[];
    const names=['#record-menu','#tree-views','#write-menu','#account-entry','#account-avatar','#mobile-more','#assist-toggle'];
    const snap=()=>{const node=document.querySelector('.app-header');if(!node)return;const visible=names.filter(sel=>{const e=document.querySelector(sel);if(!e||e.hidden)return false;const s=getComputedStyle(e),r=e.getBoundingClientRect();return s.visibility!=='hidden'&&s.display!=='none'&&Number(s.opacity)>.05&&r.width>0&&r.height>0});const rects=Object.fromEntries(['.brand','.main-nav','.tree-frame','.tree-slot','#tree-views','#community-menu','.header-actions','#assist-toggle','#theme-toggle','.account-slot','#account-entry','#account-avatar','#record-menu','#write-menu','#mobile-more'].map(sel=>{const e=document.querySelector(sel),r=e?.getBoundingClientRect();return [sel,r&&r.width>0&&r.height>0?[r.x,r.y,r.width,r.height]:null]}));const prefix=document.querySelector('.tree-prefix');window.__firstHeaderFrames.push({t:performance.now(),visible,rects,prefixVisible:prefix?.checkVisibility({checkVisibilityCSS:true})})};
    const timer=setInterval(snap,100);window.__stopFirstHeader=()=>{clearInterval(timer);snap()};
    new PerformanceObserver(list=>{for(const e of list.getEntries())if(!e.hadRecentInput)window.__firstHeaderShifts.push({value:e.value,time:e.startTime,sources:(e.sources||[]).map(a=>({node:a.node?{tag:a.node.tagName||'',id:a.node.id||'',className:typeof a.node.className==='string'?a.node.className.slice(0,90):'',parent:a.node.parentElement?.id||a.node.parentElement?.className||''}:null,previous:a.previousRect?{x:a.previousRect.x,y:a.previousRect.y,width:a.previousRect.width,height:a.previousRect.height}:null,current:a.currentRect?{x:a.currentRect.x,y:a.currentRect.y,width:a.currentRect.width,height:a.currentRect.height}:null}))})}).observe({type:'layout-shift',buffered:true});
   });
   await ctx.route('**/api/**',async r=>{
    const p=new URL(r.request().url()).pathname;
    if(p==='/api/workspace'){
     await new Promise(ok=>setTimeout(ok,speed==='slow'?450:180));
     return auth==='in'?r.fulfill({status:200,json:workspace}):r.fulfill({status:401,json:{error:'unauthorized'}});
    }
    // #2593: 로그아웃 흉내에서는 계정 확인도 401이다(실제 서버와 같다). 항상 200이면 공유 주소 방문 흐름이 로그아웃인데도 로그인으로 확정해 계정 칸이 12px 밀렸다.
    if(p==='/api/account')return auth==='in'?r.fulfill({status:200,json:{ok:true,email:'qa@example.invalid',subject:workspace.subject}}):r.fulfill({status:401,json:{error:'unauthorized'}});
    // 둘러보기 순간 주소는 목록이 비면 판이 접혀 CLS가 생긴다 — 가짜 순간 한 개로 판 높이를 유지한다.
    if(p==='/api/public/moments')return r.fulfill({status:200,json:{ok:true,items:[{id:'fake-moment',videoId:'fake00000001',shareId:'fake-share',vertical:true,title:'시험 순간',url:'',thumbnail:'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E',note:'',emotion:'기쁨',date:'2026-11-20',keywords:[]}],total:1,groups:[]}});
    return r.fulfill({status:200,json:{ok:true,items:[]}});
   });
   const page=await ctx.newPage(),cdp=await ctx.newCDPSession(page);
   await cdp.send('Network.enable');
   if(speed==='slow'){
    await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:150,downloadThroughput:200000,uploadThroughput:93750,connectionType:'cellular3g'});
    await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
   }
   await page.goto(base+'/v41/'+(auth==='in'?'?account=1':'')+hash,{waitUntil:'domcontentloaded'});
   await page.waitForTimeout(speed==='slow'?6500:2800);
   const result=await page.evaluate(()=>{
    window.__stopFirstHeader();
    const fcp=performance.getEntriesByName('first-contentful-paint')[0]?.startTime;
    return {fcp,frames:window.__firstHeaderFrames,shifts:window.__firstHeaderShifts,member:document.body.dataset.member,phase:document.documentElement.dataset.ltAuthPhase};
   });
   assert.ok(result.fcp>0,screen+' '+width+' '+speed+': 최초 콘텐츠 그림 확인');
    const cls=result.shifts.reduce((a,b)=>a+b.value,0);
    const entry={screen,width,speed,auth,cls};
    // 새 첫 화면 주소는 소유자·공유 주소가 로그인 안내로 넘어가 머리줄이 확정되지 않는 경우가 있다. CLS 기준은 그대로 잰다.
    if(!homeTail){
     assert.equal(result.member,auth,screen+' '+width+' '+speed+': 인증 확정');
     assert.equal(result.phase,'ready',screen+' '+width+' '+speed+': 머리줄 확정');
    }
    if(!result.frames.length){observed.push(entry);assert.ok(cls<=.01,JSON.stringify(entry));continue;}
   const frames=result.frames.filter(f=>f.t>=result.fcp),final=new Set(result.frames.at(-1).visible);
   const disappeared=[...new Set(frames.flatMap(f=>f.visible.filter(sel=>!final.has(sel))))];
   if(screen==='home'&&width===390&&speed==='normal'&&auth==='out')console.log('#1026 LAYOUT_SHIFT_SOURCES',JSON.stringify({screen,width,speed,auth,cls,shifts:result.shifts}));
   const last=frames.at(-1),moves={};
   for(const f of frames)for(const [key,r] of Object.entries(f.rects)){
    const end=last.rects[key];if(!r||!end)continue;
    const delta=Math.max(...r.map((v,i)=>Math.abs(v-end[i])));
    moves[key]=Math.max(moves[key]||0,delta);
   }
   const excessive=Object.entries(moves).filter(([,v])=>v>8);
   console.log('#1246 HEADER_GEOMETRY',JSON.stringify({screen,width,speed,auth,moves,excessive}));
   assert.deepEqual(excessive,[],screen+' '+width+' '+speed+' '+auth+': 첫 그림 이후 8px 초과 이동 없음');
    if(auth==='out'&&!homeTail)assert.equal(last.prefixVisible,false,'로그아웃 트리 글자 숨김');
    Object.assign(entry,{disappeared});observed.push(entry);
   if(!homeTail)assert.deepEqual(disappeared,[],JSON.stringify(observed.at(-1)));
   assert.ok(cls<=.01,JSON.stringify(observed.at(-1)));
  }finally{await ctx.close()}
 }
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
 console.log('#1395 CLS_MAX',JSON.stringify({all:Math.max(...observed.map(o=>o.cls)),tails:Math.max(...observed.filter(o=>homeTails.some(t=>t[0]===o.screen)).map(o=>o.cls))}));
 assert.equal(observed.length,Object.keys(screens).length*8+homeTails.length*4);
});
