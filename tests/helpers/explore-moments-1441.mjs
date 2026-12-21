import { closeAll, closeServer } from './close-all.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createReadStream,existsSync,mkdirSync,statSync} from 'node:fs';
import {join,resolve,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createTree} from '../../public/v41/domain.mjs';
import {listenOnSafePort} from './safe-port.mjs';
let chromium, browserUnavailable=false;
try { ({chromium}=await import('playwright')); if(!existsSync(chromium.executablePath()))browserUnavailable='Playwright Chromium이 없어 건너뜀'; } catch { browserUnavailable='Playwright 패키지가 없어 건너뜀'; }

const ROOT=resolve(fileURLToPath(new URL('../..',import.meta.url)));
// 환경값이 없으면 OS가 빈 포트를 준다(막힌 구간을 피한다). PORT는 서버가 실제로 연 포트로 바뀐다.
const REQUESTED_PORT=Number(process.env.LT_TEST_PORT||process.env.LT1499_PORT||0);
let PORT=REQUESTED_PORT;
const SHOTS=process.env.LT_1441_SHOT_DIR||'';
const ONLY=process.env.LT_1441_CAPTURE_ONLY==='1';
const format={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
const item=(id,video,date,parentId=null,more={})=>({id,videoId:video,shareId:'public-tree-1441',treeTitle:'바람',ownerName:'공개 사용자',owner:{handle:'wind_garden'},title:id,date,parentId,keywords:[],url:'https://www.youtube.com/shorts/'+video,thumbnail:'https://i.ytimg.com/vi/'+video+'/hqdefault.jpg',...more});
const A=item('첫 순간','a1111111111','2026-11-03');
const B=item('다음 순간','b2222222222','2026-11-01','첫 순간');
const C=item('마지막 순간','c3333333333','2026-11-02','다음 순간');
const visible=[C,A,B];
// #2543 보충: 휴대폰 [트리·순간]은 접은 단추 + 목록으로 고른다. PC는 펼친 탭 단추를 그대로 누른다.
const clickTab=async(page,which)=>{
 const narrow=await page.evaluate(()=>matchMedia('(max-width: 780px)').matches).catch(()=>false);
 if(narrow){await page.locator('.community-mobile-tabs-button').click();await page.locator(`.community-mobile-tabs-menu .community-sort-option[data-tab="${which}"]`).click();}
 else await page.locator(which==='moments'?'#community-tab-moments':'#community-tab-trees').click();
};
const reply=(route,data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
const embed='<html><meta charset="utf-8"><style>html,body{height:100%;margin:0;background:radial-gradient(ellipse at 45% 38%,#775c89,#29283f 52%,#0e1221 90%)}body:after{content:"모의 영상";display:block;text-align:center;padding-top:45vh;color:#f1e7fc;font:16px sans-serif}</style><script>window.__commands=[];window.addEventListener("message",e=>{let d;try{d=typeof e.data==="string"?JSON.parse(e.data):e.data}catch{return}if(d?.event!=="command")return;window.__commands.push(d.func);if(d.func==="mute"||d.func==="unMute")parent.postMessage(JSON.stringify({event:"infoDelivery",info:{muted:d.func==="mute",playerState:1}}),"*")});</script></html>';

function serve(){
 const root=existsSync(join(ROOT,'dist','v41','home.html'))?join(ROOT,'dist'):join(ROOT,'public');
 const server=createServer((req,res)=>{
  const path=decodeURIComponent((req.url||'/').split('?')[0]);
  let file=resolve(root,'.'+path);
  if(!file.startsWith(root)){res.writeHead(403);res.end();return;}
  try{if(statSync(file).isDirectory())file=join(file,'index.html');if(!statSync(file).isFile())throw Error('not file');}
  catch{res.writeHead(404);res.end('missing');return;}
  res.writeHead(200,{'content-type':format[extname(file)]||'application/octet-stream'});
  createReadStream(file).pipe(res);
 });
 return listenOnSafePort(server,'127.0.0.1',{port:REQUESTED_PORT}).then(port=>{PORT=port;return server;});
}
async function open(browser,width,theme,{member=false}={}){
  // #1918 40번: 회원의 그만 보기 목록은 서버가 원본이다 — 이 시험 서버도 쓰기를 기억해 새로고침 뒤 같은 목록을 준다.
  const serverHides=new Map();
 const context=await browser.newContext({ locale: 'ko-KR',viewport:{width,height:width===360?800:width===390?844:width===844?390:900},reducedMotion:'reduce',hasTouch:width<=390,isMobile:width<=390});
 await context.addInitScript(({theme,member})=>{try{localStorage.setItem('lt41.theme',theme);if(member)localStorage.setItem('lt41.tips.firstTree','1');}catch{}},{theme,member});
 await context.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(u.hostname==='www.youtube-nocookie.com')return route.fulfill({status:200,contentType:'text/html',body:embed});
  if(u.hostname==='i.ytimg.com')return route.fulfill({status:200,contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="360" height="640"><rect width="360" height="640" fill="#526177"/></svg>'});
  if(u.origin!=='http://127.0.0.1:'+PORT)return route.abort();
  if(member&&u.pathname==='/api/workspace')return reply(route,{revision:1,state:{version:1,trees:[createTree({subject:'시험 기록',title:'내 트리',date:'2026-11-20'})]},subject:'test-1842',writeSubjectBound:true});
   if(member&&u.pathname.startsWith('/api/community/me/viewer-hides')){
    const method=route.request().method(),parts=u.pathname.split('/').filter(Boolean);
    if(method==='GET')return reply(route,{ok:true,items:[...serverHides.values()]});
    if(method==='DELETE'&&parts.length===4){serverHides.clear();return reply(route,{ok:true});}
    const key=parts[4]+'/'+decodeURIComponent(parts[5]||'');
    if(method==='PUT'){const body=route.request().postDataJSON()||{};serverHides.set(key,{kind:parts[4],id:decodeURIComponent(parts[5]||''),title:body.title||'',at:body.at||Date.now()});return reply(route,{ok:true});}
    if(method==='DELETE'){serverHides.delete(key);return reply(route,{ok:true});}
    return reply(route,{ok:true});
   }
  if(u.pathname==='/api/public/moments'){
   const share=u.searchParams.get('shareId');
   const exclude=new Set((u.searchParams.get('exclude')||'').split(','));
   const data=(share&&share!=='public-tree-1441'?[]:visible).filter(x=>!exclude.has(x.videoId));
   return reply(route,{items:data,total:data.length,groups:[]});
  }
  if(u.pathname==='/api/community/shares')return reply(route,{items:[{shareId:'public-tree-1441',title:'바람',isPublic:true,momentCount:3,owner:{handle:'wind_garden'}},{shareId:'private-tree-1441',title:'비공개',isPublic:false,momentCount:3}]});
  if(u.pathname==='/api/public/shares/public-tree-1441')return reply(route,{tree:{title:'바람',moments:visible}});
  if(u.pathname==='/api/public/shares/private-tree-1441')return reply(route,{error:'not_found'},404);
  if(u.pathname.startsWith('/api/'))return reply(route,{items:[],ok:true});
  return route.continue();
 });
 const page=await context.newPage();
 return {context,page};
}
async function rect(locator){return locator.evaluate(el=>{const a=el.getBoundingClientRect();return {x:a.x,y:a.y,width:a.width,height:a.height};});}
function aligned(a,b,key){for(const k of ['x','y','width','height'])assert.ok(Math.abs(a[k]-b[k])<=1,key+' '+k+': '+a[k]+' vs '+b[k]);}
test('#1515 가로 순간 영상과 조작 줄·반응 막대가 겹치지 않는다', {skip:browserUnavailable,timeout:240000},async()=>{
 const server=await serve();const browser=await chromium.launch({headless:true});
 const failures=[];
 try{
  for(const width of [844,390,1440])for(const theme of ['night','garden']){
   const {context,page}=await open(browser,width,theme);
   try{
    await page.goto('http://127.0.0.1:'+PORT+'/v41/#explore/moments',{waitUntil:'load'});
    await page.locator('#community-panel[open]').waitFor({state:'visible',timeout:20000});
    await page.waitForFunction(()=>!!document.querySelector('.moments-stage')?.dataset.ltMomentsId,null,{timeout:15000});
    const data=await page.evaluate(()=>{
     const r=s=>{const a=document.querySelector(s).getBoundingClientRect();return {x:a.x,y:a.y,w:a.width,h:a.height,right:a.right,bottom:a.bottom}};
     const video=r('.moments-card'),media=r('.moments-media'),stage=r('.moments-stage'),rail=r('.moments-rail'),toolbar=r('.community-top-row');
     const overlap=(a,b)=>Math.max(0,Math.min(a.right,b.right)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y));
     const clip=Math.max(0,video.bottom-innerHeight)+Math.max(0,-video.y);
     const blocked=[...document.querySelectorAll('.community-top-row button,.moments-rail button')].filter(el=>{
      const a=el.getBoundingClientRect();
      if(!a.width||!a.height||getComputedStyle(el).visibility==='hidden')return false;
      return !el.contains(document.elementFromPoint(a.x+a.width/2,a.y+a.height/2));
     }).map(el=>el.getAttribute('aria-label')||el.textContent.trim());
     return {video,media,stage,rail,toolbar,clip,railOverlap:overlap(video,rail),toolbarOverlap:overlap(video,toolbar),height:innerHeight,width:innerWidth,blocked};
    });
    console.log('#1515',width,theme,JSON.stringify(data));
    if(SHOTS){mkdirSync(SHOTS,{recursive:true});await page.screenshot({path:join(SHOTS,width+'-'+theme+'-moments.png'),animations:'disabled'});}
    if(width===844){
     if(data.clip!==0)failures.push(theme+' 잘림 '+data.clip+'px');
     if(data.blocked.length)failures.push(theme+' 가려진 단추 '+data.blocked.join(', '));
     if(data.railOverlap!==0)failures.push(theme+' 반응 막대 겹침 '+data.railOverlap);
     if(data.toolbarOverlap!==0)failures.push(theme+' 조작 줄 겹침 '+data.toolbarOverlap);
    }
   }finally{await context.close();}
  }
 }finally{await closeAll(()=>browser.close(),()=>closeServer(server));}
 assert.deepEqual(failures,[]);
});

test('#1441 두 보기 자리·범위·길·주소·공개 제한·세로 줄·소리 유지', {skip:browserUnavailable,timeout:240000},async()=>{
 const server=await serve(); const browser=await chromium.launch({headless:true});
 try{
  for(const width of (ONLY?[390,844,1440,2560]:[1440,390]))for(const theme of ['night','garden']){
   const key=width+'/'+theme;const {context,page}=await open(browser,width,theme);
   try{
    await page.goto('http://127.0.0.1:'+PORT+'/v41/#explore',{waitUntil:'load'});
    await page.locator('#community-panel[open]').waitFor({state:'visible',timeout:20000});
    const treeRect=await rect(width<=780?page.locator('.community-mobile-tabs-button'):page.locator('.community-tabs'));
    if(SHOTS){mkdirSync(SHOTS,{recursive:true});await page.screenshot({path:join(SHOTS,width+'-'+theme+'-trees.png'),animations:'disabled'});}
    await clickTab(page,'moments');
    await page.waitForFunction(()=>!!document.querySelector('.moments-stage')?.dataset.ltMomentsId,null,{timeout:15000});
    if(SHOTS)await page.screenshot({path:join(SHOTS,width+'-'+theme+'-moments.png'),animations:'disabled'});
    if(ONLY)continue;
    const momentTabs=await rect(width<=780?page.locator('.community-mobile-tabs-button'):page.locator('.community-tabs'));
    assert.equal(treeRect.height,48,key+' 트리 탭 줄');
    assert.equal(momentTabs.height,48,key+' 순간 탭 줄');
    assert.ok(Math.abs(treeRect.x-momentTabs.x)<=1,key+' 탭 시작 위치');
    if(width===390){
     // #1802 대표 결정: 휴대폰 세로 쇼츠는 머리줄을 숨겨 영상 높이를 지키고, 공통 메뉴는 이 줄 끝의 ☰로 연다.
     // 그래서 위 빈 띠 0·영상 시작 48px은 #1499 그대로다.
     assert.equal((await rect(page.locator('.community-top-row'))).y,0,key+' #1499 위 빈 띠 0');
     assert.equal((await rect(page.locator('.moments-stage'))).y,48,key+' #1499 영상 시작');
    }
    const trigger=page.locator('.moments-scope-trigger');
    assert.equal(await trigger.isVisible(),true,key+' 범위 메뉴');
    // #1767: 순간 화면 오른쪽 위 ×는 트리로 가는 길이 '트리' 단추·뒤로 가기와 겹쳐 없앴다.
    // × 자리를 보던 시험은 '트리' 단추 기준으로 바꾼다.
    assert.equal(await page.locator('.moments-toolbar .moments-close-button').count(),0,key+' 순간 화면 × 없음');
    assert.equal(await page.locator('.moments-rail-button[aria-label="트리"]').count(),1,key+' 트리 단추 있음');
    const treeButtonRect=await rect(page.locator('.moments-rail-button[aria-label="트리"]'));
    assert.ok(treeButtonRect.width>=44&&treeButtonRect.height>=44,key+' 트리 단추 누름 영역 44px 이상: '+JSON.stringify(treeButtonRect));
    assert.equal(await page.locator('.moments-scope-chip:visible').count(),0,key+' 범위 칩 별도 줄 없음');
    const rail=page.locator('.moments-rail');
    const names=await rail.locator('button').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label')));
    assert.deepEqual(names.slice(0,6),['소리 켜기','마음','댓글','담기','트리','공유'],key+' 도구 순서');
    const arrows=rail.locator('.moments-step');assert.equal(await arrows.count(),2,key+' 위아래 단추');
    // #1935(기대값 변경): 휴대폰 세로는 위·아래 단추를 화면에 그리지 않고(밀어서 넘긴다) 낭독기·키보드용으로만 남긴다. PC는 그대로 보인다.
    for(let i=0;i<2;i++){const box=await rect(arrows.nth(i));assert.equal(width<=780?box.width<=1&&box.height<=1:box.width>=44&&box.height>=44,true,key+' 위아래 단추 '+JSON.stringify(box));}
    await trigger.click();await page.locator('.moments-scope-chip[data-scope="tree"]').click();
    await page.waitForFunction(()=>document.querySelectorAll('.moments-tree-picker-option').length===1,null,{timeout:10000});
    assert.equal(await page.locator('.moments-tree-picker-option').count(),1,key+' 비공개 목록 제외');
    // #1770: 목록 한 줄에 트리 이름 + 순간 수가 같이 보이고, 비공개 정보(이메일)는 없다.
    const row=page.locator('.moments-tree-picker-option').first();
    const rowText=await row.innerText();
    assert.match(rowText,/바람/,key+' 목록에 트리 이름');
    assert.match(rowText,/순간 3/,key+' 목록에 순간 수: '+rowText);
    assert.match(rowText,/@wind_garden/,key+' 목록에 공개 아이디: '+rowText);
    assert.doesNotMatch(rowText,/\S+@\S+/,key+' 목록에 이메일 없음: '+rowText);
    // Esc로 닫히고 초점이 범위 단추로 돌아온다.
    await page.locator('.moments-tree-picker-search').focus();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.moments-tree-picker').isVisible(),false,key+' Esc로 목록 닫힘');
    assert.equal(await page.evaluate(()=>document.activeElement?.classList?.contains('moments-scope-trigger')),true,key+' Esc 뒤 초점 복귀');
    // 다시 열어 트리를 고른다.
    await trigger.click();await page.locator('.moments-scope-chip[data-scope="tree"]').click();
    await page.waitForFunction(()=>document.querySelectorAll('.moments-tree-picker-option').length===1,null,{timeout:10000});
    await page.locator('.moments-tree-picker-option').click();
    // #2271: 트리 개수 요약 줄은 범위 단추와 같은 말이라 치웠다 — 트리 첫 순간이 그려질 때까지 기다린다(예전 '1/3' 요약이 하던 벽).
    await page.waitForFunction(()=>document.querySelector('.moments-title')?.textContent==='첫 순간',null,{timeout:15000});
    assert.match(page.url(),/scope=tree&share=public-tree-1441/,key+' 트리 주소');
    assert.equal(await page.locator('.moments-title').textContent(),'첫 순간',key+' 첫 순간 길 순서');
    if(width===1440)await arrows.nth(1).click();else await page.keyboard.press('ArrowDown');
    await page.waitForFunction(()=>document.querySelector('.moments-title')?.textContent==='다음 순간');
    // #2271: 트리 위치 카운트(2/3)는 범위 단추와 같은 말이라 치웠다 — 요약 줄은 없고 단추에 트리 이름만 남는다.
    assert.equal(await page.locator('.moments-scope-summary').isHidden(),true,key+' 위치 카운트는 요약 줄에서 치워진다');
    assert.match(await page.locator('.moments-scope-trigger').textContent(),/바람/,key+' 범위 단추에 트리 이름');
    await page.reload({waitUntil:'load'});
    await page.locator('#community-panel[open]').waitFor({state:'visible',timeout:15000});
    await page.waitForFunction(()=>document.querySelector('.moments-title')?.textContent==='첫 순간',null,{timeout:15000});
    assert.match(page.url(),/scope=tree/,key+' 새로고침 주소');
    await page.locator('.moments-scope-reset').click();
    await page.waitForFunction(()=>location.hash==='#explore/moments',null,{timeout:10000});
    const owner=width===390?page.locator('.moments-card-tree'):page.locator('.moments-tree-name').first();
    await owner.click();await page.locator('.moments-owner-only').click();
    await page.waitForFunction(()=>location.hash.includes('scope=tree'),null,{timeout:10000});
    assert.match(page.url(),/share=public-tree-1441/,key+' 카드 진입');
    const ownerLine=width===390?page.locator('.moments-card-tree'):page.locator('.moments-tree-owner').first();
    assert.match(await ownerLine.innerText(),/@wind_garden/,key+' 카드 줄에 공개 아이디');
    assert.equal(await page.locator('.moments-tree-owner .moments-owner-tree-icon').count(),1,key+' 트리 주인 줄에 트리 아이콘');
    await rail.locator('.moments-rail-button.is-sound').click();
    assert.equal(await page.locator('.moments-stage').getAttribute('data-lt-moments-muted'),'false',key+' 소리 켜짐');
    if(width===1440)await arrows.nth(1).click();else await page.keyboard.press('ArrowDown');
    await page.waitForFunction(()=>document.querySelector('.moments-title')?.textContent==='다음 순간');
    assert.equal(await page.locator('.moments-stage').getAttribute('data-lt-moments-muted'),'false',key+' 소리 유지');
    const frame=await (await page.locator('.moments-frame:not(.moments-next)').elementHandle()).contentFrame();
    await page.waitForTimeout(300);
    const commands=await frame.evaluate(()=>window.__commands||[]);
    assert.ok(commands.includes('unMute'),key+' 유튜브 음소거 해제');
    assert.ok(commands.includes('setVolume'),key+' 유튜브 음량 반영');
    if(width===390){
     // #1802 대표 결정: 휴대폰 세로 쇼츠는 머리줄을 숨겨 영상 높이(796px)를 지키고,
     // 위 48px 줄 끝의 ☰가 머리줄의 같은 공통 메뉴를 연다.
     const stage=await rect(page.locator('.moments-stage'));
     assert.equal(stage.y,48,key+' #1802 영상 시작 48');
     assert.equal(Math.round(stage.height),796,key+' #1802 영상 높이 796');
     const row=await rect(page.locator('.community-top-row'));
     assert.equal(row.height,48,key+' #1802 위 줄 높이 48');
     const menu=await rect(page.locator('.moments-menu-button'));
     assert.ok(menu.width>=44&&menu.height>=44,key+' #1802 ☰ 누름 44px 이상 '+JSON.stringify(menu));
     assert.equal(Math.round(menu.y+menu.height/2),Math.round(row.y+row.height/2),key+' #1802 ☰ 줄 가운데');
     assert.ok(menu.x+menu.width<=row.x+row.width+0.5,key+' #1802 ☰ 줄 끝 안');
     assert.ok(menu.x+menu.width<=row.x+390.5-row.x,key+' #1802 ☰ 가로 넘침 0');
     const others=await page.locator('.community-top-row .moments-toolbar button, .community-top-row .moments-scope-trigger, .community-top-row .community-tabs button').evaluateAll(nodes=>nodes.filter(n=>n.getClientRects().length).map(n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,label:n.getAttribute('aria-label')||n.textContent.trim()};}));
     for(const o of others){
      const ox=Math.max(0,Math.min(menu.x+menu.width,o.x+o.w)-Math.max(menu.x,o.x));
      const oy=Math.max(0,Math.min(menu.y+menu.height,o.y+o.h)-Math.max(menu.y,o.y));
      assert.equal(Math.round(ox*oy),0,key+' #1802 ☰ 겹침 없음 '+o.label);
     }
     // 보는 범위 메뉴를 열어도 ☰가 가리거나 가려지지 않는다.
     await page.locator('.moments-scope-trigger').click();
     await page.locator('.moments-scope-menu').waitFor({state:'visible',timeout:10000});
     assert.equal(await page.locator('.moments-menu-button').isVisible(),true,key+' #1802 범위 메뉴 열려도 ☰ 보임');
     const picker=await rect(page.locator('.moments-scope-menu'));
     const covered=Math.max(0,Math.min(menu.x+menu.width,picker.x+picker.width)-Math.max(menu.x,picker.x))*Math.max(0,Math.min(menu.y+menu.height,picker.y+picker.height)-Math.max(menu.y,picker.y));
     assert.equal(Math.round(covered),0,key+' #1802 범위 목록이 ☰를 가리지 않음');
     await page.keyboard.press('Escape');
     // ☰ 메뉴는 머리줄의 같은 메뉴다 — 지금 화면 표시는 둘러보기 하나.
     const titleBefore=await page.locator('.moments-title').textContent();
     await page.locator('.moments-menu-button').click();
     await page.locator('#header-overflow.is-open').waitFor({state:'visible',timeout:10000});
     const current=await page.locator('#header-overflow [role="menuitem"][aria-current="true"]').allTextContents();
     assert.deepEqual(current.map(x=>x.trim()),['둘러보기'],key+' #1802 ☰ 메뉴 지금 화면 하나(둘러보기)');
     await page.keyboard.press('Escape');
     await page.waitForFunction(()=>document.getElementById('header-overflow')?.hidden!==false,null,{timeout:5000});
     assert.equal(await page.locator('.moments-stage').getAttribute('hidden'),null,key+' #1802 메뉴 닫으면 재생 그대로');
     assert.equal(await page.locator('.moments-title').textContent(),titleBefore,key+' #1802 재생 위치 그대로');
     // ☰ 메뉴에서 서재를 누른다 — 손님은 자물쇠 줄이라 로그인으로 보낸다(#2542 보충).
     await page.locator('.moments-menu-button').click();
     await page.locator('#header-overflow.is-open').waitFor({state:'visible',timeout:10000});
     await page.locator('#header-overflow [role="menuitem"]').filter({hasText:/^서재/}).click();
     await page.waitForURL(u=>!u.toString().includes('#explore'),{timeout:10000}).catch(()=>{});
     assert.ok(!page.url().includes('#explore'),key+' #1802 ☰ 서재 줄은 로그인으로 보낸다(손님)');
    }
    console.log('#1441',key,'PASSED',JSON.stringify({tabs:treeRect,rail:names}));
   }finally{await context.close();}
  }
 }finally{await closeAll(()=>browser.close(),()=>closeServer(server));}
});


