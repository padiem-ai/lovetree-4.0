// #3376 디자인 11판의 휴대폰 감정길: 줄 수, 글과 장식, 끝의 기존 담기, 서른 묶음과 비공개 보호.
import test from 'node:test';
import assert from 'node:assert/strict';
import {device} from './helpers/v5-server-2840.mjs';
import {phone,start,opts,pocketSave,pocketOpen,POCKET_MOMENTS,until,pocketPlay,one} from './helpers/v51-pocket.mjs';
import {open51} from './helpers/v5-server-2840-tree.mjs';

const moments=(n,k,tall=false)=>POCKET_MOMENTS(n,{k,tall}).map((m,i)=>({...m,at:Date.UTC(2026,11,i+1,9),shape:m.shape||'하트',memo:i===0?'나만 보는 길의 속마음':'',note:'길의 순간 '+(i+1)}));
const ready=p=>until(p,()=>document.querySelector('#treeShape .roadOne')?.getClientRects().length);
const open=async(d,k)=>{await pocketOpen(d,k);await ready(d.p)};
const layout=p=>p.evaluate(()=>{const land=document.querySelector('.roadLand'),nodes=[...land.querySelectorAll('.roadOne')];return {count:nodes.length,per:new Set(nodes.slice(0,3).map(x=>Math.round(parseFloat(x.style.left)))).size,xy:nodes.map(e=>[parseFloat(e.style.left),parseFloat(e.style.top)]),labels:[...land.querySelectorAll('.roadName')].map(e=>e.textContent),desk:!!document.querySelector('.roadPc'),plus:land.querySelectorAll('.roadPlus').length,sides:land.querySelectorAll('.roadSide svg').length,tight:land.closest('.roadView').classList.contains('roadTight'),spill:land.scrollWidth-land.clientWidth,first:land.querySelector('.roadDay')?.textContent}});
const group=async(p,n)=>{await p.locator('#pkPack button').nth(1).click();await p.locator('#pkFeelBox.packs nav button').nth(n).click();await until(p,n=>TreePage.at===n*30,n)};

test('#3376 휴대폰 감정길 390·360: 순간 7개가 세 칸씩 놓이고 속마음과 꽃·나무, 끝의 담기가 보인다',opts(120000),async t=>{
 const {server,browser}=await start(t);
 for(const [w,theme,tall] of [[390,'light',false],[360,'dark',true]]){
  const d=await phone(browser,server,[w,844]),p=d.p;
  await d.ctx.addInitScript(theme=>localStorage.setItem('lt72.theme',theme),theme);await d.go('/v51/');
  const k=await pocketSave(p,moments(7,'roadphone'+w,tall),'path','길 '+w);await open(d,k);
  const m=await layout(p);assert.equal(m.count,7);assert.equal(m.desk,false);
  assert.equal(m.xy[0][0],m.xy[5][0],'세 칸 뒤로 돌아오는 길');
  assert.equal(m.xy[2][0],m.xy[3][0],'길 끝에서 돌아온다');
  assert.equal(m.xy[0][0],m.xy[6][0],'세 번째 줄');
  assert.equal(m.labels.length,7);assert.equal(m.labels[0],'나만 보는 길의 속마음');assert.ok(m.sides>=4);
  assert.equal(m.plus,1);assert.match(m.first,/출발/);assert.ok(m.spill<=1);
  const add=p.locator('.roadPlus');const box=await add.boundingBox();assert.ok(box.width>=44&&box.height>=44);
  await add.click();await until(p,()=>typeof Composer==='object'&&Composer.on);await p.locator('#close:visible').click();await until(p,()=>typeof Composer==='object'&&!Composer.on);
  await open(d,k);await pocketPlay(p);await one(p,w+' 감정길 이야기');await p.locator('#pkBar [data-k=shut]').click();
  if(w===360){await p.setViewportSize({width:360,height:640});await open(d,k);const a=await layout(p);assert.equal(a.tight,true);assert.equal(a.labels.length,0);assert.equal(await p.locator('.roadPlus').isVisible(),false);assert.equal(await p.locator('#pkPlus').isVisible(),true,'작은 화면에도 기존 담기는 남는다');assert.ok(a.spill<=1);}
  assert.deepEqual(d.errors,[]);await d.ctx.close();
 }
});

test('#3376 휴대폰 감정길: 한 순간과 서른한 순간의 묶음, 남의 속마음 보호와 기존 번호 이어 보기',opts(120000),async t=>{
 const {server,browser}=await start(t),d=await phone(browser,server),p=d.p;
 await d.go('/v51/');
 const oneKey=await pocketSave(p,moments(1,'one-road'),'path','하나');await open(d,oneKey);assert.equal((await layout(p)).count,1);assert.equal((await layout(p)).plus,1);
 const key=await pocketSave(p,moments(31,'many-road'),'path','서른한 순간');await open(d,key);
 assert.deepEqual([(await layout(p)).count,(await layout(p)).plus],[30,0]);await group(p,1);assert.deepEqual([(await layout(p)).count,(await layout(p)).plus],[1,1]);await p.reload();await ready(p);await until(p,()=>TreePage.at===30);
 const {shareId}=await server.publish({subjectId:'subject-a',treeId:key}),g=await phone(browser,server,[360,844],'subject-b');await open(g,shareId);
 const a=await layout(g.p);assert.equal(a.count,30);assert.equal(a.plus,0);assert.ok(!a.labels.join(' ').includes('나만 보는 길의 속마음'));assert.equal(await g.p.evaluate(()=>document.body.innerText.includes('나만 보는 길의 속마음')),false);
 await group(g.p,1);const b=await layout(g.p);assert.equal(b.count,1);assert.equal(b.plus,0);
 assert.deepEqual([...d.errors,...g.errors],[]);await d.ctx.close();await g.ctx.close();
});

test('#3376 컴퓨터 감정길: 작은 판에는 장식이 없고 크게 보기는 기존 길과 담기 자리 그대로다',opts(70000),async t=>{
 const {server,browser}=await start(t),d=await device(browser,server.origin,{width:1366}),p=d.p;await d.go('/v51/');
 const k=await pocketSave(p,moments(7,'pc-road'),'path','넓은 길');await open51(d,k);await ready(p);
 assert.deepEqual([(await layout(p)).desk,(await layout(p)).labels.length,(await layout(p)).plus],[true,0,0]);
 await p.locator('#seeBig').click();await until(p,()=>document.querySelector('.roadPlus')?.getClientRects().length);
 const m=await layout(p);assert.equal(m.desk,true);assert.equal(m.count,7);assert.equal(m.labels.length,7);assert.ok(m.sides>=4&&m.plus===1);
 assert.deepEqual(d.errors,[]);await d.ctx.close();
});
