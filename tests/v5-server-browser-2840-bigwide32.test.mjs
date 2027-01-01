// 디자인 11판의 컴퓨터 전체 보기: 모양의 아래 줄과 큰 판의 너비(#3376).
import test from 'node:test';
import assert from 'node:assert/strict';
import {device,Down} from './helpers/v5-server-2840.mjs';
import {settle} from './helpers/v5-steady-2840.mjs';
import {opts,start,until} from './helpers/v51-pocket.mjs';
import {MOMENTS31,memoOpen} from './helpers/v51-phone31.mjs';
import {open51,press51} from './helpers/v5-server-2840-tree.mjs';

const setup=async(browser,server,w)=>{const d=await device(browser,server.origin,{width:w});await d.p.setViewportSize({width:w,height:w===1920?1080:900});return d};
const save=async(d,skin)=>d.p.evaluate(async({skin,ms})=>(await account.save({name:'전체 보기 '+skin,skin,moments:ms})).key,{skin,ms:MOMENTS31('bigview').map(m=>({...m,start:2,end:90}))});
const open=async(d,skin)=>{await open51(d,await save(d,skin));await until(d.p,skin=>document.getElementById('treeShape').dataset.shape===skin,skin);await press51(d.p,'#seeBig');await until(d.p,()=>document.getElementById('treePage').matches('.held,.bigStage'))};
const boxes=p=>p.evaluate(()=>{const box=e=>{if(!e||!e.checkVisibility())return null;const {x,y,width,height}=e.getBoundingClientRect();return {x,y,w:width,h:height,bottom:y+height}};const q=s=>document.querySelector(s);return {shape:box(q('#treeShape')),row:box(q('#seeRow')),bar:box(q('#bigBar')),text:box(q('#bigBar textarea')),cells:box(q('#treeShape .cells')),page:box(q('#treePage')),top:box(q('#treeTop')),memo:q('#bigBar textarea').value,disabled:q('#seeGauge').disabled}});
const close=async p=>{await p.locator('#seeBig').focus();await p.keyboard.press('Escape');await until(p,()=>!document.getElementById('treePage').matches('.held,.bigStage')&&!history.state?.big)};
const L=(p,s)=>p.locator('#treeShape').locator(s);

test('#3376 컴퓨터 전체 보기: 회전 카드·기억조각상·영상 벽의 아래 일수와 속마음 줄을 두며 같은 순간으로 돌아온다',opts(120000),async t=>{
 const {server,browser}=await start(t);
 for(const w of [1366,1920]){
  const d=await setup(browser,server,w),{p}=d;
  for(const id of ['index','statue','wall']){
   await open(d,id);
   const b=await boxes(p);
   assert.ok(b.bar&&b.row&&b.text,id+' 전체 보기 아래 줄');
   assert.ok(b.shape.bottom<=b.row.y+1&&b.row.bottom<=b.bar.y+1,id+' 영상과 모양을 덮지 않는다');
   assert.equal(b.disabled,true,id+' 전체 보기 일수 줄은 읽기만 한다');
   assert.equal(b.memo,'여기서 처음 빠졌다',id+' 내 속마음');
   assert.ok(b.shape.y>=(w===1366?110:130)&&b.bar.bottom<=innerHeightFallback(w));
   await p.locator('#seeBig').focus();await p.keyboard.press('ArrowRight');await until(p,()=>TreePage.at===1);
   await p.keyboard.press('ArrowLeft');await until(p,()=>TreePage.at===0);
   if(id==='index'){
     if(!await p.evaluate(()=>TreePage.playing))await p.evaluate(()=>TreePage.play(TreePage.now.momentKey,true));
     await until(p,()=>TreePage.playing);
     await until(p,()=>window.__yt?.players?.some(x=>!x.destroyed&&x.iframe.isConnected&&x.iframe.checkVisibility()&&x.iframe.getBoundingClientRect().height>=200));
     await settle(p,()=>{const f=window.__yt?.players?.find(x=>!x.destroyed&&x.iframe.isConnected&&x.iframe.checkVisibility()&&x.iframe.getBoundingClientRect().height>=200)?.iframe;if(!f)return null;const r=f.getBoundingClientRect();return [r.x,r.y,r.width,r.height]},null,{label:'전체 보기 영상 자리'});
     const before=await p.evaluate(()=>{const f=window.__yt.players.find(x=>!x.destroyed&&x.iframe.isConnected&&x.iframe.checkVisibility()&&x.iframe.getBoundingClientRect().height>=200).iframe.getBoundingClientRect();return {key:TreePage.now.momentKey,time:TreePage.time,w:f.width,h:f.height,bottom:f.bottom}});
     assert.ok(before.w>=200&&before.h>=200&&before.bottom<=(await boxes(p)).row.y+1,'재생기는 아래 줄을 덮지 않는다 '+JSON.stringify({before,row:(await boxes(p)).row}));
     await close(p);await until(p,()=>TreePage.playing);
     const after=await p.evaluate(()=>({key:TreePage.now.momentKey,time:TreePage.time}));assert.equal(after.key,before.key);assert.ok(after.time>=before.time-1,'같은 영상 위치에서 이어 보기');
   }else{const key=await p.evaluate(()=>TreePage.now.momentKey);await close(p);assert.equal(await p.evaluate(()=>TreePage.now.momentKey),key)}
  }
  assert.deepEqual(d.errors,[]);await d.ctx.close();
 }
});
const innerHeightFallback=w=>w===1920?1080:900;

