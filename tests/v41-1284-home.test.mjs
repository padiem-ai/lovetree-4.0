import { listenOnSafePort } from './helpers/safe-port.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createReadStream} from 'node:fs';
import {stat,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {createTree} from '../public/v41/domain.mjs';

const ROOT=path.resolve(process.env.LT_1284_DIST||fileURLToPath(new URL('../dist/',import.meta.url)));
const BASELINE=process.env.LT_1284_BASELINE==='1';
const REQUIRE_TOUCH=process.env.LT_1346_REQUIRE==='1'||process.env.LT_1284_REQUIRE==='1';
const OUT=process.env.LT_1284_CAPTURE_DIR||process.env.LT_1346_CAPTURE_DIR||'';
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2'};
const scenarios=[
 {type:'landscape',video:'jNQXAC9IVRw',vertical:false},
 {type:'vertical',video:'dQw4w9WgXcQ',vertical:true},
 {type:'blocked',video:'kFenGaDfuI4',vertical:true,blocked:true}
];
async function serve(){
 const server=createServer(async(req,res)=>{
  const clean=decodeURIComponent((req.url||'/').split('?')[0]);
  const file=path.resolve(ROOT,'.'+(clean.endsWith('/')?clean+'index.html':clean));
  if(!file.startsWith(ROOT+path.sep)){res.writeHead(403).end();return;}
  try{if(!(await stat(file)).isFile())throw Error('missing');
   res.writeHead(200,{'content-type':MIME[path.extname(file)]||'application/octet-stream'});
   createReadStream(file).pipe(res);
  }catch{res.writeHead(404).end('missing');}
 });
 await listenOnSafePort(server, '127.0.0.1', {port:Number(process.env.LT_TEST_PORT)||0});
 return server;
}
async function open({width,height=width===390?844:900,theme,scene,member=true,fullCounts=false,updates=null,touch=width===390}){
 const tree=createTree({subject:'시험 트리',title:'youtube.com에서 간직한 순간',note:'시험용 순간',emotion:'설렘',date:'2026-11-24',url:(scene.vertical?'https://www.youtube.com/shorts/':'https://www.youtube.com/watch?v=')+scene.video,mediaMetadata:{vertical:scene.vertical}},'2026-11-24T11:00:00.000Z');
 const inbox=fullCounts?{...createTree({subject:'모아둔 순간',title:'정리할 순간',note:'시험 자료',emotion:'설렘',date:'2026-11-22',url:''},'2026-11-22T11:00:00.000Z'),inbox:true}:null;
 const data=JSON.stringify({revision:1,state:{version:1,trees:inbox?[tree,inbox]:[tree],prefs:{}},subject:'시험 계정',writeSubjectBound:true,savedAt:'2026-11-24T11:00:00.000Z'});
 const context=await chromium.launch({headless:true,args:['--disable-gpu']});
 const page=await context.newPage({locale:'ko-KR',viewport:{width,height},hasTouch:touch,reducedMotion:'reduce'});
 if(fullCounts)await page.route('**/*',route=>{const u=new URL(route.request().url());return u.hostname==='127.0.0.1'?route.continue():route.abort();});
 await page.route('**/api/**',route=>route.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"items":[]}'}));
 await page.route('**/api/workspace**',route=>route.fulfill({status:fullCounts&&!member?401:200,contentType:'application/json',body:fullCounts&&!member?'{"ok":false,"error":{"code":"not_logged_in"}}':data}));
 if(fullCounts){
  await page.route('**/api/account',route=>route.fulfill({status:member?200:401,contentType:'application/json',body:member?'{"ok":true,"subject":"시험 계정","email":"test@example.test"}':'{"ok":false,"error":{"code":"not_logged_in"}}'}));
  await page.route('**/api/community/stats',route=>route.fulfill({status:200,contentType:'application/json',body:'{"trees":123,"moments":456}'}));
  await page.route('**/api/shares',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({shares:[{status:'active',treeId:tree.id}]})}));
  await page.route('**/v41/updates.json',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(updates?[{version:'99.0.0',date:'2026-11-28',items:[{kind:'fix',text:'화면 시험용 새 소식'}]}]:[])}));
 }
 await page.route('**/api/youtube/oembed**',route=>route.fulfill({status:scene.blocked?401:200,contentType:'application/json',body:scene.blocked?'{"error":"youtube_embed_forbidden"}':JSON.stringify({title:'실제 원본 영상 제목 '+scene.type,authorName:'시험 채널',thumbnailUrl:'https://i.ytimg.com/vi/'+scene.video+'/hqdefault.jpg'})}));
 const [thumbWidth,thumbHeight]=scene.vertical?[180,320]:[320,180];
 await page.route('**/i.ytimg.com/**',route=>route.fulfill({status:200,contentType:'image/svg+xml',
  body:'<svg xmlns="http://www.w3.org/2000/svg" width="'+thumbWidth+'" height="'+thumbHeight+'"><rect width="100%" height="100%" fill="#a54165"/></svg>'}));
 await page.route('**/youtube-nocookie.com/**',route=>route.fulfill({status:200,contentType:'text/html',body:'<title>YouTube video</title>'}));
 // #2174: 이미 와 본 손님으로 시작한다(회원도 같다). 회원이 처음 방문으로 열리면 카드가 회원 상태 도착 전에 막힌다.
 // #2079: 오늘 날짜가 시험 순간의 한 달·1년 전과 겹치면 '다시 만난 순간' 카드가 최근 순간 카드를 대신한다 —
 // 이 시험은 최근 순간 카드(세로 영상)의 자리를 재므로 그 카드는 오늘 닫은 상태로 둔다(기대값은 그대로).
 await page.addInitScript(([t,returning])=>{localStorage.setItem('lt41.theme',t);localStorage.setItem('lt41.video-consent','1');if(returning)localStorage.setItem('lt41.homeFirstGuide.261213','1');const d=new Date(),pad=n=>String(n).padStart(2,'0');try{localStorage.setItem('lt41.memoryDayDismissed',d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()));}catch{}},[theme,true]);
 const url='http://127.0.0.1:'+globalThis._lt1284port+'/v41/'+(member?'?account=1':'');
 try{
  await page.goto(url,{waitUntil:'domcontentloaded'});
  if(member)await page.waitForFunction(()=>{const f=document.querySelector('#view');return !!f?.contentDocument?.querySelector('#orbit')?.shadowRoot?.querySelector('.recent-card');},null,{timeout:12000});
  else await page.frameLocator('#view').locator('.center .actions').waitFor({state:'visible',timeout:12000});
  const frame=page.frameLocator('#view');
  if(await page.locator('#tree-tips').count())await page.locator('#tree-tips').evaluate(el=>el.remove());
  await page.evaluate(()=>{document.body.scrollTop=0;scrollTo(0,0)});
  if(fullCounts){
   await page.waitForFunction(({member,updates})=>{
    const f=document.querySelector('#view'),root=f?.contentDocument?.querySelector('#orbit')?.shadowRoot;
    return !!root?.querySelector(member?'.center .actions[data-inline]':'.center .actions') &&
     (member?window.LT41?.source==='server' && !!root.querySelector('.recent-card') && root.querySelectorAll('.home-count:not([hidden]) .home-count-line:not(:empty)').length>=6:document.body.dataset.member==='out' && root.querySelectorAll('.home-count:not([hidden]) .home-count-line:not(:empty)').length>=2) &&
     (updates?!document.getElementById('updates-card')?.hidden:document.getElementById('updates-card')?.hidden);
   },{member,updates},{timeout:15000});
   await page.evaluate(async()=>{const d=document.querySelector('#view').contentDocument;await document.fonts.ready;await d.fonts.ready;});
  }
  return {context,page,frame};
 }catch(error){await context.close();throw error;}
}
function bounds(a,b){return Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top))*Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left));}
async function snap(page,file){
 const original=page.viewportSize();
 const needed=await page.evaluate(()=>document.body.scrollHeight);
 try{
  if(needed>original.height)await page.setViewportSize({width:original.width,height:needed});
  await page.evaluate(()=>{document.body.scrollTop=0;scrollTo(0,0)});
  await page.screenshot({path:path.join(OUT,file)});
 }finally{if(page.viewportSize().height!==original.height)await page.setViewportSize(original);}
}
async function measure(page,frame,scene){
 return {outer:await page.evaluate(()=>({width:document.documentElement.clientWidth,fab:(()=>{const el=document.querySelector('#mobile-add');if(!el||getComputedStyle(el).display==='none')return null;const r=el.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right};})(),scroll:document.documentElement.scrollWidth,bodyScroll:document.body.scrollTop,bodyHeight:document.body.scrollHeight,viewportHeight:innerHeight,frameTop:document.getElementById('view')?.getBoundingClientRect().top||0,links:(()=>{const el=document.querySelector('.home-links');if(!el)return null;const r=el.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right};})()})),inside:await frame.locator('#orbit').evaluate(el=>{const root=el.shadowRoot,c=root.querySelector('.recent-card'),m=root.querySelector('.recent-media'),a=root.querySelector('.center .actions'),n=root.querySelector('.center-note');const rc=c?.getBoundingClientRect(),rm=m?.getBoundingClientRect(),ra=a?.getBoundingClientRect(),rn=n?.getBoundingClientRect();
 const image=m?.querySelector('.recent-thumb'),backdrop=m?.querySelector('.lt-video-thumb-backdrop');return {notes:rn&&{top:rn.top,bottom:rn.bottom,left:rn.left,right:rn.right},card:rc&&{top:rc.top,bottom:rc.bottom,left:rc.left,right:rc.right,width:rc.width,height:rc.height},media:rm&&{width:rm.width,height:rm.height,className:m.className,computed:getComputedStyle(m).aspectRatio,backdrop:backdrop?.getAttribute('aria-hidden'),thumbWidth:image?.naturalHeight ? Math.min(rm.width,rm.height*image.naturalWidth/image.naturalHeight) : 0,fit:image&&getComputedStyle(image).objectFit},actions:ra&&{top:ra.top,bottom:ra.bottom,left:ra.left,right:ra.right},playing:!!root.querySelector('.recent-frame'),viewer:root.querySelector('#mediaViewerHome')?.classList.contains('open')};})};
}
test('#1284 home layout and playback (1440/390, two themes, three media types)',{timeout:240000,skip:process.env.LT_1284_REQUIRE!=='1'?'브라우저 화면 전용 시험은 별도 화면 검사에서 실행':false},async()=>{
 const server=await serve();globalThis._lt1284port=server.address().port;
 if(OUT)await mkdir(OUT,{recursive:true});
 try{
  for(const width of (process.env.LT_1284_ONLY_MOBILE?[390]:[1440,390]))for(const theme of ['night','garden'])for(const scene of scenarios.filter(s=>!process.env.LT_1284_SCENE||s.type===process.env.LT_1284_SCENE)){
   const {context,page,frame}=await open({width,theme,scene});
   try{
    await frame.locator('.recent-card').waitFor({timeout:15000});
    if(!BASELINE&&scene.vertical)await frame.locator('.recent-media[data-recent-state=ready] .lt-video-thumb-backdrop').waitFor();
    const before=await measure(page,frame,scene);
    const number=before.inside.notes||before.inside.actions;
    const overlap=bounds(before.outer.links,{...number,top:number.top+before.outer.frameTop,bottom:number.bottom+before.outer.frameTop,left:number.left,right:number.right});
    if(BASELINE){if(OUT)await snap(page,scene.type+'-'+theme+'-'+width+'-card.png');await frame.locator('.recent-meta strong').click();await frame.locator('#mediaViewerHome.open').waitFor({timeout:5000});if(OUT)await snap(page,scene.type+'-'+theme+'-'+width+'-detail.png');console.log('BEFORE',JSON.stringify({width,theme,scene:scene.type,overlap,scroll:before.outer.scroll,card:before.inside.card,media:before.inside.media}));continue;}
    if(width===390){assert.equal(overlap,0,'숫자판과 링크 겹침 0');if(before.outer.fab)assert.equal(bounds(before.outer.links,before.outer.fab),0,'휴대폰 + 단추와 링크 겹침 0');const linkReadability=await page.locator('.home-links .feedback-link:visible').evaluateAll(els=>els.map(el=>({font:parseFloat(getComputedStyle(el).fontSize),width:el.clientWidth,content:el.scrollWidth})));for(const label of linkReadability){assert.ok(label.font>=13,'하단 링크 13px 이상');assert.ok(label.content<=label.width+1,'하단 링크 글자 잘림 0');}}
    assert.ok(before.outer.scroll<=before.outer.width+1,'가로 넘침 0');
    if(width===390){
     // #1939 8: 위쪽 사진 띠 카드가 폭 1~2px 점으로 줄지 않는다. 세로(쇼츠) 최근 카드는 가운데 덩어리가 맨 위(top 18px)까지 올라와
     // 띠 자리가 없으므로 띠를 감춘다(그리는 카드 0장). 가로 영상 최근 카드는 띠가 그대로 보인다. 예전에는 배율 바닥 .01 이 폭 1.3~1.9px 점 줄을 만들었다.
     const strip=await frame.locator('#orbit').evaluate(el=>{
      const widths=[...el.shadowRoot.querySelectorAll('.card')].filter(card=>{const style=getComputedStyle(card);return style.display!=='none'&&style.visibility!=='hidden';}).map(card=>card.getBoundingClientRect().width);
      return {painted:widths.length,min:widths.length?Math.min(...widths):null};
     });
     assert.ok(strip.min===null||strip.min>=20,'띠 카드는 폭 20px 미만 점이 아니다: '+scene.type+' '+theme+' 최소 '+strip.min+'px('+strip.painted+'장)');
     if(scene.vertical)assert.equal(strip.painted,0,'세로 영상 최근 카드: 띠 자리가 없으면 띠를 감춘다('+scene.type+' '+theme+')');
    }
    if(width===390){
     // 가로 영상 카드는 양쪽 여백을 뺀 폭. 세로(쇼츠) 카드는 휴대폰 첫 화면에서 206px로 좁힌다(orbit.js 세로 규칙, 아래 5:8 영상 칸 시험과 짝).
     const cardWidth=scene.vertical?Math.min(206,before.outer.width-32):before.outer.width-32;
     assert.equal(before.inside.card.width,cardWidth,scene.vertical?'세로 카드 폭은 휴대폰 첫 화면에서 206px':'최근 카드 폭은 화면에서 양쪽 여백을 뺀 값');
     assert.ok(before.inside.card.bottom<=before.inside.actions.top,'최근 카드가 첫 화면 단추 줄 위에 있다');
    }
    if(scene.vertical)assert.ok(Math.abs(before.inside.media.width/before.inside.media.height-5/8)<.02,'세로 영상 표시 칸 비율 5:8');
    if(scene.vertical){assert.equal(before.inside.media.backdrop,'true','세로 영상 양옆에 장식 배경이 있다');assert.equal(before.inside.media.fit,'contain');assert.ok(Math.abs(before.inside.media.thumbWidth/before.inside.media.width-.9)<.02,'세로 영상은 원본 비율을 유지하고 좁은 양옆 배경을 보인다');}
    if(OUT)await snap(page,scene.type+'-'+theme+'-'+width+'-card.png');
    await frame.locator('.recent-meta strong').click();
    await frame.locator('#mediaViewerHome.open').waitFor({timeout:5000});
    const detail=await frame.locator('#mediaViewerHome').evaluate(el=>({title:el.querySelector('#mediaTitleHome')?.textContent,kind:el.querySelector('#mediaKickerHome')?.textContent,frame:!!el.querySelector('iframe'),external:el.querySelector('#mediaExternalHome')?.textContent}));
    assert.ok(!detail.kind.includes('VIDEO'),'한국어 영상 종류');
    assert.equal(detail.frame,false,'설명 창 즉시 외부 재생 금지');
    if(OUT)await snap(page,scene.type+'-'+theme+'-'+width+'-detail.png');
    // #1495: 예전에는 소개 창 닫기 줄(최대 3초)이 막힌 영상 정보 응답을 기다려 줬다 — 그 대기를 안내 글자 조건으로 바꿔 둔다(단정은 그대로).
    if(scene.blocked)await page.waitForFunction(()=>document.querySelector('#view')?.contentDocument?.querySelector('#orbit')?.shadowRoot?.querySelector('#mediaExternalHome')?.textContent==='YouTube에서 보기 ↗',null,{timeout:5000}).catch(()=>{});
    if(scene.blocked)await frame.locator('#mediaExternalHome').evaluate(el=>{if(el.textContent!=='YouTube에서 보기 ↗')throw Error('blocked 안내 누락');});
    if(!scene.blocked&&width===390&&theme==='night'){await frame.locator('#mediaPlayHome').click();await frame.locator('#mediaViewerHome iframe').waitFor();const code=scene.type==='landscape'?101:150;await frame.locator('#orbit').evaluate((el,code)=>{dispatchEvent(new MessageEvent('message',{origin:'https://www.youtube-nocookie.com',data:JSON.stringify({event:'onError',info:code})}));},code);await frame.locator('#mediaExternalHome').evaluate(el=>{if(el.textContent!=='YouTube에서 보기 ↗')throw Error('오류 신호 안내 누락');});assert.equal(await frame.locator('#mediaViewerHome iframe').count(),0,'101/150 오류 즉시 임베드 제거');}
    await frame.locator('#mediaCloseHome').click();
    await frame.locator('[data-recent-play]').click({timeout:5000});
    const play=await measure(page,frame,scene);
    assert.equal(play.inside.viewer,false,'재생 누를 때 설명 창 열리지 않음');
    if(!scene.blocked)assert.equal(play.inside.playing,true,'재생 누르면 카드에서 바로 재생');
    if(width===390){
     assert.equal(await frame.locator('.recent-card.is-playing-mobile').count(),1,'휴대폰 재생 확대');
     if(OUT)await snap(page,scene.type+'-'+theme+'-'+width+'-playing.png');
     if(scene.type==='landscape'&&theme==='night'){
      await frame.locator('#orbit').evaluate(()=>{
       addEventListener('keydown',event=>{
        if(event.key==='Escape')queueMicrotask(()=>dispatchEvent(new MessageEvent('message',{
         origin:location.origin,source:parent,data:{type:parent.LT41_MSG.treesSaved}
        })));
       },{capture:true,once:true});
      });
     }
     await page.keyboard.press('Escape');
     assert.equal(await frame.locator('.recent-frame').count(),0,'Esc로 재생 종료');
     assert.equal(await frame.locator('[data-recent-play]').evaluate(el=>el.getRootNode().activeElement===el),true,'재생 종료 후 초점 복원');
     await frame.locator('[data-recent-play]').click();
     await frame.locator('#orbit').evaluate(()=>history.back());
     await frame.locator('.recent-frame').waitFor({state:'detached',timeout:4000});
    }
    console.log(JSON.stringify({width,theme,scene:scene.type,overlap,scroll:before.outer.scroll,bodyScroll:before.outer.bodyScroll,bodyHeight:before.outer.bodyHeight,frameTop:before.outer.frameTop,media:before.inside.media,detail,playing:play.inside.playing}));
   }finally{await context.close();}
  }
 }finally{await new Promise(ok=>server.close(ok));}
});

