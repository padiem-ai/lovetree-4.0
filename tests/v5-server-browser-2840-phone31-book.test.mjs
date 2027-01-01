// 디자인 11판 휴대폰 그림책의 스크랩북 한 장과 공개 범위(#3376).
import test from 'node:test';
import assert from 'node:assert/strict';
import {pocketSave,pocketOpen,until,opts,start,phone,one} from './helpers/v51-pocket.mjs';
import {MOMENTS31,guestPhone,reopen,memoOpen,view11} from './helpers/v51-phone31.mjs';

const book=p=>p.evaluate(()=>{
 const e=document.getElementById('treeShape').lime.el, q=s=>e.querySelector(s), vis=n=>!!n?.getClientRects().length;
 const rect=n=>{if(!vis(n))return null;const r=n.getBoundingClientRect();return [r.x,r.y,r.width,r.height]};
 return {at:TreePage.at,cls:e.classList.contains('ph11'),page:rect(q('.scr')),left:vis(q('.volume>.left')),spines:vis(q('.books')),photo:rect(q('.scPhoto .node')),memo:q('.scPad[data-mine] p')?.textContent??null,say:q('.scPad[data-say] p')?.textContent??null,up:!!q('.scr.up'),num:q('.scNo')?.textContent,turn:rect(q('.scCurl')),text:e.textContent};
});
const L=(p,s)=>p.locator('#treeShape').locator(s);
const filmOn=p=>until(p,()=>{const f=document.querySelector('#pkCard iframe');return TreePage.playing&&!!f&&f.checkVisibility({visibilityProperty:true})&&f.getBoundingClientRect().width>=200});
const inPhoto=async(p,say)=>{
 await one(p,say);
 const bounds=await p.evaluate(()=>{
  const f=document.querySelector('#pkCard iframe'), im=document.getElementById('treeShape').lime.el.querySelector('.volume>.right .scPhoto .node'),r=f.getBoundingClientRect(),q=im.getBoundingClientRect();
  const corners=[[r.left+1,r.top+1],[r.right-1,r.top+1],[r.left+1,r.bottom-1],[r.right-1,r.bottom-1]];
  return {fits:[r.left-q.left,r.top-q.top,r.width-q.width,r.height-q.height].every(x=>Math.abs(x)<=1),clear:corners.every(([x,y])=>document.elementFromPoint(x,y)===f),book:document.getElementById('treePage').classList.contains('pkInn')};
 });assert.deepEqual(bounds,{fits:true,clear:true,book:true},say+': 사진 자리와 네 모서리');
};

test('#3376 휴대폰 그림책: 한 장에 속마음과 영상이 있고 글쇠와 넘기기로 다른 순간을 보며 재생기는 사진 안에 앉는다',opts(110000),async t=>{
 const {server,browser}=await start(t);
 for(const width of [390,360]){
  const dev=await phone(browser,server,[width,844]),{p}=dev;
  await dev.go('/v51/'); const key=await pocketSave(p,MOMENTS31('book'+width),'book');await pocketOpen(dev,key);await view11(p);
  let b=await book(p);
  assert.deepEqual([b.cls,b.left,b.spines,b.memo,b.num],[true,false,false,'여기서 처음 빠졌다','1']);
  assert.ok(b.page&&b.photo&&b.turn&&b.turn[2]>=44&&b.turn[3]>=44);
  await L(p,'.scCurl').focus();await p.keyboard.press('ArrowRight');await until(p,()=>TreePage.at===1);
  b=await book(p);assert.equal(b.memo,'왜 멈췄어? 한 줄 남겨 봐');assert.equal(await p.evaluate(()=>TreePage.playing),false);
  await L(p,'.scCurl').click();await until(p,()=>TreePage.at===2);b=await book(p);assert.equal(b.up,true);
  await p.locator('#pkBar [data-k=go]').click();await filmOn(p);await inPhoto(p,'세로 사진 '+width);
  await p.locator('#pkBar [data-k=shut]').click();await until(p,()=>!TreePage.playing);
  await p.evaluate(()=>TreePage.show(TreePage.tree.moments[0].momentKey));await until(p,()=>TreePage.at===0);
  await p.locator('#pkBar [data-k=go]').click();await filmOn(p);await inPhoto(p,'가로 사진 '+width);
  await p.locator('#pkBar [data-k=shut]').click();await until(p,()=>!TreePage.playing);
  await L(p,'.scPad[data-mine]').click();await until(p,()=>document.getElementById('treePage').classList.contains('pocket'));
  await p.goBack();await until(p,()=>document.getElementById('treePage').classList.contains('pkInn'));await view11(p);await p.setViewportSize({width:1366,height:900});await until(p,()=>document.getElementById('treeShape').lime.el.querySelector('.books.spines')?.checkVisibility()&&!document.getElementById('treeShape').lime.el.classList.contains('ph11'));if(await L(p,'.jacket').isVisible())await L(p,'.jacket').click();await L(p,'.volume>.left').waitFor();await L(p,'.volume>.right').waitFor();
  assert.equal(await L(p,'.scr').count(),0,'넓은 화면의 두 쪽은 그대로다');
  assert.equal(await L(p,'.books.spines').isVisible(),true);
  assert.deepEqual(dev.errors,[]);await dev.ctx.close();
 }
});

test('#3376 휴대폰 그림책: 다른 회원에게 비공개 속마음이 나오지 않고 공개한 속마음만 보인다',opts(110000),async t=>{
 const {server,browser}=await start(t),a=await phone(browser,server);
 await a.go('/v51/');const key=await pocketSave(a.p,MOMENTS31('bookopen'),'book','남에게 보이는 그림책');
 const {shareId}=await server.publish({subjectId:'subject-a',treeId:key});
 const b=await guestPhone(browser,server,shareId);await view11(b.p);let c=await book(b.p);
 assert.equal(await b.p.evaluate(()=>TreePage.tree.mine),false);assert.deepEqual([c.memo,c.say],[null,'첫 댓글을 남겨 봐']);assert.equal(c.text.includes('여기서 처음 빠졌다'),false);
 assert.equal(await memoOpen(a.p,key,true),true);await reopen(b,shareId);await view11(b.p);c=await book(b.p);
 assert.equal(c.memo,'여기서 처음 빠졌다');assert.equal(c.say,null);
 assert.equal(await memoOpen(a.p,key,false),false);await reopen(b,shareId);await view11(b.p);c=await book(b.p);
 assert.equal(c.memo,null);assert.equal(c.text.includes('여기서 처음 빠졌다'),false);assert.deepEqual([...a.errors,...b.errors],[]);
});
