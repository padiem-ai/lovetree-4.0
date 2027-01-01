import test from 'node:test';
import assert from 'node:assert/strict';
import { start, phone, until, pocketSave, pocketOpen, pocketPlay, one, POCKET_MOMENTS, opts, sameFilm, markFilm, KEPT } from './helpers/v51-pocket.mjs';
import { finger } from './helpers/v51-phone31.mjs';
import { device } from './helpers/v5-server-2840.mjs';

const setup = async (p) => { await p.evaluate(() => { for (const k of ['tree', 'story', 'talk']) localStorage.setItem('lt72.walk.ph.' + k, '1'); localStorage.setItem('lt72.backTip', '1'); localStorage.setItem('lt72.backPick', 'soft'); localStorage.setItem('lt72.how.all', '1'); }); };
const box = (p, q) => p.locator(q).evaluate(e => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return { x:r.x,y:r.y,w:r.width,h:r.height,b:r.bottom,r:r.right,rotate:c.rotate,radius:c.borderRadius, tape:getComputedStyle(e,'::before').content }; });
const inside = (a,b) => a.x < b.r - .5 && a.r > b.x+.5 && a.y < b.b-.5 && a.b > b.y+.5;

test('#3376 휴대폰 이야기: 포스트잇은 기울어져 있고, 내 속마음 모양 단추로 같은 자리에서 바꾼다', opts(120000), async t => {
  const {server,browser}=await start(t);
  for(const [width,height,tall] of [[390,844,false],[360,740,true]]) {
    const dev=await phone(browser,server,[width,height]), {p}=dev; await dev.go('/v51/'); await setup(p);
    const key=await pocketSave(p,POCKET_MOMENTS(3,{k:'story32'+width,tall}),'mind'); await pocketOpen(dev,key); await pocketPlay(p);
    await until(p,()=>document.querySelector('#pkCine .pcMemo')?.dataset.view==='stick');
    assert.equal(await p.locator('#pkCine .pcView:visible').count(),1,'내 속마음 모양 단추');
    const n=await box(p,'#pkCine .pcMemo'), f=await box(p,'#pkCard iframe'); assert.equal(n.rotate,'-1.6deg'); assert.equal(n.radius,'2px 2px 14px'); assert.notEqual(n.tape,'none'); assert.ok(n.h>=44&&!inside(n,f));
    const view=p.locator('#pkCine .pcView'); assert.equal(await view.innerText(),'포스트잇'); assert.ok(!inside(await box(p,'#pkCine .pcView'),f));
    assert.equal(await markFilm(p),1); await view.click();
    if (width === 360) { const row = p.locator('#pkMemo .mkShapes'), r = await row.boundingBox(), swipe = await finger(dev); assert.ok(await row.evaluate(e=>e.scrollWidth>e.clientWidth)); await swipe({x:r.x+r.width-10,y:r.y+r.height/2},{x:r.x+10,y:r.y+r.height/2}); await until(p,()=>document.querySelector('#pkMemo .mkShapes').scrollLeft>0); }
    await p.locator('#pkMemo [data-pick="shape:tv"]').click(); await until(p,()=>document.querySelector('#pkCine .pcView')?.textContent==='예능 자막'); await p.locator('#pkMemo:not([hidden]) [data-pick="shape:letter"]').click(); await until(p,()=>document.querySelector('#pkCine .pcView')?.textContent==='편지지');
    await p.locator('#pkMemo .mkTop button').last().click(); await until(p,()=>document.getElementById('pkMemo').hidden); assert.deepEqual(await sameFilm(p),KEPT); await one(p,width+' 이야기');
    await p.locator('#pkBar [data-k=next]').click(); await until(p,()=>TreePage.at===1); assert.equal(await view.isVisible(),false,'속마음 없는 순간에는 모양 단추가 없다');
    assert.deepEqual(dev.errors,[]); await dev.ctx.close();
  }
});