async function touchState(page){
 return page.evaluate(()=>{
  const frame=document.getElementById('view'),doc=frame.contentDocument,scroller=doc.scrollingElement;
  const actions=doc.querySelector('#orbit').shadowRoot.querySelector('.center .actions').getBoundingClientRect();
  return {shellScroll:document.scrollingElement.scrollTop,shellBodyScroll:document.body.scrollTop,shellHeight:document.body.scrollHeight,viewport:innerHeight,frameHeight:frame.clientHeight,insideScroll:scroller.scrollTop,insideHeight:scroller.scrollHeight,insideClient:scroller.clientHeight,actions:{top:actions.top,bottom:actions.bottom}};
 });
}
async function swipe(page,from,to){
 const cdp=await page.context().newCDPSession(page);
 const point=p=>({x:p.x,y:p.y,id:1,radiusX:4,radiusY:4,force:1});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point(from)]});
 for(let i=1;i<=8;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[point({x:from.x+(to.x-from.x)*i/8,y:from.y+(to.y-from.y)*i/8})]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await cdp.detach();
 await page.waitForTimeout(250);
}
// 궤도·리본의 가로 끌기는 안쪽 문서의 아래 끝에서 시작한다.
async function frameContentBox(page){
 return page.locator('#view').evaluate(frame=>{
  const r=frame.getBoundingClientRect(),style=getComputedStyle(frame);
  return {x:r.left+frame.clientLeft+parseFloat(style.paddingLeft),y:r.top+frame.clientTop+parseFloat(style.paddingTop),
   width:frame.contentWindow.innerWidth,height:frame.contentWindow.innerHeight};
 });
}
async function swipeUp(page){
 const box=await page.locator('#view').boundingBox();
 await swipe(page,{x:box.x+box.width/2,y:box.y+box.height-32},{x:box.x+box.width/2,y:box.y+32});
}

