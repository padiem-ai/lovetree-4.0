import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {device,page,startV5Server,SITE} from './helpers/v5-server-2840.mjs';
import {opts,until,one} from './helpers/v51-pocket.mjs';
import {launchBrowser} from './helpers/v5-server-2840-browser.mjs';

const cat=async k=>JSON.parse(await readFile(new URL('../public/v51/halls/'+k+'.json',import.meta.url)));
test('#3376 작품 칩은 처음에는 받지 않고 작품을 누르면 같은 작품의 임시 트리를 편다',opts(180000),async t=>{
 const server=await startV5Server({root:SITE,realFeed:true}),browser=await launchBrowser();
 t.after(async()=>{await browser.close();await server.close()});
 for(const width of [1366,390]){
  const d=await device(browser,server.origin,{width}),{p}=d,requests=[];
  p.on('request',r=>{const u=new URL(r.url());if(u.pathname.startsWith('/v51/halls/'))requests.push(u.pathname)});
  await d.go('/v51/moments');await until(p,()=>document.querySelectorAll('#mmGrid .mmCell').length>0);
  assert.deepEqual(requests,[],'첫 목록에는 작품 자료가 없다');
  await p.locator('#mmChips [data-g=work]').click();
  assert.deepEqual(await p.locator('#mmChips .chips11 button').evaluateAll(l=>l.slice(0,3).map(b=>b.textContent)),['드라마','영화','AI 드라마']);
  await p.locator('.hall12 .h12b button[title]').first().waitFor();
  assert.deepEqual(requests,['/v51/halls/tv.json']);
  await until(p,()=>Math.abs(document.getElementById('mmChips').getBoundingClientRect().bottom-document.querySelector('.hall12').getBoundingClientRect().top)<=2);
  assert.ok(await p.evaluate(()=>[...document.querySelectorAll('#moments>.nudge9,#moments>.chipTip')].every(e=>!e.getClientRects().length)),'다른 칸의 알림이 작품 머리줄을 밀지 않는다');
  const card=p.locator('.hall12 .h12b button[title]').first(),name=await card.getAttribute('title');
  const w=(await cat('tv')).find(w=>w[1]===name);assert.ok(w);
  await card.click();await until(p,key=>TreePage.tree?.workKey===key,w[0]);
  assert.equal(await p.evaluate(()=>TreePage.tree.key),'');
  assert.equal(await p.evaluate(()=>TreePage.tree.name),name);
  await until(p,()=>TreePage.playing&&document.querySelector('#treePage iframe')?.getBoundingClientRect().width>=199.5);
  console.log('작품 재생기 '+width+': '+JSON.stringify(await one(p,'작품 임시 트리')));
  assert.deepEqual(requests,['/v51/halls/tv.json','/v51/halls/tv/'+w[0]+'.json']);
  assert.deepEqual(await p.evaluate(()=>['seeLike','seeTalk','nameGo'].map(k=>document.getElementById(k).hidden)),[true,true,true]);
  assert.equal(await p.evaluate(()=>document.getElementById('treeSend').hidden),false);
  await p.evaluate(()=>{navigator.clipboard.writeText=async x=>{window.copied=x};if(typeof navigator.share==='function')navigator.share=async x=>{window.copied=x.url}});
  await p.locator('#treeSend').click();await until(p,()=>!!window.copied);
  assert.equal(await p.evaluate(()=>window.copied),p.url());
  const bytes=await Promise.all(requests.map(async path=>(await readFile(new URL('../public'+path,import.meta.url))).length));
  console.log('작품 지연 요청 '+width+': '+JSON.stringify(bytes));
  await p.goBack();
  await until(p,()=>location.pathname==='/v51/moments'&&!document.getElementById('moments').hidden);
  assert.equal(await p.locator('#mmChips [data-k=tv9]').getAttribute('aria-pressed'),'true');
  await p.goForward();await until(p,key=>TreePage.tree?.workKey===key,w[0]);
  const url=p.url();await p.reload();await until(p,key=>TreePage.tree?.workKey===key,w[0]);assert.equal(p.url(),url);
  const g=await page(browser,server.origin,{width});await g.go(new URL(url).pathname+new URL(url).search);await until(g.p,key=>TreePage.tree?.workKey===key,w[0]);assert.equal(await g.p.evaluate(()=>TreePage.tree.name),name);await g.ctx.close();
  const before=(await server.workspace('subject-a'))?.doc?.trees||[];
  const ids=await p.evaluate(()=>TreePage.tree.moments.map(m=>m.id));
  await p.locator(width===390?'#pkTake':'#treeMine').click();await until(p,()=>Planting.on);
  let saved;for(let i=0;i<80&&!saved;i++){await p.waitForTimeout(100);saved=(await server.workspace('subject-a'))?.doc?.trees.find(x=>!before.some(b=>b.id===x.id))}
  assert.ok(saved,'직접 담기를 누른 뒤에만 내 트리가 생긴다');assert.equal(saved.moments.length,ids.length);assert.deepEqual(saved.moments.map(m=>new URL(m.url).searchParams.get("v")),ids);
  assert.deepEqual(d.errors,[]);await d.ctx.close()
 }
});
test('#3376 빠른 칩 전환과 읽기 실패, 검색에서만 BL 작품을 연다',opts(180000),async t=>{
 const server=await startV5Server({root:SITE,realFeed:true}),browser=await launchBrowser();t.after(async()=>{await browser.close();await server.close()});
 const d=await device(browser,server.origin,{width:390}),{p}=d,requests=[];
 p.on('request',r=>{const u=new URL(r.url());if(u.pathname.startsWith('/v51/halls/'))requests.push(u.pathname)});
 await d.go('/v51/moments');await until(p,()=>document.querySelectorAll('#mmGrid .mmCell').length>0);
 await p.locator('#mmChips [data-g=work]').click();await p.locator('.hall12 .h12b button[title]').first().waitFor();
 assert.equal(await p.locator('#mmChips [data-k=bl9]').count(),0);
 let fail=true;
 await p.route('**/v51/halls/film.json',async r=>{if(fail){fail=false;return r.fulfill({status:503,body:'unavailable'})}await r.continue()});
 await p.locator('#mmChips [data-k=film9]').click();await p.locator('.hall12 >button').waitFor();await p.locator('.hall12 >button').click();await p.locator('.hall12 .h12b button[title]').first().waitFor();
 await p.route('**/v51/halls/ai.json',async r=>{await new Promise(ok=>setTimeout(ok,450));await r.continue()});
 await p.locator('#mmChips [data-k=ai9]').click();await p.locator('#mmChips [data-k=film9]').click();await p.locator('.hall12 .h12b button[title]').first().waitFor();await p.waitForTimeout(550);
 assert.equal(await p.locator('.hall12 .h12r2 h2').textContent(),'요즘 많이 본 영화');
 assert.ok(!requests.some(x=>x.includes('/bl')));
 await d.go('/v51/find?q=BL');await p.getByRole('button',{name:'비밀 보석함 열기'}).click();await p.locator('.hall12 .h12b button[title]').first().waitFor();
 assert.ok(requests.includes('/v51/halls/bl.json'));
 assert.equal(await p.locator('#mmChips [data-k=bl9]').getAttribute('aria-pressed'),'true');
 await d.go('/v51/tree?w=tv-no-such-work');await p.waitForURL('**/v51/moments');assert.ok(!requests.some(x=>x.includes('no-such-work')&&x.includes('/bl')));
 assert.deepEqual(d.errors,[]);await d.ctx.close()
});