test('#3376 휴대폰 이야기: 처음 넘기기 안내를 재생기 밖에서 읽고 밀면 다음 순간이 나온다', opts(90000), async t => {
  const {server,browser}=await start(t); const dev=await phone(browser,server,[360,740]), {p}=dev;
  await dev.go('/v51/'); await setup(p); await p.evaluate(()=>{localStorage.setItem('lt72.how.all','0');localStorage.removeItem('lt72.how.cine');});
  const key=await pocketSave(p,POCKET_MOMENTS(3,{k:'story32hint',tall:true}),'mind'); await pocketOpen(dev,key); await pocketPlay(p);
  await until(p,()=>{const e=document.getElementById('pkHint');return e&&!e.hidden&&e.getClientRects().length&&e.textContent==='영상 아래를 옆으로 밀면 다음 순간이 나와'});
  const h=await box(p,'#pkHint'), f=await box(p,'#pkCard iframe'); assert.ok(!inside(h,f),'안내가 재생기 바깥에 있다'); await one(p,'넘기기 안내');
  await p.locator('#pkCine .pcView').click(); await until(p,()=>!document.getElementById('pkMemo').hidden&&document.getElementById('pkHint').hidden&&!document.getElementById('pkPal').classList.contains('out')); await p.locator('#pkMemo .mkTop button').last().click();
  const n=await p.locator('#pkCine').evaluate(e=>{const r=e.getBoundingClientRect();return {x:r.left+r.width*.7,y:r.bottom-5}}); await p.mouse.move(n.x,n.y);await p.mouse.down();await p.mouse.move(n.x-90,n.y,{steps:6});await p.mouse.up(); await until(p,()=>TreePage.at===1);
  assert.deepEqual(dev.errors,[]); await dev.ctx.close();
});

test('#3376 남의 세로 이야기: 넘기기 안내를 재생기 밖에서 읽을 수 있고, 비공개 속마음은 나오지 않는다', opts(90000), async t => {
  const {server,browser}=await start(t), owner=await phone(browser,server), guest=await phone(browser,server,[390,844],'subject-b'), {p}=guest;
  await owner.go('/v51/'); const key=await pocketSave(owner.p,POCKET_MOMENTS(3,{k:'story32other',tall:true}),'mind'), sid='story32other'+ 's'.repeat(12); await owner.p.evaluate(k=>account.saveTreeExtras(k,{memoOpen:false}),key); await server.publish({subjectId:'subject-a',treeId:key,shareId:sid});
  await guest.go('/v51/'); await setup(p); await p.evaluate(()=>{localStorage.setItem('lt72.how.all','0');localStorage.removeItem('lt72.how.cine');TalkWay.set('off')}); await pocketOpen(guest,sid); if(!await p.evaluate(()=>TreePage.playing))await pocketPlay(p);
  await until(p,()=>{const e=document.getElementById('pkHint');return e&&!e.hidden&&e.getClientRects().length&&e.textContent==='영상 아래를 옆으로 밀면 다음 순간이 나와'});
  const h=await box(p,'#pkHint'), f=await box(p,'#pkCard iframe'); assert.ok(!inside(h,f),'안내가 재생기 바깥에 있다'); assert.equal(await p.locator('#pkCine .pcView:visible').count(),0); assert.ok(!await p.locator('#pkCine').innerText().then(s=>s.includes('여기서 처음 빠졌다'))); await one(p,'남의 세로 이야기');
  assert.deepEqual(guest.errors,[]); await guest.ctx.close(); await owner.ctx.close();
});