test('#3376 컴퓨터 전체 보기: 서른 칸은 넓어져도 가운데 1500px, 그림책은 큰 종이에서 글을 고치고 같은 순간을 잇는다',opts(120000),async t=>{
 const {server,browser}=await start(t);
 for(const w of [1366,1920]){
  const d=await setup(browser,server,w),{p}=d;await open(d,'cells');const b=await boxes(p);
  assert.ok(b.cells&&b.cells.w<=1501,'가운데 서른 칸의 너비');
  assert.ok(Math.abs(b.cells.x+b.cells.w/2-w/2)<=1,'가운데에 놓인다');
  if(w===1920)assert.equal(Math.round(b.page.y),76,'머리줄 76px 아래');
  await close(p);await open(d,'book');await L(p,'.volume .pad').first().waitFor();
  assert.equal(await p.locator('#bigBar textarea').isVisible(),false,'책에 속마음 칸이 있어 아래 입력 칸은 숨긴다');
  await L(p,'.volume .pad [data-pen]:visible').first().click();
  const field=p.locator('#memoPad textarea');await field.waitFor();
  assert.equal(await field.inputValue(),'여기서 처음 빠졌다');await field.fill('책에 남긴 속마음');await p.locator('#memoPad .padDone').click();await field.waitFor({state:'detached'});
  await until(p,()=>TreePage.now.memo==='책에 남긴 속마음');
  const key=await p.evaluate(()=>TreePage.tree.key);const moment=await p.evaluate(()=>TreePage.now.momentKey);
  await close(p);assert.equal(await p.evaluate(()=>TreePage.now.momentKey),moment);
  await open51(d,key);assert.equal(await p.evaluate(()=>TreePage.now.memo),'책에 남긴 속마음');
  assert.deepEqual(d.errors,[]);await d.ctx.close();
 }
});
test('#3376 다른 회원의 전체 보기: 공개한 속마음만 아래 줄에 나타난다',opts(70000),async t=>{
 const {server,browser}=await start(t),a=await setup(browser,server,1366),key=await save(a,'index');
 const {shareId}=await server.publish({subjectId:'subject-a',treeId:key});
 const b=await device(browser,server.origin,{width:1366,as:'subject-b'}),p=b.p;
 const read=async()=>{await open51(b,shareId);await press51(p,'#seeBig');await until(p,()=>document.getElementById('treePage').classList.contains('held'));return [await p.locator('#bigBar').isVisible(),await p.locator('#bigBar textarea').isVisible(),await p.locator('#bigBar textarea').inputValue(),await p.locator('#bigBar textarea').getAttribute('readonly')]};
 let r=await read();assert.deepEqual(r.slice(0,3),[true,false,'']);
 assert.equal(await p.evaluate(()=>document.body.innerText.includes('여기서 처음 빠졌다')),false);
 assert.equal(await memoOpen(a.p,key,true),true);r=await read();assert.deepEqual(r.slice(0,3),[true,true,'여기서 처음 빠졌다']);assert.notEqual(r[3],null);
 assert.equal(await memoOpen(a.p,key,false),false);r=await read();assert.deepEqual(r.slice(0,3),[true,false,'']);
 assert.deepEqual([...a.errors,...b.errors],[]);await a.ctx.close();await b.ctx.close();
});