test('#1346 첫 화면은 손가락으로 안쪽 문서를 끝까지 스크롤한다',{timeout:300000,skip:!REQUIRE_TOUCH?'터치 화면 전용 시험은 별도 화면 검사에서 실행':false},async()=>{
 const server=await serve();globalThis._lt1284port=server.address().port;
 if(OUT)await mkdir(OUT,{recursive:true});
 const results=[];
 let drag=null,ribbonDrag=null;
 try{
  for(const member of [true,false])for(const [width,height] of [[390,844],[390,700],[844,390]])for(const scene of (member?scenarios.filter(s=>s.type!=='blocked'):[scenarios[0]])){
   const {context,page,frame}=await open({width,height,theme:'night',scene,member});
   try{
    await page.frameLocator('#view').locator('.center .actions').waitFor({state:'visible',timeout:15000});
    const before=await touchState(page);
    const capture=OUT&&member&&((width===390&&height===844&&scene.type==='vertical')||(width===844&&height===390&&scene.type==='landscape'));
    const stem=`touch-${member?'member':'visitor'}-${scene.type}-${width}x${height}`;
    if(capture)await page.screenshot({path:path.join(OUT,stem+'-before.png')});
    await swipeUp(page);
    let after=await touchState(page);
    // 안내 줄이 문서 끝에 붙으면 단추만 보고 멈추면 끝에 닿기 전에 멈춘다 — 스크롤이 더 늘지 않을 때까지 민다.
    for(let i=0;i<10;i++){const prevScroll=after.insideScroll;await swipeUp(page);after=await touchState(page);if(after.insideScroll===prevScroll)break;}
    if(capture)await page.screenshot({path:path.join(OUT,stem+'-after.png')});
    // #1314 이후 844×390은 궤도, 390 세로는 리본이다. 궤도 위상 확인은 가로 궤도에서만 하고, 리본에서는 가로로 끌어도 세로 스크롤이 없는지만 본다.
    if(member&&width===844&&height===390&&scene.type==='landscape'){
     await frame.locator('#orbit').evaluate(()=>globalThis.__LT_ORBIT_TEST__.hold(true));
     const start=await frame.locator('#orbit').evaluate(()=>globalThis.__LT_ORBIT_TEST__.progress(performance.now())),box=await frameContentBox(page);
     await swipe(page,{x:box.x+36,y:box.y+box.height-12},{x:box.x+box.width-36,y:box.y+box.height-12});
     const end=await frame.locator('#orbit').evaluate(()=>globalThis.__LT_ORBIT_TEST__.progress(performance.now()));
     drag={start,end,scrollBefore:after.insideScroll,scroll:await frame.locator('#orbit').evaluate(()=>document.scrollingElement.scrollTop)};
    }
    if(member&&width===390&&height===844&&scene.type==='vertical'){
     const box=await frameContentBox(page);
     await swipe(page,{x:box.x+36,y:box.y+box.height-12},{x:box.x+box.width-36,y:box.y+box.height-12});
     ribbonDrag={scrollBefore:after.insideScroll,scroll:await frame.locator('#orbit').evaluate(()=>document.scrollingElement.scrollTop)};
    }
    results.push({member,width,height,scene:scene.type,before,after});
   }finally{await context.close();}
  }
  console.log('#1346 TOUCH',JSON.stringify({drag,ribbonDrag,rows:results.map(r=>({member:r.member,scene:r.scene,size:`${r.width}x${r.height}`,shell:[r.before.shellHeight,r.after.shellHeight],inside:[r.before.insideClient,r.before.insideHeight,r.before.insideScroll,r.after.insideScroll],actions:[r.before.actions.bottom,r.after.actions.bottom]}))}));
  assert.ok(drag&&Math.abs(drag.end-drag.start)>.001,'가로 터치 끌기는 궤도 위상을 계속 바꾼다');
  assert.equal(drag.scroll,drag.scrollBefore,'가로 끄기는 세로 스크롤을 만들지 않는다');
  assert.ok(ribbonDrag,'390 세로 리본에서 가로 끌기를 실행했다');
  assert.equal(ribbonDrag.scroll,ribbonDrag.scrollBefore,'390 세로 리본은 가로로 끌어도 세로 스크롤이 생기지 않는다');
  for(const row of results){
   const label=`${row.member?'회원':'방문자'} ${row.scene} ${row.width}x${row.height}`;
   assert.ok(row.after.shellHeight<=row.after.viewport+1,`${label}: 셸 body를 늘리지 않는다 (${row.after.shellHeight}/${row.after.viewport})`);
   assert.equal(row.after.shellScroll,0,`${label}: 셸은 스크롤하지 않는다`);
   assert.equal(row.after.shellBodyScroll,0,`${label}: 셸 body 스크롤도 0이다`);
   const needed=row.before.actions.bottom>row.before.insideClient+1||row.before.insideHeight>row.before.insideClient;
   if(needed){
    assert.ok(row.after.insideScroll>row.before.insideScroll,`${label}: 실제 터치로 안쪽 스크롤이 움직인다 (${row.before.insideScroll}→${row.after.insideScroll})`);
    assert.ok(row.after.insideScroll>=row.after.insideHeight-row.after.insideClient-1,`${label}: 손가락으로 문서 끝까지 간다 (${row.after.insideScroll}/${row.after.insideHeight-row.after.insideClient})`);
    assert.ok(row.after.actions.top>=-1&&row.after.actions.bottom<=row.after.insideClient+1,`${label}: 카드 아래 단추가 화면 안에 들어온다 (${row.after.actions.top}~${row.after.actions.bottom}/${row.after.insideClient})`);
   }else{
    assert.equal(row.after.insideScroll,row.before.insideScroll,`${label}: 내용이 화면 안이면 불필요한 스크롤이 없다`);
    assert.ok(row.after.actions.top>=-1&&row.after.actions.bottom<=row.after.insideClient+1,`${label}: 단추가 처음부터 화면 안에 있다`);
   }
  }
 }finally{await new Promise(ok=>server.close(ok));}
});

