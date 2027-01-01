import test from 'node:test';
import assert from 'node:assert/strict';
import { start, phone, until, pocketSave, pocketOpen, one, POCKET_MOMENTS, opts } from './helpers/v51-pocket.mjs';

const SHAPES=['index','statue','wall'];
const WORDS=['이 화면 배우기','덕질친구에게 묻기','설정','사용법'];
const pal='#treeShape>.palLayer .palBody';
const menu='#treeShape>.palLayer .palMenu';
const shown=p=>p.evaluate(()=>{const l=document.querySelector('#treeShape>.palLayer'),b=l?.querySelector('.palBody');return !!l&&!!b&&l.checkVisibility({visibilityProperty:true,opacityProperty:true})&&b.checkVisibility({visibilityProperty:true,opacityProperty:true})&&!l.hidden});
const idle=async p=>{await until(p,()=>!TreePage.on&&!document.getElementById('treePage').classList.contains('pkOn'));};
const palReady=(p,timeout=15000)=>p.waitForFunction(()=>{const l=document.querySelector('#treeShape>.palLayer'),b=l?.querySelector('.palBody');return l?.checkVisibility({visibilityProperty:true,opacityProperty:true})&&b?.checkVisibility({visibilityProperty:true,opacityProperty:true})&&getComputedStyle(b.closest('.palMe')).opacity==='1'},null,{timeout});
const set=async(p,theme)=>p.evaluate(theme=>{localStorage.setItem('lt72.theme',theme);localStorage.setItem('lt72.calm','1');localStorage.setItem('lt72.auto','0');localStorage.setItem('lt72.how.all','1');localStorage.setItem('lt72.pal2.demo','1');},theme);
async function openPal(p){
 const b=p.locator(pal);
 const old=await p.evaluate(()=>{const t=document.querySelector('#treeShape .palTalk');return t&&!t.hidden&&!t.classList.contains('wink')});
 if(old){await b.click();await until(p,()=>document.querySelector('#treeShape .palTalk')?.hidden)}
 await b.click();
 await p.locator(menu).waitFor({state:'visible',timeout:5000});
 assert.deepEqual(await p.locator(menu+' button').allTextContents(),WORDS);
}
const fit=p=>p.evaluate(()=>{
 const e=document.querySelector('#treeShape>.palLayer .palBody'),l=e?.closest('.palLayer'),r=e?.getBoundingClientRect(),a=l?.getBoundingClientRect(); if(!r||!a)return [0,0];
 const x=r.left+r.width/2,top=Math.max(0,r.top,a.top),bot=Math.min(innerHeight,r.bottom,a.bottom),y=(top+bot)/2,hit=(x,y)=>{const n=document.elementFromPoint(x,y);return n===e||e.contains(n)};
 let vm=0,hm=0,v=0,h=0;for(let yy=Math.ceil(top);yy<bot;yy++){v=hit(x,yy)?v+1:0;vm=Math.max(vm,v)}for(let xx=Math.ceil(Math.max(0,r.left,a.left));xx<Math.min(innerWidth,r.right,a.right);xx++){h=hit(xx,y)?h+1:0;hm=Math.max(hm,h)}return [hm,vm]
});
const watch=(p)=>p.evaluate(()=>{
 const report={bad:[],count:0},all=(root)=>{const a=[...root.querySelectorAll('iframe')];for(const n of root.querySelectorAll('*'))if(n.shadowRoot)a.push(...all(n.shadowRoot));return a;},v=n=>n.checkVisibility({visibilityProperty:true,opacityProperty:true}),cross=(a,b)=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1;
 window.__palReturn={report,done:false};const tick=()=>{if(window.__palReturn.done)return;const frames=all(document).filter(n=>v(n)&&n.getBoundingClientRect().width>=100);const controls=[...document.querySelectorAll('#treeShape>.palLayer .palMe,#treeShape>.palLayer .palTalk')].filter(v);if(frames.length){report.count++;for(const a of controls)for(const f of frames)if(cross(a.getBoundingClientRect(),f.getBoundingClientRect()))report.bad.push(a.className)}requestAnimationFrame(tick)};requestAnimationFrame(tick)
});
const endWatch=p=>p.evaluate(()=>{window.__palReturn.done=true;return window.__palReturn.report});
for(const [width,height] of [[390,844],[360,740]])for(const theme of ['light','dark'])test('#3376 휴대폰 회전 카드 · 기억조각상 · 영상 벽은 영상을 끄면 안내 친구가 돌아온다 '+width+' '+theme,opts(150000),async t=>{
 const {browser,server}=await start(t),dev=await phone(browser,server,[width,height]),{p}=dev;
 await dev.go('/v51/');await set(p,theme);
 const restored=[];
 for(const [i,skin] of SHAPES.entries()){
   await dev.go('/v51/');const key=await pocketSave(p,POCKET_MOMENTS(3,{k:'palreturn'+width+theme+i,tall:i%2===1}),skin,skin+' '+theme);
   await pocketOpen(dev,key);await idle(p);await palReady(p);
   const [w,h]=await fit(p);assert.ok(w>=44&&h>=44,skin+' 실제 누름 '+w+'×'+h);
   await openPal(p);await p.locator(pal).click();await until(p,()=>document.querySelector('#treeShape .palTalk')?.hidden);
   await watch(p);await p.locator('#pkBar [data-k=go]').click();
   await until(p,()=>TreePage.playing&&document.getElementById('pkCard').classList.contains('lit'));
   assert.equal(await shown(p),false,skin+' 재생 중에는 숨는다');
   await one(p,skin+' 재생');await p.locator('#pkPal').click();await p.locator('#pkPop:not([hidden]) nav').waitFor();
   assert.deepEqual(await p.locator('#pkPop nav button').allTextContents(),WORDS,skin+' 재생 중 대체 메뉴');
   // 안내/질문 메뉴로 가는 버튼은 여는 데까지만 눌러 본다. 질문은 보내지 않는다.
   if(i===0){await p.locator('#pkPop nav button').filter({hasText:'덕질친구에게 묻기'}).click();await p.locator('#askInput').waitFor();await p.evaluate(()=>Ask51.close());}
   else await p.locator('#pkPal').click();
   await until(p,()=>TreePage.playing);await one(p,skin+' 메뉴 닫은 뒤');
   const scan=await endWatch(p);assert.ok(scan.count>0);assert.deepEqual(scan.bad,[],skin+' 재생기 위 친구·말풍선 없음');
   await p.locator('#pkBar [data-k=shut]').click();await idle(p);
   // 그림을 다시 그린 뒤 실제 친구가 돌아오는지 각각 센다.
   const ok=await palReady(p,5000).then(()=>true,()=>false);restored.push([skin,ok]);
   if(ok){await openPal(p);const [a,b]=await fit(p);assert.ok(a>=44&&b>=44,skin+' 복귀 누름 '+a+'×'+b);
     if(i===0){await p.locator(menu+' button').nth(1).click();await p.locator('#askInput').waitFor();await p.evaluate(()=>Ask51.close());await openPal(p);await p.locator(menu+' button').nth(0).click();await until(p,()=>!!globalThis.Learn51?.on);await p.evaluate(()=>Learn51.close());}
     else {await p.locator(pal).click();await until(p,()=>document.querySelector('#treeShape .palTalk')?.hidden);}
     await watch(p);await p.locator('#pkBar [data-k=go]').click();await until(p,()=>TreePage.playing&&document.getElementById('pkCard').classList.contains('lit'));assert.equal(await shown(p),false,JSON.stringify(await p.evaluate(()=>[TreePage.on,TreePage.playing,document.getElementById('treePage').className,document.getElementById('treeShape').dataset.shape,document.getElementById('pkCard').className,document.getElementById('pkCard').hidden])));await one(p,skin+' replay');const replay=await endWatch(p);assert.ok(replay.count>0);assert.deepEqual(replay.bad,[]);
   }
 }
 assert.deepEqual(restored,SHAPES.map(x=>[x,true]),'재생 종료 뒤 세 모양 안내 친구 복귀');
 assert.deepEqual(dev.errors,[]);await dev.ctx.close();
});
test('#3376 휴대폰 모양을 바꾸어도 안내 친구가 있고 별도 크게 보기·속마음 쓰기에는 나타나지 않는다',opts(120000),async t=>{
 const {browser,server}=await start(t),dev=await phone(browser,server),{p}=dev;
 await dev.go('/v51/');await set(p,'light');
 const key=await pocketSave(p,POCKET_MOMENTS(3,{k:'palreturnchange'}),'mind');await pocketOpen(dev,key);
 for(const skin of SHAPES){
   const label=await p.evaluate(s=>SHAPES[s].name,skin);
   await p.locator('#pkBar [data-k=shape]').click();await p.locator('#shapeMenu button').filter({hasText:label}).first().click();
   await until(p,s=>document.getElementById('treeShape').dataset.shape===s,skin);await idle(p);await palReady(p);await openPal(p);await p.locator(pal).click();
 }
 // 다른 모양/영상을 손대지 않고 속마음 화면만 열었다 닫는다.
 await p.locator('#pkBar [data-k=memo]').click();await until(p,()=>document.getElementById('treePage').classList.contains('pocket'));assert.equal(await shown(p),false);
 await p.keyboard.press('Escape');await idle(p);await palReady(p);
 await p.locator('#pkBar [data-k=full]').click();await until(p,()=>document.getElementById('treePage').classList.contains('pkFull'));assert.equal(await shown(p),false);
 await p.locator('#pkBar [data-k=shut]').click();await until(p,()=>!document.getElementById('treePage').classList.contains('pkFull'));await one(p,'별도 크게 보기 나옴');
 assert.deepEqual(dev.errors,[]);await dev.ctx.close();
});
