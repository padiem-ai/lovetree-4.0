// #3135 — 대문 전용 관찰. 빌드한 파일과 시험용 자료만 사용한다.
import { fixture, offlineBrowser } from '../tools/v51-speed.mjs';
import { appendFileSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const [, , root, mode, file, list='guest:390,guest:1366,member:390,member:1366', times='1'] = process.argv;
const clean = path => path.replace(/\/_[0-9a-f]{8}\./g,'/');
const boxes=['easyShow','chanShow','vipShow','eyeShow','followShow','cardShow','moveShow','tour','playGrid','shapeGrid'];
function marks(ids){
 if(self!==top)return;
 performance.setResourceTimingBufferSize(3000);
 const m=window.__doorTimes={opens:0};
 const mark=k=>{m[k]??=Math.round(performance.now())};
 const visible=e=>{
  if(!e||!e.checkVisibility({opacityProperty:true,visibilityProperty:true}))return false;
  const r=e.getBoundingClientRect();return r.width>1&&r.height>1&&r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth;
 };
 const up=()=>{if(document.documentElement?.classList.contains('up'))mark('up')};
 const obs=new MutationObserver(()=>{up();if(m.up)obs.disconnect()});obs.observe(document,{subtree:true,attributeFilter:['class']});
 addEventListener('click',e=>{if(e.isTrusted&&e.composedPath().some(x=>x.matches?.('#first button')))mark('hit')},true);
 const frame=()=>{
  const h=document.getElementById('door'),r=h?.shadowRoot;
  if(r){
   const b=r.querySelector('#first button'),t=r.querySelector('#hello h1');
   if(t&&b){
    mark('html');if(visible(t)&&t.innerText.trim())mark('title');
    if(visible(b)&&b.innerText.trim()){
     mark('button');const box=b.getBoundingClientRect(),x=box.x+box.width/2,y=box.y+box.height/2;
     if(!m.press&&m.title&&visible(t)&&!b.disabled&&document.elementFromPoint(x,y)===h&&b.contains(r.elementFromPoint(x,y))&&typeof b.form.onsubmit==='function'){
      m.x=x;m.y=y;mark('press');
     }
    }
   }
   if(m.title&&m.button&&!m.seen)requestAnimationFrame(()=>mark('seen'));
   if(!m.lower&&m.title){
    m.wait=ids.filter(k=>{const el=r.getElementById(k);return !el||el.classList.contains('wait')||!(el.childElementCount||el.shadowRoot?.childElementCount)});
    if(!m.wait.length)mark('lower');
   }
  }
  const composer=document.querySelector('#composer:not([hidden])');
  if(composer&&visible(document.querySelector('#composer #close'))){if(!m.open)m.opens++;mark('open')}
  if(!m.stop)requestAnimationFrame(frame);
 };requestAnimationFrame(frame);
}
async function trial(b,site,role,width,round){
 const mobile=width===390,c=await b.newContext({viewport:{width,height:mobile?844:900},isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce',locale:'ko-KR',serviceWorkers:'block'});
 try{
  if(role==='member')assert.equal((await c.request.get(site.origin+'/auth/login',{maxRedirects:0})).status(),302);
  assert.equal((await c.request.get(site.origin+'/api/account')).status(),role==='member'?200:401);
  const p=await c.newPage(),cdp=await c.newCDPSession(p),errors=[];
  p.on('pageerror',e=>errors.push(e.name));
  const src=u=>u?.startsWith(site.origin+'/')?clean(new URL(u).pathname).replace(/\/[A-Za-z0-9_-]{22,}(?=\/|$)/g,'/item'):'';
  const causes=new Map();
  await cdp.send('Network.enable');
  cdp.on('Network.requestWillBeSent',({request,initiator})=>{
   const path=src(request.url);if(!path)return;
   const caller=src(initiator.url)||initiator.stack?.callFrames.map(f=>src(f.url)).find(Boolean)||initiator.type;
   if(!causes.has(path))causes.set(path,[]);causes.get(path).push(caller);
  });
  await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:100,downloadThroughput:625000,uploadThroughput:125000,connectionType:'cellular4g'});
  await p.addInitScript(marks,boxes);
  if(mode==='coverage')await startCoverage(p);
  if(mode==='hold')await p.route(/\/games\/laugh\/(?:_\w+\.)?index\.js/,async r=>{
   await p.evaluate(()=>{window.__doorTimes.block=Math.round(performance.now())});
   await p.waitForTimeout(3500);
   await p.evaluate(()=>{const m=window.__doorTimes;m.held={up:!!m.up,title:!!m.title,submit:!!m.press};m.release=Math.round(performance.now())});
   await r.continue();
  });
  await p.goto(site.origin+'/v51/',{waitUntil:'commit',timeout:60000});
  const result={role,width,round};
  if(mode==='lower'){
   result.scroll=await scroll(cdp);
  }else if(mode==='still'){
   // 화면을 조회하는 동작을 사용자의 누름으로 보지 않도록 한다.
   const {result:status}=await cdp.send('Runtime.evaluate',{
    expression:`new Promise(resolve=>{
     const sample=()=>{
      const m=window.__doorTimes;
      if(m?.lower||m?.press&&performance.now()-m.press>=12000||performance.now()>30000){
       resolve({pressed:m?.press,active:navigator.userActivation.hasBeenActive,top:document.getElementById('door')?.scrollTop});
      }else requestAnimationFrame(sample)
     };
     sample()
    })`,awaitPromise:true,returnByValue:true,userGesture:false
   });
   assert.ok(status.value.pressed);
   assert.equal(status.value.active,false);
   assert.equal(status.value.top,0);
  }else{
   await p.waitForFunction(()=>window.__doorTimes?.press,null,{timeout:30000});
  }
  if(mode==='games'){
   await p.waitForFunction(()=>window.__doorTimes.seen);
   const button=p.locator('#menu [data-do=games]:visible');
   const r=await button.boundingBox();assert.ok(r);
   const before=await p.evaluate(()=>{
    const m=window.__doorTimes;
    const mark=k=>{m[k]??=Math.round(performance.now())};
    const visible=el=>{
     if(!el?.checkVisibility({opacityProperty:true,visibilityProperty:true}))return false;
     const b=el.getBoundingClientRect();
     return b.width>0&&b.height>0&&b.top>=0&&b.bottom<=innerHeight&&b.right>0&&b.left<innerWidth;
    };
    const sample=()=>{
     if(location.pathname==='/v51/play'&&visible(document.getElementById('plays'))){
      mark('page');
      const wait=document.querySelector('#plays [role=status]');
      if(visible(wait)&&wait.innerText.trim())mark('loading');
      if(visible(document.querySelector('#plBody button')))mark('list');
     }
     if(!m.list)requestAnimationFrame(sample);
    };
    document.querySelector('#menu [data-do=games]').addEventListener('click',e=>{
     if(!e.isTrusted)return;
     mark('gameHit');requestAnimationFrame(sample);
    },{capture:true,once:true});
    return history.length;
   });
   const x=r.x+r.width/2,y=r.y+r.height/2;
   if(mobile)await p.touchscreen.tap(x,y);else await p.mouse.click(x,y);
   await p.waitForFunction(()=>window.__doorTimes.list,null,{timeout:20000});
   assert.equal(await p.evaluate(()=>history.length),before+1);
   const g=await p.evaluate(()=>window.__doorTimes);
   assert.ok(g.gameHit>=g.seen&&g.list>=g.gameHit);
   result.response=g.loading==null?null:g.loading-g.gameHit;
   result.toList=g.list-g.gameHit;
  }
  if(mode==='press'){
   const m=await p.evaluate(()=>window.__doorTimes);
   await p.waitForFunction(()=>window.__doorTimes.seen);
   if(mobile)await p.touchscreen.tap(m.x,m.y);else await p.mouse.click(m.x,m.y);
   await p.waitForFunction(()=>window.__doorTimes?.open,null,{timeout:12000}).catch(async()=>{throw Error(JSON.stringify(await p.evaluate(()=>[window.__doorTimes,document.querySelector('dialog[open]')?.id,document.querySelector('#composer')?.hidden,!!Composer.on]))) });
  }else if(mode==='coverage')result.usage=await coverage(p,src);
  else if(mode==='hold')await p.waitForFunction(()=>window.__doorTimes.release);
  await p.waitForFunction(()=>window.__doorTimes.seen);
  const record=await p.evaluate(()=>{
   const m=window.__doorTimes;m.stop=true;
   const entries=[performance.getEntriesByType('navigation')[0],...performance.getEntriesByType('resource')];
   return {marks:m, fcp:performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
    resources:entries.filter(x=>x.name.startsWith(location.origin+'/')&&x.transferSize>0).map(e=>[e.name,Math.round(e.startTime),Math.round(e.responseEnd),e.encodedBodySize,e.initiatorType])};
  });
  const {marks:me,resources,fcp}=record;
  if(mode==='press')assert.ok(me.hit&&me.open>=me.hit);
  if(mode==='hold')assert.ok(me.held);
  if(mode==='lower'&&!me.lower)result.missing=me.wait;
  const paid=resources.filter(([,s,e])=>e<=me.press);
  result.bytes=paid.reduce((n,e)=>n+e[3],0);result.requests=paid.length;
  const games=resources.filter(([u])=>u.includes('/games/'));result.gameStart=games.length?Math.min(...games.map(e=>e[1])):null;
  if(me.open)result.delay=me.open-me.hit;
  if(mode==='still'||mode==='lower'){
   result.music=resources.filter(([u])=>u.includes('/v51/music/')).length;
   result.demoStart=Math.min(...resources.filter(([u])=>/door-(easy|chan|tour|plays|move|card)\.js/.test(u)).map(x=>x[1]));
  }
  if(mode==='coverage'||mode==='hold')result.entries=resources.filter(([,s,end])=>end<=me.press).map(([url,s,e,bytes,type])=>{
   const path=src(url);return {path,s,e,bytes,from:causes.get(path)?.shift()||type};
  });
  assert.deepEqual(errors,[]);
  return {...result,...me,fcp};
 }finally{await c.close()}
}
// 맨 위가 한 번 그려진 뒤, 다음 칸부터 약 100ms에 한 칸씩 이동한다.
async function scroll(cdp){
 const measure=async ids=>{
  const limit=performance.now()+30000;
  while(!window.__doorTimes?.seen){
   if(performance.now()>limit)throw Error('제목과 담기 단추가 보이지 않습니다');
   await new Promise(ok=>requestAnimationFrame(ok))
  }
  const h=document.getElementById('door'),r=h.shadowRoot,m=window.__doorTimes;
  const frame=()=>new Promise(ok=>requestAnimationFrame(ok)),start=performance.now();
  const at=el=>el.getBoundingClientRect().top-h.getBoundingClientRect().top;
  const slot=id=>r.getElementById(id)||(id==='shapeGrid'&&r.querySelector('.shapeSpace'));
  const section=ids.map(id=>slot(id).closest('section'));
  const init=section.map(el=>Math.round(at(el)+h.scrollTop));
  let blank=0,unfilled=0,first=0,drift=0,anchor,last,prev;
  const sample=()=>{
   const now=performance.now(),bottom=innerHeight,mid=(bottom+h.getBoundingClientRect().top)/2;
   const rect=e=>e.getBoundingClientRect();
   const shown=e=>rect(e).bottom>rect(h).top&&rect(e).top<bottom&&rect(e).width>0&&e.checkVisibility({opacityProperty:true,visibilityProperty:true});
   const waiting=ids.some(k=>{const el=slot(k);return m.wait?.includes(k)&&rect(el).top<mid&&rect(el).bottom>mid});
   const gallery=slot('shapeGrid')?.shadowRoot;
   const drawn=[...gallery?.querySelectorAll('.view.ready,.galMore')||[]].some(shown);
   const content=[...r.querySelectorAll('h1,h2,h3,.oneSay,.tools button,.pile,.foot9,.credit11 li')].some(shown)||drawn||
    ids.some(k=>k!=='shapeGrid'&&!m.wait?.includes(k)&&shown(r.getElementById(k)));
   if(prev){if(!prev.content)blank+=now-prev.now;if(prev.waiting)unfilled+=now-prev.now}
   if(!first&&m.lower)first=now;
   prev={content,waiting,now};
  };
  for(const el of section){h.scrollBy({top:at(el),behavior:'instant'});
   const until=performance.now()+100;do{await frame();sample()}while(performance.now()<until)}
  // 고정한 것은 스크롤 값이 아니라 보고 있던 칸의 화면상 위치다.
  last=section.at(-1);anchor=at(last);
  while(performance.now()-start<18000){
   await frame();sample();drift=Math.max(drift,Math.abs(at(last)-anchor));
   if(first&&performance.now()-first>500)break;
  }
  return {active:navigator.userActivation.hasBeenActive,blank:Math.round(blank),unfilled:Math.round(unfilled),drift:Math.round(drift*10)/10,init,
   final:section.map(el=>Math.round(at(el)+h.scrollTop)),elapsed:Math.round(performance.now()-start)};
 };
 const {result,exceptionDetails}=await cdp.send('Runtime.evaluate',{
  expression:`(${measure})(${JSON.stringify(boxes)})`,userGesture:false,returnByValue:true,awaitPromise:true
 });
 assert.ok(!exceptionDetails,exceptionDetails?.text);
 assert.equal(result.value.active,false);
 return result.value;
}
const coverageSessions=new WeakMap();
async function startCoverage(p){
 const s=await p.context().newCDPSession(p),sheets=new Map();coverageSessions.set(p,{s,sheets});
 s.on('CSS.styleSheetAdded',({header})=>{if(header.origin==='regular')sheets.set(header.styleSheetId,header)});
 await s.send('DOM.enable');await s.send('CSS.enable');await s.send('CSS.startRuleUsageTracking');
 await p.coverage.startJSCoverage({resetOnNavigation:false,reportAnonymousScripts:false});
}
function span(intervals){let right=0,used=0;for(const [l,r] of intervals.sort((a,b)=>a[0]-b[0])){used+=Math.max(0,r-Math.max(l,right));right=Math.max(r,right)}return used}
async function coverage(p,src){
 const {s,sheets}=coverageSessions.get(p);
 const [{ruleUsage},scripts]=await Promise.all([s.send('CSS.stopRuleUsageTracking'),p.coverage.stopJSCoverage()]);
 const used={};
 for(const {url,source,functions} of scripts){
  const key=src(url);if(!key||!source||!(/\.m?js$/.test(key)))continue;
  const arr=new Uint8Array(source.length);
  const ranges=functions.flatMap(x=>x.ranges).sort((a,b)=>(b.endOffset-b.startOffset)-(a.endOffset-a.startOffset));
  for(const r of ranges)arr.fill(r.count>0?1:0,r.startOffset,r.endOffset);
  used[key]=[arr.reduce((a,b)=>a+b,0),source.length];
 }
 const css={};
 const paths=await p.evaluate(()=>performance.getEntriesByType('resource').map(e=>e.name).filter(u=>u.startsWith(location.origin+'/')&&new URL(u).pathname.endsWith('.css')));
 for(const url of paths){const key=src(url);if(css[key])continue;const pathname=new URL(url).pathname;
  if(!/^\/[\w.\/-]+\.css$/.test(pathname)||pathname.includes('..'))continue;
  css[key]={text:readFileSync(join(root,pathname),'utf8'),ranges:[],found:false};
 }
 for(const [styleSheetId,header]of sheets){
  const raw=await s.send('CSS.getStyleSheetText',{styleSheetId}).then(r=>r.text,()=>null);if(!raw)continue;
  const ranges=ruleUsage.filter(e=>e.styleSheetId===styleSheetId&&e.used);
  for(const [key,item] of Object.entries(css)){
   const at=raw.indexOf(item.text);if(at<0)continue;
   item.found=true;
   for(const r of ranges){const a=Math.max(0,r.startOffset-at),b=Math.min(item.text.length,r.endOffset-at);if(a<b)item.ranges.push([a,b])}
  }
 }
 for(const [key,o] of Object.entries(css))if(o.found)used[key]=[span(o.ranges),o.text.length];
 return used;
}
writeFileSync(file,'',{flag:'wx'});
const b=await offlineBrowser();
try{
 for(const part of list.split(',')){
  const [role,width]=part.split(':');const site=await fixture(root);
  try{for(let i=1;i<=Number(times);i++){
   const item=await trial(b,site,role,Number(width),i);
   appendFileSync(file,JSON.stringify(item)+'\n');
   const {usage,entries,...small}=item;
   console.log(JSON.stringify({...small,files:entries?.length,coverage:Object.keys(usage||{}).length}));
  }}finally{await site.close()}
 }
}finally{await b.close()}