// #1601: 회원의 실제 두 줄 숫자판과 새 소식 유무를 포함해 마지막 내용에 손가락으로 닿는지 본다.
async function landscapeState(page){
 return page.evaluate(()=>{
  const f=document.querySelector('#view'),d=f.contentDocument,w=f.contentWindow,host=d.querySelector('#orbit'),root=host.shadowRoot,app=root.querySelector('.app'),center=root.querySelector('.center'),fr=f.getBoundingClientRect();
  const plain=(r)=>({top:r.top,bottom:r.bottom,left:r.left,right:r.right,width:r.width,height:r.height});
  const box=(el,inner=false)=>{
   if(!el||!el.getClientRects().length)return null;
   const cs=el.ownerDocument.defaultView.getComputedStyle(el);
   if(cs.display==='none'||cs.visibility==='hidden')return null;
   const r=plain(el.getBoundingClientRect());
   if(inner){r.top+=fr.top;r.bottom+=fr.top;r.left+=fr.left;r.right+=fr.left;}
   return r;
  };
  const band=box(document.querySelector('.home-links')),notice=box(document.querySelector('#updates-card')),actions=box(root.querySelector('.center .actions'),true);
  const buttons=[...root.querySelectorAll('.home-action-group > button')].map(el=>({text:el.textContent.trim(),box:box(el,true)})).filter(r=>r.box);
  const numbers=[...root.querySelectorAll('.home-count:not([hidden]) .home-count-line:not(:empty)')].map(el=>({text:el.textContent.trim(),box:box(el,true)})).filter(r=>r.box);
  const card=box(root.querySelector('.recent-card'),true);
  const intersect=(a,b)=>a&&b&&Math.min(a.right,b.right)>Math.max(a.left,b.left)?Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)):0;
  const visible=b=>b&&b.top>=Math.max(0,fr.top)-1&&b.bottom<=Math.min(innerHeight,fr.bottom)+1&&intersect(b,band)<1&&intersect(b,notice)<1;
  const items=[...buttons,...numbers];
  return {frame:plain(fr),viewport:{width:innerWidth,height:innerHeight},doc:{top:d.scrollingElement.scrollTop,height:d.scrollingElement.scrollHeight,client:d.scrollingElement.clientHeight,overflow:w.getComputedStyle(d.scrollingElement).overflowY},host:{top:host.scrollTop,height:host.scrollHeight,client:host.clientHeight,cssHeight:w.getComputedStyle(host).height,overflow:w.getComputedStyle(host).overflowY},app:{height:app.clientHeight,scrollHeight:app.scrollHeight,overflow:w.getComputedStyle(app).overflowY},center:{height:center.getBoundingClientRect().height,marginTop:w.getComputedStyle(center).marginTop,marginBottom:w.getComputedStyle(center).marginBottom,position:w.getComputedStyle(center).position},shellScroll:document.scrollingElement.scrollTop,shellHeight:document.body.scrollHeight,band,notice,actions,card,buttons,numbers,cardOverlap:intersect(card,band),bandOverlap:Math.max(0,...items.map(r=>intersect(r.box,band))),noticeOverlap:Math.max(0,...items.map(r=>intersect(r.box,notice))),allButtonsVisible:buttons.length>0&&buttons.every(r=>visible(r.box)),allNumbersVisible:numbers.length>0&&numbers.every(r=>visible(r.box)),lastVisible:items.length>0&&visible(items.reduce((a,b)=>a.box.bottom>b.box.bottom?a:b).box)};
 });
}
test('#1601 첫 화면 회원 숫자판 끝과 바닥 띠를 손가락으로 확인한다',{timeout:300000,skip:!REQUIRE_TOUCH?'터치 화면 전용 시험은 별도 화면 검사에서 실행':false},async()=>{
 const server=await serve();globalThis._lt1284port=server.address().port;
 const capture=process.env.LT_1601_CAPTURE_DIR||'';
 const sizes=[[390,844],[844,390],[740,360],[915,412],[1440,900],[2560,1440]];
 const rows=[];
 if(capture)await mkdir(capture,{recursive:true});
 try{
  for(const [width,height] of sizes)for(const theme of ['night','garden'])for(const member of [true,false])for(const updates of [false,true]){
   // 390×844 세로 화면의 새 소식 겹침은 #1605에서 확인.
   if(width===390&&height===844&&updates)continue;
   const label=width+'x'+height+'-'+theme+'-'+(member?'member':'guest')+'-'+(updates?'news':'no-news');
   const {context,page}=await open({width,height,theme,scene:scenarios[0],member,fullCounts:true,updates});
   try{
    const before=await landscapeState(page);
    if(capture)await page.screenshot({path:path.join(capture,label+'-top.png')});
    let after=before;
    // 좁고 낮은 화면은 실제 터치 입력으로 내려간다. 문서 끝의 수치는 셸 좌표로 확인한다.
    if(width<=915&&height<=520){
     for(let i=0;i<5;i++){await swipeUp(page);after=await landscapeState(page);if(after.doc.top>=after.doc.height-after.doc.client-1&&after.lastVisible)break;}
    }else{
     await page.evaluate(()=>{const d=document.querySelector('#view').contentDocument;d.scrollingElement.scrollTop=d.scrollingElement.scrollHeight;});
     after=await landscapeState(page);
    }
    if(capture)await page.screenshot({path:path.join(capture,label+'-bottom.png')});
    const row={label,width,height,theme,member,updates,before,after};rows.push(row);
    console.log('#1601',JSON.stringify(row));
   }finally{await context.close();}
  }
  if(capture){const {writeFile}=await import('node:fs/promises');await writeFile(path.join(capture,'measurements.json'),JSON.stringify(rows,null,2));}
  for(const r of rows){
   const a=r.after;
   assert.equal(a.shellScroll,0,r.label+': 셸 스크롤 없음');
   assert.ok(a.shellHeight<=a.viewport.height+1,r.label+': 셸 높이 유지');
   assert.ok(a.doc.top>=a.doc.height-a.doc.client-1,r.label+': 안쪽 문서 끝까지 접근');
   assert.equal(a.allButtonsVisible,true,r.label+': 마지막 단추 포함 조작줄 표시');
   assert.equal(a.allNumbersVisible,true,r.label+': 숫자판 마지막 줄 포함 표시');
   assert.equal(a.bandOverlap,0,r.label+': 바닥 링크 겹침 0');
   assert.equal(a.noticeOverlap,0,r.label+': 새 소식 띠 겹침 0');
   if(r.width>=651&&r.height<=520){
    assert.ok(a.host.height<=a.host.client+1,r.label+': 궤도 안 별도 스크롤 없음');
    assert.equal(a.cardOverlap,0,r.label+': 마지막 위치 카드와 바닥 링크 겹침 0');
   }
  }
 }finally{await new Promise(ok=>server.close(ok));}
});