test('#1842 viewer hide flows on phone and desktop in both themes',{skip:browserUnavailable,timeout:240000},async()=>{
 const server=await serve();
 const browser=await chromium.launch({headless:true,args:['--lt-viewer-hide-1842']});
 try{
  for(const width of [390,1440])for(const theme of ['night','garden']){
   const {context,page}=await open(browser,width,theme,{member:true});
   const X={...A,id:'fixture-x',videoId:'x4444444444',shareId:'public-tree-x',treeTitle:'Tree X',title:'Fixture X'};
   const Y={...A,id:'fixture-y',videoId:'y5555555555',shareId:'public-tree-x',treeTitle:'Tree X',title:'Fixture Y'};
   const rows=[A,B,X,Y,C];
   const treeRows=[{shareId:A.shareId,title:'Tree A',isPublic:true,momentCount:3},{shareId:X.shareId,title:'Tree X',isPublic:true,momentCount:2}];
   await context.route('**/api/public/moments?*',route=>{
    const u=new URL(route.request().url()),share=u.searchParams.get('shareId'),exclude=new Set((u.searchParams.get('exclude')||'').split(','));
    const list=rows.filter(x=>(!share||x.shareId===share)&&!exclude.has(x.videoId));
    return reply(route,{items:list.slice(0,2),total:list.length,groups:[]});
   });
   await context.route('**/api/community/shares?*',route=>{const q=new URL(route.request().url()).searchParams.get('q');const found=treeRows.filter(x=>!q||x.title.includes(q));return reply(route,{items:found,totalVisible:found.length,groups:[]});});
   const base='http://127.0.0.1:'+PORT;
   const title=page.locator('.moments-title');
   const waitTitle=async value=>page.waitForFunction(t=>document.querySelector('.moments-stage')?.hidden===false&&document.querySelector('.moments-title')?.textContent===t,value,{timeout:15000});
   const scope=page.locator('.moments-scope-trigger');
   const hideMenu=page.locator('.moments-owner-menu');
   const openOwner=async()=>{await page.locator(width===390?'.moments-card-tree':'.moments-tree-owner').click();await hideMenu.waitFor({state:'visible'});};
   const resetAll=async()=>{await scope.click();await page.locator('.moments-hide-clear').click();};
   try{
    await page.goto(base+'/v41/?account=1#explore/moments',{waitUntil:'load'});
    await page.waitForFunction(()=>window.LT41?.source==='server',null,{timeout:20000});
    await waitTitle(A.title);
    const videoBefore=await rect(page.locator('.moments-card'));
    await openOwner();
    const buttons=hideMenu.locator('.moments-owner-hide');
    // #1864: 공개 아이디가 있는 트리에는 '이 사람 안 보기' 줄이 하나 더 붙는다(같은 메뉴).
    assert.equal(await buttons.count(),3);
    assert.deepEqual(await buttons.allTextContents(),['\uC774 \uD2B8\uB9AC \uADF8\uB9CC \uBCF4\uAE30','\uC774 \uC21C\uAC04 \uADF8\uB9CC \uBCF4\uAE30','\uC774 \uC0AC\uB78C \uC548 \uBCF4\uAE30']);
    for(const b of await buttons.all()){
     const box=await rect(b);assert.ok(box.width>=44&&box.height>=44);
     assert.equal(await b.evaluate(e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),true);
    }
    if(SHOTS){mkdirSync(SHOTS,{recursive:true});await page.screenshot({path:join(SHOTS,'1842-'+width+'-'+theme+'-menu.png'),animations:'disabled'});}
    await buttons.nth(0).click();
    await waitTitle(X.title);
    aligned(videoBefore,await rect(page.locator('.moments-card')),'video');
    const toast=page.locator('#toast .toast-action');
    await toast.waitFor({state:'visible'});
    if(SHOTS)await page.screenshot({path:join(SHOTS,'1842-'+width+'-'+theme+'-undo.png'),animations:'disabled'});
    await page.reload({waitUntil:'load'});await waitTitle(X.title);
    await scope.click();await page.locator('.moments-scope-chip[data-scope="tree"]').click();
    await page.locator('.moments-tree-picker-option[data-share-id="'+A.shareId+'"]').click();
    await waitTitle(A.title);
    await page.locator('.moments-scope-reset').click();await waitTitle(X.title);
    await resetAll();await waitTitle(A.title);
    await openOwner();await hideMenu.locator('.moments-owner-hide').nth(1).click();await waitTitle(B.title);
    await toast.click();await waitTitle(A.title);
    await openOwner();await hideMenu.locator('.moments-owner-hide').nth(1).click();await waitTitle(B.title);
    await page.reload({waitUntil:'load'});await waitTitle(B.title);
    await resetAll();await waitTitle(A.title);
    await openOwner();await hideMenu.locator('.moments-owner-hide').nth(0).click();await waitTitle(X.title);
    await clickTab(page,'trees');
    try{await page.locator('.community-card[data-share-id="'+X.shareId+'"]').waitFor({state:'visible'});}catch(error){console.log('TREE_DIAG',await page.locator('#community-panel').innerText());throw error;}
    assert.equal(await page.locator('.community-card[data-share-id="'+A.shareId+'"]').count(),0);
    await page.locator('.community-search-toggle').click();
    await page.locator('#community-query').fill('Tree A');
    await page.locator('#community-query').press('Enter');
    await page.locator('.community-card[data-share-id="'+A.shareId+'"]').waitFor({state:'visible'});
    await page.locator('.community-search-close').click();
    await clickTab(page,'moments');await waitTitle(X.title);
    await resetAll();await waitTitle(A.title);
    await page.addInitScript(()=>{const storage=Storage.prototype;const get=storage.getItem,set=storage.setItem;storage.getItem=function(k){if(k==='lt41.viewerHide')throw Error('denied');return get.call(this,k);};storage.setItem=function(k,v){if(k==='lt41.viewerHide')throw Error('denied');return set.call(this,k,v);};});
    await page.reload({waitUntil:'load'});await waitTitle(A.title);
    await openOwner();await hideMenu.locator('.moments-owner-hide').nth(1).click();await waitTitle(B.title);
    await toast.click();await waitTitle(A.title);
    console.log('#1842',width,theme,'PASS');
   }finally{await context.close();}
  }
 }finally{await closeAll(()=>browser.close(),()=>closeServer(server));}
});