test('#3376 컴퓨터 큰 지도: 1920 화면의 머리줄과 지도·아래 줄은 디자인 자리다',opts(60000),async t=>{
 const {server,browser}=await start(t),d=await setup(browser,server,1920),{p}=d;
 await open51(d,await save(d,'mind'));await press51(p,'#seeBig');await until(p,()=>Detail.open);
 const r=await p.evaluate(()=>['.mapTop','.mapStage','.mapFoot'].map(q=>{const r=document.querySelector(q).getBoundingClientRect();return [Math.round(r.y),Math.round(r.height)]}));
 assert.deepEqual(r,[[76,56],[132,892],[1024,56]]);
 const key=await p.evaluate(()=>TreePage.now.momentKey);await p.locator('.mapShut').focus();await p.keyboard.press('Escape');await until(p,()=>!Detail.open);assert.equal(await p.evaluate(()=>TreePage.now.momentKey),key);
 assert.deepEqual(d.errors,[]);await d.ctx.close();
});

test('#3376 컴퓨터 전체 보기: 회전 카드 안내 친구와 말풍선은 실제 재생기 밖에 있다',opts(90000),async t=>{
 const {server,browser}=await start(t);
 const was=Down.show;Down.show=true;t.after(()=>{Down.show=was});
 for(const w of [1366,1920]){
  const d=await setup(browser,server,w),{p}=d;await d.go('/v51/');
  const key=await p.evaluate(async()=>(await account.save({name:'회전 카드',skin:'index',moments:Array.from({length:3},(_,i)=>({momentKey:'big-moment-'+String(i).padStart(4,'0'),id:'bigvideo'+String(i).padStart(3,'0'),start:10,hit:14,end:22,note:'영상 '+i,whole:false,out:false,shape:'하트',vertical:false,videoTitle:'영상 '+i,at:new Date(2026,5,10+i,12).getTime()}))})).key);
  await p.evaluate(()=>{for(const k of Object.keys(localStorage))if(/^lt72\.(how|tip|pal2|walk)\./.test(k))localStorage.removeItem(k);localStorage.setItem('lt72.how.all','0');localStorage.setItem('lt72.brandHintSeen','1')});
  await open51(d,key);await until(p,()=>document.getElementById('treeShape').dataset.shape==='index');
  await until(p,()=>Pal51.layer?.isConnected&&getComputedStyle(Pal51.layer.querySelector('.palMe')).opacity==='1');
  await press51(p,'#seeBig');await until(p,()=>document.getElementById('treePage').classList.contains('held'));
  await until(p,()=>{const b=document.querySelector('.palTalk');return b&&!b.hidden&&b.innerText.includes('날 눌러 봐!')});
  const r=await p.evaluate(()=>{const box=e=>{const b=e.getBoundingClientRect();return [b.left,b.top,b.right,b.bottom]};const layer=Pal51.layer,f=document.querySelector('#treeShape').lime.el.querySelector('.live iframe');return {f:f&&box(f),p:box(layer.querySelector('.palMe')),b:box(layer.querySelector('.palTalk'))}});
  assert.ok(r.f&&r.f[2]-r.f[0]>=200&&r.f[3]-r.f[1]>=200,'실제 재생기 '+JSON.stringify(r));
  const overlap=a=>a[0]<r.f[2]-1&&a[2]>r.f[0]+1&&a[1]<r.f[3]-1&&a[3]>r.f[1]+1;
  assert.ok(!overlap(r.p)&&!overlap(r.b),w+' 재생기를 가리지 않는다 '+JSON.stringify(r));
  assert.deepEqual(d.errors,[]);await d.ctx.close();
 }
});