// #1605: 세로 첫 화면만 새 소식 유무에 따른 마지막 조작줄·숫자판을 확인한다.
test('#1605 첫 화면 세로 새 소식은 문서 끝 내용을 가리지 않는다',{timeout:240000,skip:!REQUIRE_TOUCH?'터치 화면 전용 시험은 별도 화면 검사에서 실행':false},async()=>{
 const server=await serve();globalThis._lt1284port=server.address().port;
 const capture=process.env.LT_1605_CAPTURE_DIR||'';
 const rows=[];
 if(capture)await mkdir(capture,{recursive:true});
 try{
  for(const [width,height] of [[390,844],[360,740]])for(const theme of ['night','garden'])for(const member of [true,false])for(const updates of [false,true]){
   const label=width+'x'+height+'-'+theme+'-'+(member?'member':'guest')+'-'+(updates?'news':'no-news');
   const {context,page}=await open({width,height,theme,scene:scenarios[0],member,fullCounts:true,updates});
   try{
    // 프레임과 궤도가 그려진 뒤 좌표를 잰다. 기존 시험의 대기 조건은 그대로 사용한다.
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const before=await landscapeState(page);
    const selected=capture&&width===390&&member&&updates;
    if(selected)await page.screenshot({path:path.join(capture,label+'-top.png')});
    let after=before;
    // 띠가 덮는 위치가 아니라 프레임 안쪽에서 실제 손가락 입력을 보낸다.
    const box=await page.locator('#view').boundingBox();
    let bottom=box.y+box.height-32;
    const centerX=box.x+box.width/2;
    if(before.notice&&bottom>=before.notice.top&&bottom<=before.notice.bottom&&centerX>=before.notice.left&&centerX<=before.notice.right)bottom=Math.max(box.y+33,before.notice.top-16);
    for(let i=0;i<5;i++){
     await swipe(page,{x:box.x+box.width/2,y:bottom},{x:box.x+box.width/2,y:box.y+32});
     after=await landscapeState(page);
     if(after.doc.top>=after.doc.height-after.doc.client-1)break;
    }
    if(selected)await page.screenshot({path:path.join(capture,label+'-bottom.png')});
    rows.push({label,width,height,theme,member,updates,before,after});
    console.log('#1605',JSON.stringify(rows.at(-1)));
   }finally{await context.close();}
  }
  if(capture){const {writeFile}=await import('node:fs/promises');await writeFile(path.join(capture,'measurements.json'),JSON.stringify(rows,null,2));}
  assert.equal(rows.length,16,'세로 화면 16조건');
  for(const r of rows){
   const a=r.after;
   assert.equal(a.shellScroll,0,r.label+': 셸 스크롤 없음');
   assert.ok(a.shellHeight<=a.viewport.height+1,r.label+': 셸 높이 유지');
   assert.ok(a.doc.top>=a.doc.height-a.doc.client-1,r.label+': 문서 끝까지 접근');
   assert.equal(a.allButtonsVisible,true,r.label+': 마지막 단추 포함 조작줄 표시');
   assert.equal(a.allNumbersVisible,true,r.label+': 숫자판 마지막 줄 포함 표시');
   assert.equal(a.bandOverlap,0,r.label+': 바닥 링크 겹침 0');
   assert.equal(a.noticeOverlap,0,r.label+': 새 소식 띠 겹침 0');
   const other=rows.find(o=>o.width===r.width&&o.height===r.height&&o.theme===r.theme&&o.member===r.member&&o.updates!==r.updates);
   assert.equal(a.frame.height,other.after.frame.height,r.label+': 새 소식과 프레임 높이 무관');
   assert.equal(a.app.height,other.after.app.height,r.label+': 새 소식과 궤도 높이 무관');
  }
 }finally{await new Promise(ok=>server.close(ok));}
});

