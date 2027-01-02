import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, page, device } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';

const opts={skip: REQUIRE ? false : skip, timeout: 100000};
const labels=['영상 붙이고 [여기]','친구한테 보내기','링크는 한 번만','친구가 누르면 바로 나와','친구도 여기서 바로 붙여','내 화면에 저절로 떠','주고받으면 둘의 트리'];
const start=async t=>{const server=await startV5Server({root:SITE});const browser=await launchBrowser();t.after(async()=>{await browser.close();await server.close()});return {server,browser}};
const board=p=>p.locator('#arcade #panel');
const demo=p=>p.locator('#howRoom');
const until=(p,fn,arg)=>p.waitForFunction(fn,arg,{timeout:15000});
async function setup(browser,origin,{width,theme,calm,member=false}){
 const dev=await (member?device:page)(browser,origin,{width,theme});
 const {p,ctx}=dev;dev.guideAssets=[];p.on('request',r=>{const path=new URL(r.url()).pathname;if(path.includes('howroom51')||path.includes('/how2/'))dev.guideAssets.push(path)});
 await ctx.addInitScript(({theme,calm})=>{localStorage.setItem('lt72.theme',theme);localStorage.setItem('lt72.calm',calm?'1':'0')},{theme,calm});
 await dev.go('/v51/play');
 await until(p,()=>typeof Arcade==='object'&&typeof Packs51==='object');
 await p.locator('#plBody [data-game=talk]').click();
 // 회원은 들어갈 때 방을 만드는 요청이 나간다. 느린 곳에서도 그 요청이 끝난 뒤에 넘어간다
 const room=member?p.waitForResponse((r)=>r.request().method()==='POST'&&new URL(r.url()).pathname==='/api/v5/rooms',{timeout:20000}):null;
 await board(p).locator('.tkBox [data-k=bts]').click();
 await board(p).locator('.stTools').waitFor();
 if(room)await room;
 await p.waitForTimeout(700);
 if(await p.locator('#arcade .gtour .gskip').isVisible())await p.locator('#arcade .gtour .gskip').click();
 if(width<761)await board(p).locator('.more9').click();
 return dev;
}
async function open(d){
 const {p}=d;
 assert.deepEqual(d.guideAssets,[],'사용법을 누르기 전 새 시연 파일을 받지 않음');
 await board(p).locator('.howTo').click();
 await demo(p).waitFor({state:'visible',timeout:5000});
 assert.ok(d.guideAssets.some(path=>path.includes('howroom51')),String(d.guideAssets));
 assert.ok(d.guideAssets.some(path=>path.startsWith('/v5/how2/')&&path.endsWith('room.css')),String(d.guideAssets));
}
async function geometry(p){
 return p.evaluate(()=>{
  const d=document.querySelector('#howRoom'),r=d.querySelector('.h2host').shadowRoot;
  const vis=e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&!e.hidden;
  const boxes=[...r.querySelectorAll('button')].filter(vis).map(e=>({text:e.textContent.trim(),r:e.getBoundingClientRect()}));
  const bad=boxes.filter(({r})=>r.width<43.99||r.height<43.99||r.x<-.5||r.right>innerWidth+.5||r.y<-.5||r.bottom>innerHeight+.5).map(x=>({text:x.text,box:[x.r.x,x.r.y,x.r.width,x.r.height]}));
  const frames=[...r.querySelectorAll('iframe,video,audio')];
  const actual=document.querySelector('#arcade').shadowRoot.querySelector('.sc-film iframe');
  const phones=[...r.querySelectorAll('.qp')].filter(vis).map(e=>{const q=e.getBoundingClientRect();return [q.x,q.y,q.width,q.height]});
  return {bad,media:frames.length,actualHidden:!actual||getComputedStyle(actual).visibility==='hidden',phones:phones.length,anim:r.getAnimations().filter(a=>a.playState==='running').map(a=>({name:a.animationName||a.transitionProperty||'',c:a.effect?.target?.className||''})),local:[...r.querySelectorAll('img')].every(e=>e.getAttribute('src').startsWith('/v51/limone/play/')),scroll:d.scrollWidth-d.clientWidth};
 });
}
async function steps(p){
 for(const [i,label] of labels.entries()){
  assert.equal(await demo(p).locator('.hcap .tx').textContent(),label);
  assert.equal(await demo(p).locator('.h2').getAttribute('data-step'),String(i+1));
  await until(p,()=>[...document.querySelector('#howRoom .h2host').shadowRoot.querySelectorAll('img')].every(e=>e.complete&&e.naturalWidth>0));
  const g=await geometry(p);
  assert.deepEqual(g.bad,[]);assert.equal(g.media,0);assert.equal(g.actualHidden,true);assert.equal(g.phones,await p.evaluate(()=>innerWidth<700?1:2));assert.deepEqual(g.anim,[]);assert.equal(g.local,true);assert.equal(g.scroll<=1,true);
  await demo(p).getByRole('button',{name:'다음',exact:true}).click();
 }
 await demo(p).getByRole('button',{name:'내 걸로 만들기',exact:true}).waitFor();assert.deepEqual((await geometry(p)).bad,[]);
}
function requests(p){const events=[];p.on('request',r=>events.push({method:r.method(),path:new URL(r.url()).pathname,host:new URL(r.url()).hostname}));return events}
const writes=events=>events.filter(r=>r.method==='POST'||r.method==='PUT'||r.method==='PATCH'||r.method==='DELETE'||/youtube|googlevideo|ytimg/.test(r.host));
test('#3376 러비톡 두 사람 사용법: 정지 일곱 단계·다시 보기·다음·건너뛰기·회원의 방과 손님의 예시 보존',opts,async t=>{
 const {server,browser}=await start(t);
 for(const x of [{width:1366,theme:'light',member:false},{width:390,theme:'dark',member:true},{width:360,theme:'light',member:false}]){
  const d=await setup(browser,server.origin,{...x,calm:true});const {p}=d,before=p.url();
  const events=requests(p);const loadCount=await p.evaluate(()=>window.__yt.loads.length);
  await open(d);
  await steps(p);
  assert.deepEqual(writes(events),[],'시연 속 메시지는 보내지 않음');
  await demo(p).getByRole('button',{name:'다시 보기',exact:true}).click();
  assert.equal(await demo(p).locator('.h2').getAttribute('data-step'),'1');
  await steps(p);
  assert.deepEqual(writes(events),[]);
  assert.equal(await p.evaluate(()=>window.__yt.loads.length),loadCount,'새 재생 없음');
  await demo(p).getByRole('button',{name:'내 걸로 만들기',exact:true}).click();
  await demo(p).waitFor({state:'hidden'});
  assert.equal(p.url(),before);assert.equal(await board(p).locator('.stTools').isVisible(),true);
  assert.deepEqual(d.errors,[]);await d.ctx.close();
 }
});
test('#3376 러비톡 두 사람 사용법: 움직이는 일곱 걸음 35초와 끝의 선택·다른 놀이 안내 유지',opts,async t=>{
 const {server,browser}=await start(t);
 const devs=await Promise.all([{width:1366,theme:'dark'},{width:390,theme:'light'}].map(x=>setup(browser,server.origin,{...x,calm:false})));
 await Promise.all(devs.map(async d=>{
  const {p}=d,events=requests(p);
  await open(d);
  const begun=await p.evaluate(()=>performance.now());const loadCount=await p.evaluate(()=>window.__yt.loads.length);
  const seen=new Set();
  while(!(await demo(p).getByRole('button',{name:'다시 보기',exact:true}).isVisible())){
   const g=await geometry(p);assert.deepEqual(g.bad,[]);assert.equal(g.media,0);assert.equal(g.actualHidden,true);assert.equal(g.local,true);
   seen.add(await demo(p).locator('.h2').getAttribute('data-step'));
   await p.waitForTimeout(250);
   assert.ok(await p.evaluate(b=>performance.now()-b,begun)<42000,'35초 안에 시연이 끝남');
  }
  const elapsed=await p.evaluate(b=>performance.now()-b,begun);assert.deepEqual((await geometry(p)).bad,[]);
  assert.ok(elapsed>=33700&&elapsed<=38000,String(elapsed));
  assert.deepEqual([...seen],['1','2','3','4','5','6','7']);
  assert.deepEqual(writes(events),[]);assert.equal(await p.evaluate(()=>window.__yt.loads.length),loadCount);
  await demo(p).getByRole('button',{name:'다시 보기',exact:true}).click();
  assert.equal(await demo(p).locator('.h2').getAttribute('data-step'),'1');
  await demo(p).getByRole('button',{name:'건너뛰기',exact:true}).click();await demo(p).waitFor({state:'hidden'});
  assert.deepEqual(d.errors,[]);await d.ctx.close();
 }));
 const d=await page(browser,server.origin,{width:1366,theme:'light'});await d.go('/v51/door?play=laugh');await d.p.locator('#arcade .gtour').waitFor();const how=board(d.p).locator('.howTo');
 if(await d.p.locator('#arcade .gtour .gskip').isVisible())await d.p.locator('#arcade .gtour .gskip').click();
 await how.click();await d.p.locator('#arcade .gtour').waitFor();assert.equal(await demo(d.p).count(),0);await d.ctx.close();
});