for (const [width,height] of [[390,844],[360,740]]) test('#3376 휴대폰 이야기와 모양 안의 영상은 모두 열리고 재생기 위를 덮지 않는다 — '+width, opts(150000), async t => {
  const {server,browser}=await start(t), dev=await phone(browser,server,[width,height]), {p}=dev; await dev.go('/v51/'); await setup(p);
  for(const [i,skin] of ['index','calendar','book','shelf','statue','lp','wall'].entries()) {
    const key=await pocketSave(p,POCKET_MOMENTS(3,{k:'story32shape'+width+i,tall:i%2===1}),skin,skin+' '+width); await pocketOpen(dev,key);
    if(!await p.evaluate(()=>TreePage.playing)) { const b=p.locator('#pkBar [data-k=go]:visible'); if(await b.count()) await b.click(); }
    await until(p,()=>TreePage.playing&&document.getElementById('pkCard').classList.contains('lit'));
    await one(p,skin+' '+width); await dev.go('/v51/');
  }
  assert.deepEqual(dev.errors,[]); await dev.ctx.close();
});

test('#3376 휴대폰 이야기: 표시한 초가 펼친 속마음 앞에 나오고 그 초로 간다. 공개된 속마음은 남도 읽을 수 있다', opts(120000), async t => {
  const {server,browser}=await start(t), owner=await phone(browser,server), guest=await phone(browser,server,[390,844],'subject-b');
  const p=owner.p; await owner.go('/v51/'); await setup(p); const ms=POCKET_MOMENTS(3,{k:'story32times'});ms[0].memo='처음 본 장면\n다시 볼 장면';ms[0].ticks=[{line:1,t:21}];
  const key=await pocketSave(p,ms,'mind'); await p.evaluate(k=>account.saveTreeExtras(k,{memoOpen:true}),key); const sid='story32public'+'p'.repeat(12);await server.publish({subjectId:'subject-a',treeId:key,shareId:sid});
  await pocketOpen(owner,key); await pocketPlay(p); assert.deepEqual(await p.evaluate(()=>TreePage.now.ticks.map(({line,t})=>({line,t}))),[{line:1,t:21}]); await p.locator('#pkCine .pcMemo').click(); await until(p,()=>!document.getElementById('pkMemo').hidden);
  const chip=p.locator('#pkMemo .tTime'); assert.equal(await chip.count(),1,'표시한 초가 한 개 나온다'); assert.equal(await chip.innerText(),'0:21'); assert.ok((await box(p,'#pkMemo .tTime')).h>=44); await chip.click(); await until(p,()=>TreePage.time>=20.9&&TreePage.time<24); await one(p,'초로 이동한 뒤');
  await guest.go('/v51/'); await setup(guest.p); await pocketOpen(guest,sid);if(!await guest.p.evaluate(()=>TreePage.playing))await pocketPlay(guest.p);await until(guest.p,()=>document.querySelector('#pkCine .pcMemo')?.textContent.includes('다시 볼 장면'));assert.equal(await guest.p.locator('#pkCine .pcView:visible').count(),0);
  await guest.p.locator('#pkCine .pcMemo').click();await until(guest.p,()=>!document.getElementById('pkMemo').hidden&&document.getElementById('pkMemo').textContent.includes('다시 볼 장면'));assert.equal(await guest.p.locator('#pkMemo .mkShapes').count(),0);await one(guest.p,'남의 공개 속마음');
  assert.deepEqual(owner.errors,[]);assert.deepEqual(guest.errors,[]);await owner.ctx.close();await guest.ctx.close();
});

test('#3376 넓은 화면의 트리 영상은 기존 자리에서 틀고 휴대폰 전용 속마음 단추가 나오지 않는다', opts(90000), async t=>{
  const {server,browser}=await start(t), dev=await device(browser,server.origin,{width:1366}), {p}=dev;await dev.go('/v51/');const key=await pocketSave(p,POCKET_MOMENTS(3,{k:'story32desktop'}),'mind');await dev.go('/v51/tree?t='+encodeURIComponent(key));await until(p,k=>TreePage.tree?.key===k,key);await p.evaluate(()=>TreePage.play(TreePage.tree.moments[0].momentKey));await until(p,()=>TreePage.playing);
  assert.equal(await p.locator('#pkCine:visible').count(),0);assert.equal(await p.locator('#pkCine .pcView:visible').count(),0);await one(p,'넓은 화면');assert.deepEqual(dev.errors,[]);await dev.ctx.close();
});