// 셸이 새 순간을 알리면(treesSaved) 최근 카드는 제자리에서 바뀌고, 세로 카드 폭 규칙도 바뀐 순간을 따라야 한다.
test('#1284 최근 카드가 셸 갱신으로 세로 영상이 되면 세로 카드 폭(206px)을 따른다',{timeout:120000,skip:process.env.LT_1284_REQUIRE!=='1'?'브라우저 화면 전용 시험은 별도 화면 검사에서 실행':false},async()=>{
 const server=await serve();globalThis._lt1284port=server.address().port;
 try{
  const {context,page,frame}=await open({width:390,theme:'night',scene:scenarios[0]});
  try{
   await frame.locator('.recent-card').waitFor({timeout:15000});
   const extra=createTree({subject:'시험 트리',title:'쇼츠 순간',note:'시험용 순간',emotion:'설렘',date:'2026-11-25',url:'https://www.youtube.com/shorts/'+scenarios[1].video,mediaMetadata:{vertical:true}},'2026-11-26T11:00:00.000Z');
   await page.evaluate(moment=>{
    const trees=JSON.parse(JSON.stringify(window.LT41.trees));
    trees[0].moments.push(moment);
    window.LT41.trees=trees;
    document.getElementById('view').contentWindow.dispatchEvent(new MessageEvent('message',{origin:location.origin,source:window,data:{type:window.LT41_MSG.treesSaved}}));
   },extra.moments[0]);
   await frame.locator('.recent-media.vertical').waitFor({timeout:8000});
   const after=await frame.locator('#orbit').evaluate(el=>({width:el.shadowRoot.querySelector('.recent-card').getBoundingClientRect().width,portrait:el.hasAttribute('data-lt-home-portrait')}));
   assert.equal(after.portrait,true,'셸 갱신 뒤 세로 표시 규칙이 켜진다');
   assert.equal(after.width,Math.min(206,390-32),'셸 갱신 뒤 세로 카드 폭 206px');
  }finally{await context.close();}
 }finally{await new Promise(ok=>server.close(ok));}
});