test('#1863 360·390·844 쇼츠 공통 메뉴와 범위 초기화 배치 계약', {skip:browserUnavailable,timeout:240000},async()=>{
 const server=await serve();
 const browser=await chromium.launch({headless:true,args:['--lt-1863-fixed-viewport']});
 const capture=process.env.LT_1863_CAPTURE||'';
 const issues=[];
 const sizes=[[360,800,752],[390,844,796],[844,390,330]];
 if(capture)mkdirSync(capture,{recursive:true});
 try{
  for(const [width,height,baseline] of sizes)for(const theme of ['night','garden']){
   const {context,page}=await open(browser,width,theme);
   const key=width+'x'+height+'/'+theme;
   try{
    await page.goto('http://127.0.0.1:'+PORT+'/v41/#explore/moments',{waitUntil:'load',timeout:25000});
    await page.locator('#community-panel[open]').waitFor({state:'visible',timeout:20000});
    await page.waitForFunction(()=>!!document.querySelector('.moments-stage')?.dataset.ltMomentsId,null,{timeout:15000});
    for(const scope of ['all','tree']){
     if(scope==='tree'){
      await page.locator('.moments-scope-trigger').click();
      await page.locator('.moments-scope-chip[data-scope="tree"]').click();
      await page.locator('.moments-tree-picker-option[data-share-id="public-tree-1441"]').click();
      await page.waitForFunction(()=>document.querySelector('.moments-scope-reset')?.hidden===false,null,{timeout:15000});
     }
     await page.waitForFunction(h=>{const e=document.querySelector('.moments-card');return !!e&&Math.round(e.getBoundingClientRect().height)===h&&document.querySelector('.moments-stage')?.dataset.ltMomentsId},baseline,{timeout:15000});
     const m=await page.evaluate(()=>{
      const rect=e=>{if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom}};
      const row=document.querySelector('.community-top-row.is-moments');
      const buttons=[...row.querySelectorAll('button')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility==='visible'&&!e.closest('.moments-scope-menu')&&!e.hidden).map(e=>{const b=rect(e);return {...b,cls:String(e.className),label:e.getAttribute('aria-label')||e.textContent.trim(),client:e.clientWidth,scroll:e.scrollWidth,hit:e.contains(document.elementFromPoint(b.x+b.w/2,b.y+b.h/2))};});
      const overlap=(a,b)=>Math.max(0,Math.min(a.right,b.right)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y));
      const overlaps=[];for(let i=0;i<buttons.length;i++)for(let j=i+1;j<buttons.length;j++){const area=overlap(buttons[i],buttons[j]);if(area>0.1)overlaps.push({a:buttons[i].label,b:buttons[j].label,area});}
      const menu=rect(document.querySelector('.moments-menu-button'));
      const toolbar=rect(row.querySelector('.moments-toolbar'));
      const scopeControl=rect(row.querySelector('.moments-scope-control'));
      const tab=rect(row.querySelector('.community-mobile-tabs-button')||row.querySelector('#community-tab-moments'));
      return {row:rect(row),card:rect(document.querySelector('.moments-card')),media:rect(document.querySelector('.moments-media')),orientation:document.querySelector('.moments-media')?.dataset.orientation||'portrait',stage:rect(document.querySelector('.moments-stage')),menu,toolbar,scopeControl,tab,rowClient:row.clientWidth,rowScroll:row.scrollWidth,documentWidth:document.documentElement.scrollWidth,viewport:innerWidth,buttons,overlaps,headerVisibility:getComputedStyle(document.querySelector('.app-header')).visibility};
     });
     console.log('#1863',key,scope,JSON.stringify(m));
     const check=(ok,description)=>{if(!ok)issues.push(key+'/'+scope+' '+description);};
     check(m.row.h===48,'줄 높이 '+m.row.h+' vs 48');
     check(m.card.h===baseline,'영상 높이 '+m.card.h+' vs '+baseline);
      // #1935(기대값 변경): 휴대폰 세로의 재생기 틀은 카드(높이 그대로) 안에 그림을 맞춰 넣은 크기다 — 예전에 유튜브가 카드 안에 그리던 넓이와 같다.
      const fitH=Math.min(m.card.h,m.card.w/(m.orientation==='landscape'?16/9:9/16));
      check(width===844?m.media.h===328:Math.abs(m.media.h-fitH)<0.1,'영상 내부 높이 '+m.media.h+' vs '+(width===844?328:fitH));
     check(m.rowClient===m.rowScroll,'줄 넘침 '+m.rowClient+'/'+m.rowScroll);
     check(m.documentWidth===m.viewport,'문서 넘침 '+m.documentWidth+'/'+m.viewport);
     check(m.overlaps.length===0,'단추 겹침 '+JSON.stringify(m.overlaps));
     check(m.buttons.every(b=>b.w>=44&&b.h>=44),'44px 미달 '+JSON.stringify(m.buttons.filter(b=>b.w<44||b.h<44)));
     check(m.buttons.every(b=>b.hit),'누름 영역 가림 '+JSON.stringify(m.buttons.filter(b=>!b.hit)));
     check(m.buttons.every(b=>b.scroll<=b.client),'단추 글자 잘림 '+JSON.stringify(m.buttons.filter(b=>b.scroll>b.client)));
     check(m.menu.w>=44&&m.menu.h>=44,'☰ 누름 영역 '+m.menu.w+'x'+m.menu.h);
     if(width===390){
      check(m.card.y===48,'390 영상 시작 '+m.card.y);
      check(m.menu.x===332&&m.menu.w===44&&m.menu.h===44,'390 ☰ '+JSON.stringify(m.menu));
      check(m.rowClient===374&&m.rowScroll===374,'390 줄 너비 '+m.rowClient+'/'+m.rowScroll);
      // #2543 보충: 휴대폰 탭은 접은 단추('순간 ▾')라 옛 44px 탭보다 넓다 — 44px 이상이면 된다.
      check(m.tab.w>=44,'390 탭(접은 단추) 폭 '+m.tab.w);
      check(m.toolbar.x>=m.tab.right&&m.toolbar.right<=m.scopeControl.x,'390 도구·범위 배치 '+JSON.stringify({toolbar:m.toolbar,scope:m.scopeControl}));
      if(scope==='tree')check(m.scopeControl.w===88,'390 기존 범위 그룹 폭 '+m.scopeControl.w);
     }
     if(capture)await page.screenshot({path:join(capture,width+'x'+height+'-'+theme+'-'+scope+'-closed.jpg'),type:'jpeg',quality:76,animations:'disabled'});
     const idBefore=await page.locator('.moments-stage').getAttribute('data-lt-moments-id');
     const button=page.locator('.moments-menu-button');
     check(await button.isVisible(),'☰ 보이지 않음');
     if(await button.isVisible()){
      await button.click({timeout:5000});
      const menu=page.locator('#header-overflow.is-open');
      await menu.waitFor({state:'visible',timeout:10000});
      const bounds=await menu.evaluate(e=>{
       const b=x=>{const r=x.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom}};
       const items=[...e.querySelectorAll('[role="menuitem"]')].filter(x=>x.getClientRects().length).map(b);
       return {menu:b(e),items,viewport:{width:innerWidth,height:innerHeight}};
      });
      const inside=e=>e.left>=0&&e.top>=0&&e.right<=bounds.viewport.width&&e.bottom<=bounds.viewport.height;
      check(inside(bounds.menu),'공통 메뉴 판 화면 밖 '+JSON.stringify(bounds.menu));
      check(bounds.items.every(inside),'공통 메뉴 항목 화면 밖 '+JSON.stringify(bounds.items.filter(x=>!inside(x))));
      const current=await menu.locator('[role="menuitem"][aria-current="true"]').allTextContents();
      check(current.map(s=>s.trim()).join(',')==='둘러보기','현재 화면 표시 '+current.join(','));
      if(capture)await page.screenshot({path:join(capture,width+'x'+height+'-'+theme+'-'+scope+'-open.jpg'),type:'jpeg',quality:76,animations:'disabled'});
      await page.keyboard.press('Escape');
      await menu.waitFor({state:'hidden',timeout:5000});
      check(await page.locator('.moments-stage').getAttribute('data-lt-moments-id')===idBefore,'Esc 뒤 영상 변경');
     }
    }
   }finally{await context.close();}
  }
 }finally{await closeAll(()=>browser.close(),()=>closeServer(server));}
 assert.deepEqual(issues,[],issues.join('\n'));
});