// #2079: 입력 방식에 맞는 숫자 누름 영역과 세로 영상 주변의 빈 공간을 실제 화면에서 확인한다.
test('#2079 첫 화면 세로 카드와 입력 방식별 숫자 간격',{timeout:120000,skip:process.env.LT_1284_REQUIRE!=='1'?'브라우저 화면 전용 시험은 별도 화면 검사에서 실행':false},async()=>{
 const {closeAll,closeServer}=await import('./helpers/close-all.mjs');
 const server=await serve();globalThis._lt1284port=server.address().port;
 try{
  for(const [width,height,touch] of [[1920,1080,false],[1440,900,false],[390,844,true],[1440,1080,true]]){
   const {context,page,frame}=await open({width,height,theme:'night',scene:scenarios[1],fullCounts:true,touch});
   try{
    await frame.locator('.recent-media[data-recent-state=ready] .lt-video-thumb-backdrop').waitFor();
    const result=await page.evaluate(()=>{
     const f=document.querySelector('#view'),d=f.contentDocument,w=f.contentWindow,r=d.querySelector('#orbit').shadowRoot;
     const box=e=>e.getBoundingClientRect();
     const card=box(r.querySelector('.recent-card')),media=box(r.querySelector('.recent-media'));
     const rows=[...r.querySelectorAll('.home-count:not([hidden]) .home-count-item')].map(e=>{const b=box(e);return {x:b.x,y:b.y,right:b.right,bottom:b.bottom,w:b.width,h:b.height,label:box(e.querySelector('.home-count-name')).toJSON()};});
     const groups=[...r.querySelectorAll('.home-action-group')].map(g=>[...g.querySelectorAll('.home-count-item')].map(e=>box(e.querySelector('.home-count-name')).toJSON()));
     const intersects=(a,b)=>Math.min(a.right,b.right)-Math.max(a.x,b.x)>.5&&Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y)>.5;
     const overlaps=rows.flatMap((a,i)=>rows.slice(i+1).filter(b=>intersects(a,b))).length;
     const orbit=[...r.querySelectorAll('.card')].filter(e=>{const s=w.getComputedStyle(e);return s.visibility==='visible'&&s.display!=='none'&&Number(s.opacity)>.05&&intersects(card,box(e));}).length;
     return {coarse:w.matchMedia('(pointer:coarse)').matches,rows,gaps:groups.filter(g=>g.length===2).map(g=>g[1].top-g[0].bottom),overlaps,orbit,card:card.toJSON(),media:media.toJSON(),frameHeight:f.clientHeight};
    });
    const key=width+'x'+height+(touch?' 터치':' 마우스');
    assert.equal(result.coarse,touch,key+' 입력 방식');
    assert.equal(result.rows.length,6,key+' 숫자 여섯 항목');
    assert.ok(result.rows.every(r=>r.w>=(touch?44:24)&&r.h>=(touch?44:24)),key+' 누름 영역');
    assert.equal(result.overlaps,0,key+' 숫자 영역 겹침');
    if(!touch)assert.ok(result.gaps.every(g=>g>=8&&g<=12),key+' 글자 사이 8~12px(#2542 대표 결정)');
    assert.equal(result.orbit,0,key+' 세로 카드와 궤도 카드 겹침');
    assert.ok(Math.abs(result.media.width/result.media.height-5/8)<.02,key+' 영상 칸 5:8');
    assert.ok(result.media.height>(width===390?224:238.5),key+' 수정 전보다 높은 영상');
    assert.ok(result.card.top>=0&&result.card.bottom<=result.frameHeight,key+' 화면 안의 영상 카드');
    if(!touch||width===390)assert.ok(result.rows.every(r=>r.bottom<=result.frameHeight+.5),key+' 첫 화면 숫자 마지막 줄까지 표시');
    console.log('#2079 '+key+' '+JSON.stringify({minHeight:Math.min(...result.rows.map(r=>r.h)),gaps:result.gaps,overlaps:result.overlaps,orbit:result.orbit,media:[result.media.width,result.media.height],bottom:Math.max(...result.rows.map(r=>r.bottom)),frameHeight:result.frameHeight}));
   }finally{await closeAll(()=>context.close());}
  }
 }finally{await closeAll(()=>closeServer(server));}
});

// #2079: 낮은 가로 화면의 카드 하단과 숫자판 접근성을 함께 지킨다.
test('#2079 낮은 가로 화면의 세로 카드와 마지막 숫자 줄',{timeout:120000,skip:process.env.LT_1284_REQUIRE!=='1'?'브라우저 화면 전용 시험은 별도 화면 검사에서 실행':false},async()=>{
 const {closeAll,closeServer}=await import('./helpers/close-all.mjs');
 const server=await serve();globalThis._lt1284port=server.address().port;
 try{
  for(const theme of ['night','garden']){
   const {context,page,frame}=await open({width:844,height:390,theme,scene:scenarios[1],fullCounts:true,touch:true});
   try{
    await frame.locator('.recent-media[data-recent-state=ready] .lt-video-thumb-backdrop').waitFor();
    const got=await page.evaluate(()=>{
     const f=document.querySelector('#view'),d=f.contentDocument,r=d.querySelector('#orbit').shadowRoot;
     const media=r.querySelector('.recent-media').getBoundingClientRect(),card=r.querySelector('.recent-card').getBoundingClientRect();
     const rows=()=>[...r.querySelectorAll('.home-count-item')].map(e=>{const b=e.getBoundingClientRect();return {top:b.top,bottom:b.bottom,height:b.height}});
     const before=rows();d.scrollingElement.scrollTop=d.scrollingElement.scrollHeight;return {frameHeight:f.clientHeight,card:card.toJSON(),media:media.toJSON(),before,after:rows(),scroll:d.scrollingElement.scrollTop};
    });
    assert.ok(got.card.top>=0&&got.card.bottom<=got.frameHeight+.5,theme+' 첫 화면 안의 카드 '+JSON.stringify(got.card));
    assert.ok(got.media.height>=64&&got.media.height<=128,theme+' 화면 높이에 맞춘 영상');
    assert.equal(got.after.length,6,theme+' 숫자 여섯 개');
    assert.ok(got.after.every(x=>x.height>=44&&x.top>=0&&x.bottom<=got.frameHeight+.5),theme+' 마지막 숫자 줄 접근 '+JSON.stringify(got.after));
    console.log('#2079 LOW '+theme+' '+JSON.stringify(got));
   }finally{await closeAll(()=>context.close());}
  }
 }finally{await closeAll(()=>closeServer(server));}
});

// #3029: 로그인한 계정 첫 화면이 백지가 아니다 — 안쪽 문서(#view)의 그림자 뿌리(#orbit)에 요소·글자가 있고 최근 카드가 그려진다.
// (페르소나 회차가 안쪽 문서 body.innerText 만 읽어 0으로 보고 '빈 문서'로 적었던 자리를 숫자로 막는다.)
test('#3029 로그인 첫 화면: 390·1366 모두 안쪽 iframe 그림자 뿌리에 요소·글자가 있고 최근 카드가 보인다',{timeout:180000,skip:process.env.LT_1284_REQUIRE!=='1'?'브라우저 화면 전용 시험은 별도 화면 검사에서 실행':false},async()=>{
 const {closeAll,closeServer}=await import('./helpers/close-all.mjs');
 const server=await serve();globalThis._lt1284port=server.address().port;
 try{
  for(const width of [390,1366]){
   const {context,page}=await open({width,theme:'night',scene:scenarios[0],member:true});
   try{
    const got=await page.evaluate(()=>{
     const f=document.querySelector('#view'),d=f.contentDocument,orbit=d.querySelector('#orbit'),root=orbit?.shadowRoot;
     const vis=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>2&&r.height>2&&s.visibility!=='hidden'&&s.display!=='none'&&s.opacity!=='0'};
     const all=root?[...root.querySelectorAll('*')].filter(e=>e.tagName!=='STYLE'&&vis(e)):[];
     const texts=all.filter(e=>[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()));
     const fr=f.getBoundingClientRect();
     return {member:document.body.dataset.member,frame:[Math.round(fr.width),Math.round(fr.height)],els:all.length,texts:texts.length,sample:texts.slice(0,4).map(e=>e.textContent.replace(/\s+/g,' ').trim().slice(0,16)),card:!!root?.querySelector('.recent-card')};
    });
    assert.equal(got.member,'in',width+' 로그인 상태');
    assert.ok(got.frame[0]===width&&got.frame[1]>300,width+' 첫 화면 iframe 크기 '+JSON.stringify(got.frame));
    assert.ok(got.els>0,width+' 안쪽 iframe 그림자 뿌리 요소 > 0 ('+got.els+')');
    assert.ok(got.texts>0,width+' 안쪽 iframe 글자 > 0 ('+got.texts+') '+JSON.stringify(got.sample));
    assert.equal(got.card,true,width+' 최근 카드가 그려진다');
    console.log('#3029 FIRST '+width+' '+JSON.stringify(got));
   }finally{await closeAll(()=>context.close());}
  }
 }finally{await closeAll(()=>closeServer(server));}
});

// #3029: 첫 화면 예시 표시를 '러브트리 추천'으로 — ko 문구와 빈 기록 화면 단추 글자.
test('#3029 첫 화면 예시 표시는 러브트리 추천(ko 문구·빈 기록 단추 글자)',{timeout:120000,skip:process.env.LT_1284_REQUIRE!=='1'?'브라우저 화면 전용 시험은 별도 화면 검사에서 실행':false},async()=>{
 const {default:ko}=await import('../public/v41/i18n/ko.mjs');
 assert.equal(ko['home.demoSubject'],'러브트리 추천','예시 카드 주제 표시');
 assert.equal(ko['index.headingExample'],'러브트리 추천 순간','예시 목록 머리글');
 assert.equal(ko['home.exampleBrowse'],'러브트리 추천 둘러보기','빈 화면 둘러보기 단추');
 assert.equal(ko['home.exampleView'],'러브트리 추천 순간 감상','첫 화면 예시 감상 단추');
 assert.match(ko['empty.treeNoneBody'],/지금 보이는 카드는 러브트리 추천이에요/,'빈 기록 안내 한 줄');
 const {closeAll,closeServer}=await import('./helpers/close-all.mjs');
 const server=await serve();globalThis._lt1284port=server.address().port;
 try{
  const {context,page}=await open({width:390,theme:'night',scene:scenarios[0],member:false});
  try{
   const got=await page.evaluate(()=>({sample:document.getElementById('empty-sample')?.textContent.trim()||'',body:document.getElementById('empty')?.innerText||''}));
   assert.equal(got.sample,'러브트리 추천 둘러보기','빈 화면 단추 글자가 첫 화면 문구와 같다');
   assert.doesNotMatch(got.sample,/^예시 /,'옛 예시 문구가 남지 않는다');
  }finally{await closeAll(()=>context.close());}
 }finally{await closeAll(()=>closeServer(server));}
});
